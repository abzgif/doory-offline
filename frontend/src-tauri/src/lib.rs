#[cfg(target_os = "macos")]
fn install_macos_dmg(dmg_path: &std::path::Path, app: &tauri::AppHandle) -> Result<String, String> {
    use std::path::PathBuf;
    use std::process::Command;

    let _ = Command::new("xattr")
        .args(["-dr", "com.apple.quarantine"])
        .arg(dmg_path)
        .status();

    // Locate the currently running .app bundle (e.g. /Applications/Doory Offline.app)
    let target_app: PathBuf = std::env::current_exe()
        .ok()
        .and_then(|exe| {
            exe.ancestors()
                .find(|p| p.extension().and_then(|e| e.to_str()) == Some("app"))
                .map(|p| p.to_path_buf())
        })
        .unwrap_or_else(|| PathBuf::from("/Applications/Doory Offline.app"));

    let parent_dir = target_app
        .parent()
        .ok_or_else(|| "Could not determine application folder.".to_string())?;

    // Ensure parent directory is writable before attempting in-place replacement
    let probe = parent_dir.join(".doory-write-probe");
    if std::fs::write(&probe, b"").is_err() {
        return Err("Application folder is not writable.".to_string());
    }
    let _ = std::fs::remove_file(&probe);

    let mount_dir = std::env::temp_dir().join("doory-offline-dmg-mount");
    let _ = Command::new("hdiutil")
        .args(["detach", "-force"])
        .arg(&mount_dir)
        .status();
    let _ = std::fs::remove_dir_all(&mount_dir);
    std::fs::create_dir_all(&mount_dir)
        .map_err(|e| format!("Could not create mount directory: {e}"))?;

    let attach = Command::new("hdiutil")
        .args(["attach", "-nobrowse", "-readonly", "-mountpoint"])
        .arg(&mount_dir)
        .arg(dmg_path)
        .status()
        .map_err(|e| format!("Could not mount DMG: {e}"))?;

    if !attach.success() {
        let _ = std::fs::remove_dir_all(&mount_dir);
        return Err("Failed to mount update DMG.".to_string());
    }

    let source_app = std::fs::read_dir(&mount_dir)
        .ok()
        .and_then(|entries| {
            entries
                .filter_map(|e| e.ok())
                .map(|e| e.path())
                .find(|p| p.extension().and_then(|ext| ext.to_str()) == Some("app"))
        });

    let Some(source_app) = source_app else {
        let _ = Command::new("hdiutil")
            .args(["detach", "-force"])
            .arg(&mount_dir)
            .status();
        let _ = std::fs::remove_dir_all(&mount_dir);
        return Err("No .app bundle found inside DMG.".to_string());
    };

    let staging_app = parent_dir.join(".Doory-Offline-Update.app");
    let _ = std::fs::remove_dir_all(&staging_app);

    let copy_status = Command::new("ditto")
        .arg(&source_app)
        .arg(&staging_app)
        .status()
        .map_err(|e| format!("Could not copy updated app: {e}"))?;

    let _ = Command::new("hdiutil")
        .args(["detach", "-force"])
        .arg(&mount_dir)
        .status();
    let _ = std::fs::remove_dir_all(&mount_dir);

    if !copy_status.success() {
        let _ = std::fs::remove_dir_all(&staging_app);
        return Err("Failed to copy updated app bundle.".to_string());
    }

    // Clear macOS quarantine attribute so Gatekeeper does not prompt on relaunch
    let _ = Command::new("xattr")
        .args(["-dr", "com.apple.quarantine"])
        .arg(&staging_app)
        .status();

    let script = r#"
        sleep 1
        rm -rf "$1"
        mv "$2" "$1"
        xattr -dr com.apple.quarantine "$1" 2>/dev/null || true
        open -n "$1"
    "#;

    Command::new("/bin/sh")
        .args(["-c", script, "doory-updater"])
        .arg(&target_app)
        .arg(&staging_app)
        .spawn()
        .map_err(|e| format!("Could not launch updater helper: {e}"))?;

    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(250));
        handle.exit(0);
    });

    Ok(target_app.to_string_lossy().to_string())
}

#[cfg(not(mobile))]
#[tauri::command]
fn save_and_install_update(
    app: tauri::AppHandle,
    filename: String,
    bytes: Vec<u8>,
) -> Result<String, String> {
    let safe_name: String = filename
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | ' '))
        .collect();
    let final_name = if safe_name.trim().is_empty() {
        "Doory-Offline-Update".to_string()
    } else {
        safe_name
    };

    let dir = std::env::temp_dir().join("doory-offline-updates");
    std::fs::create_dir_all(&dir).map_err(|e| format!("Could not create temp directory: {e}"))?;
    let path = dir.join(&final_name);
    std::fs::write(&path, &bytes).map_err(|e| format!("Could not write installer file: {e}"))?;

    #[cfg(target_os = "macos")]
    {
        if final_name.to_lowercase().ends_with(".dmg") {
            if let Ok(installed_path) = install_macos_dmg(&path, &app) {
                return Ok(installed_path);
            }
        }
        let _ = std::process::Command::new("xattr")
            .args(["-dr", "com.apple.quarantine"])
            .arg(&path)
            .status();
        std::process::Command::new("open")
            .arg(&path)
            .spawn()
            .map_err(|e| format!("Could not open installer: {e}"))?;
    }

    #[cfg(target_os = "windows")]
    {
        let _ = app;
        let path_str = path.to_string_lossy().to_string();
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &path_str])
            .spawn()
            .map_err(|e| format!("Could not launch installer: {e}"))?;
    }

    #[cfg(target_os = "linux")]
    {
        let _ = app;
        if final_name.ends_with(".AppImage") {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755));
            std::process::Command::new(&path)
                .spawn()
                .map_err(|e| format!("Could not launch AppImage: {e}"))?;
        } else {
            std::process::Command::new("xdg-open")
                .arg(&path)
                .spawn()
                .map_err(|e| format!("Could not open package: {e}"))?;
        }
    }

    Ok(path.to_string_lossy().to_string())
}

#[cfg(mobile)]
#[tauri::command]
fn save_and_install_update(_filename: String, _bytes: Vec<u8>) -> Result<String, String> {
    Err("Direct desktop installer launch is not used on mobile.".to_string())
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("https://")
        || trimmed.starts_with("http://")
        || trimmed.starts_with("mailto:"))
    {
        return Err("Only http, https, and mailto URLs are allowed.".to_string());
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(trimmed)
            .spawn()
            .map_err(|e| format!("Could not open URL: {e}"))?;
        return Ok(());
    }

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "", trimmed])
            .spawn()
            .map_err(|e| format!("Could not open URL: {e}"))?;
        return Ok(());
    }

    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("xdg-open")
            .arg(trimmed)
            .spawn()
            .map_err(|e| format!("Could not open URL: {e}"))?;
        return Ok(());
    }

    #[cfg(mobile)]
    {
        let _ = trimmed;
        Err("Handled by mobile platform bridge.".to_string())
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            save_and_install_update,
            open_external_url
        ])
        .run(tauri::generate_context!())
        .expect("error while running Doory Offline");
}

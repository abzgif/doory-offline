#[cfg(not(mobile))]
#[tauri::command]
fn save_and_install_update(filename: String, bytes: Vec<u8>) -> Result<String, String> {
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
        std::process::Command::new("open")
            .arg(&path)
            .spawn()
            .map_err(|e| format!("Could not open installer: {e}"))?;
    }

    #[cfg(target_os = "windows")]
    {
        let path_str = path.to_string_lossy().to_string();
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &path_str])
            .spawn()
            .map_err(|e| format!("Could not launch installer: {e}"))?;
    }

    #[cfg(target_os = "linux")]
    {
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![save_and_install_update])
        .run(tauri::generate_context!())
        .expect("error while running Doory Offline");
}

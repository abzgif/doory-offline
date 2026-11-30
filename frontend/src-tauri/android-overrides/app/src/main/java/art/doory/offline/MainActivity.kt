package art.doory.offline

import android.app.Activity
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.os.Bundle
import android.util.Base64
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.widget.Toast
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

class MainActivity : TauriActivity() {
  private var currentWebView: WebView? = null
  private var pendingSaveBytes: ByteArray? = null
  private var pendingSaveName: String = "export"
  private lateinit var saveFileLauncher: ActivityResultLauncher<Intent>

  override fun onCreate(savedInstanceState: Bundle?) {
    val isDark =
      (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
        Configuration.UI_MODE_NIGHT_YES

    saveFileLauncher = registerForActivityResult(
      ActivityResultContracts.StartActivityForResult(),
    ) { result ->
      val bytes = pendingSaveBytes
      val name = pendingSaveName
      pendingSaveBytes = null
      if (result.resultCode == Activity.RESULT_OK && bytes != null) {
        val uri = result.data?.data
        if (uri != null) {
          try {
            contentResolver.openOutputStream(uri, "wt")?.use { out ->
              out.write(bytes)
              out.flush()
            }
            Toast.makeText(this, "Saved $name", Toast.LENGTH_SHORT).show()
          } catch (e: Exception) {
            Toast.makeText(this, "Could not save file: ${e.message}", Toast.LENGTH_LONG).show()
          }
        }
      }
    }

    applySystemBars(isDark)
    super.onCreate(savedInstanceState)
    applySystemBars(isDark)

    val contentView = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(contentView) { view, windowInsets ->
      val insets = windowInsets.getInsets(
        WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout(),
      )
      view.setPadding(insets.left, insets.top, insets.right, insets.bottom)
      WindowInsetsCompat.CONSUMED
    }
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    currentWebView = webView
    webView.addJavascriptInterface(AndroidBridge(), "DooryAndroid")
    val isDark =
      (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
        Configuration.UI_MODE_NIGHT_YES
    applySystemBars(isDark)
  }

  @Suppress("DEPRECATION")
  private fun applySystemBars(isDark: Boolean) {
    val bgColor = if (isDark) Color.parseColor("#09090B") else Color.WHITE
    val barStyle =
      if (isDark) SystemBarStyle.dark(bgColor) else SystemBarStyle.light(bgColor, bgColor)

    enableEdgeToEdge(
      statusBarStyle = barStyle,
      navigationBarStyle = barStyle,
    )
    window.statusBarColor = bgColor
    window.navigationBarColor = bgColor
    window.decorView.setBackgroundColor(bgColor)
    findViewById<View>(android.R.id.content)?.setBackgroundColor(bgColor)
    currentWebView?.setBackgroundColor(bgColor)

    val controller = WindowInsetsControllerCompat(window, window.decorView)
    controller.isAppearanceLightStatusBars = !isDark
    controller.isAppearanceLightNavigationBars = !isDark
  }

  inner class AndroidBridge {
    @JavascriptInterface
    fun setTheme(isDark: Boolean) {
      runOnUiThread {
        applySystemBars(isDark)
      }
    }

    @JavascriptInterface
    fun saveFile(filename: String, mimeType: String, base64Data: String) {
      runOnUiThread {
        try {
          pendingSaveBytes = Base64.decode(base64Data, Base64.DEFAULT)
          pendingSaveName = filename.ifBlank { "design.doory" }
          val safeMime = if (filename.endsWith(".doory", ignoreCase = true) || mimeType.isBlank()) {
            "application/octet-stream"
          } else {
            mimeType
          }
          val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = safeMime
            putExtra(Intent.EXTRA_TITLE, pendingSaveName)
          }
          saveFileLauncher.launch(intent)
        } catch (e: Exception) {
          pendingSaveBytes = null
          Toast.makeText(this@MainActivity, "Export failed: ${e.message}", Toast.LENGTH_LONG).show()
        }
      }
    }
    @JavascriptInterface
    fun openExternalUrl(url: String) {
      runOnUiThread {
        try {
          val intent = Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url))
          startActivity(intent)
        } catch (e: Exception) {
          Toast.makeText(this@MainActivity, "Could not open link: ${e.message}", Toast.LENGTH_LONG).show()
        }
      }
    }
  }
}

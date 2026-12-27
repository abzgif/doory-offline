package art.doory.offline

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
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
  private var pendingSaveCallbackId: String? = null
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
      val callbackId = pendingSaveCallbackId
      pendingSaveBytes = null
      pendingSaveCallbackId = null
      if (result.resultCode != Activity.RESULT_OK || bytes == null) {
        notifyAndroidResult(callbackId, false, "cancelled")
        return@registerForActivityResult
      }
      val uri = result.data?.data
      if (uri == null) {
        notifyAndroidResult(callbackId, false, "Could not save file: no destination was returned.")
        return@registerForActivityResult
      }
      try {
        val output = contentResolver.openOutputStream(uri, "wt")
          ?: throw IllegalStateException("The selected destination could not be opened.")
        output.use { out ->
          out.write(bytes)
          out.flush()
        }
        Toast.makeText(this, "Saved $name", Toast.LENGTH_SHORT).show()
        notifyAndroidResult(callbackId, true, "")
      } catch (e: Exception) {
        val message = "Could not save file: ${e.message ?: "unknown error"}"
        Toast.makeText(this, message, Toast.LENGTH_LONG).show()
        notifyAndroidResult(callbackId, false, message)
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

  private fun notifyAndroidResult(callbackId: String?, success: Boolean, message: String) {
    if (callbackId.isNullOrBlank()) return
    val escapedId = callbackId.replace("\\", "\\\\").replace("'", "\\'")
    val escapedMessage = message
      .replace("\\", "\\\\")
      .replace("'", "\\'")
      .replace("\n", "\\n")
      .replace("\r", "\\r")
    currentWebView?.evaluateJavascript(
      "window.__dooryAndroidResult && window.__dooryAndroidResult('$escapedId', $success, '$escapedMessage')",
      null,
    )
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
    fun saveFile(filename: String, mimeType: String, base64Data: String, callbackId: String) {
      runOnUiThread {
        try {
          pendingSaveBytes = Base64.decode(base64Data, Base64.DEFAULT)
          pendingSaveName = filename.ifBlank { "design.doory" }
          pendingSaveCallbackId = callbackId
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
          pendingSaveCallbackId = null
          val message = "Export failed: ${e.message ?: "unknown error"}"
          Toast.makeText(this@MainActivity, message, Toast.LENGTH_LONG).show()
          notifyAndroidResult(callbackId, false, message)
        }
      }
    }
    @JavascriptInterface
    fun copyImage(base64Data: String, callbackId: String) {
      runOnUiThread {
        var imageUri: android.net.Uri? = null
        try {
          val bytes = Base64.decode(base64Data, Base64.DEFAULT)
          val values = ContentValues().apply {
            put(MediaStore.Images.Media.DISPLAY_NAME, "doory-${System.currentTimeMillis()}.png")
            put(MediaStore.Images.Media.MIME_TYPE, "image/png")
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
              put(
                MediaStore.Images.Media.RELATIVE_PATH,
                Environment.DIRECTORY_PICTURES + "/Doory",
              )
              put(MediaStore.Images.Media.IS_PENDING, 1)
            }
          }
          imageUri = contentResolver.insert(
            MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
            values,
          ) ?: throw IllegalStateException("MediaStore did not return an image URI.")
          val output = contentResolver.openOutputStream(imageUri)
            ?: throw IllegalStateException("The copied image could not be written.")
          output.use { out ->
            out.write(bytes)
            out.flush()
          }
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val published = ContentValues().apply {
              put(MediaStore.Images.Media.IS_PENDING, 0)
            }
            contentResolver.update(imageUri, published, null, null)
          }
          val clipboard = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
          clipboard.setPrimaryClip(ClipData.newUri(contentResolver, "Doory image", imageUri))
          notifyAndroidResult(callbackId, true, "")
        } catch (e: Exception) {
          imageUri?.let { uri ->
            try {
              contentResolver.delete(uri, null, null)
            } catch (_: Exception) {
              // Best effort cleanup; report the original copy failure below.
            }
          }
          val message = "Could not copy image: ${e.message ?: "unknown error"}"
          Toast.makeText(this@MainActivity, message, Toast.LENGTH_LONG).show()
          notifyAndroidResult(callbackId, false, message)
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

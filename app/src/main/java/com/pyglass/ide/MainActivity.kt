package com.pyglass.ide

import android.annotation.SuppressLint
import android.app.Activity
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import com.chaquo.python.Python
import com.chaquo.python.android.AndroidPlatform
import org.json.JSONObject
import java.util.concurrent.Executors

class MainActivity : Activity() {
    private lateinit var webView: WebView
    private val worker = Executors.newSingleThreadExecutor()

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (!Python.isStarted()) Python.start(AndroidPlatform(this))
        webView = WebView(this)
        webView.settings.javaScriptEnabled = true
        webView.settings.domStorageEnabled = true
        webView.settings.allowFileAccess = false
        webView.settings.allowContentAccess = false
        webView.webViewClient = WebViewClient()
        webView.webChromeClient = WebChromeClient()
        webView.addJavascriptInterface(PyGlassBridge(), "PyGlass")
        setContentView(webView)
        webView.loadUrl("file:///android_asset/index.html")
    }

    inner class PyGlassBridge {
        @JavascriptInterface
        fun runPython(source: String) {
            worker.execute {
                try {
                    val result = Python.getInstance().getModule("runner").callAttr("run_code", source).toString()
                    sendResult(result, false)
                } catch (e: Exception) {
                    sendResult(e.toString(), true)
                }
            }
        }

        @JavascriptInterface
        fun saveFile(name: String, source: String): String {
            return try {
                val safeName = name.substringAfterLast('/').substringAfterLast(92.toChar()).ifBlank { "untitled.py" }
                val file = java.io.File(filesDir, safeName)
                file.writeText(source)
                "Saved in PyGlass: ${file.name}"
            } catch (e: Exception) { "Save failed: ${e.message}" }
        }

        @JavascriptInterface
        fun openFile(name: String): String {
            return try {
                val safeName = name.substringAfterLast('/').substringAfterLast(92.toChar())
                val file = java.io.File(filesDir, safeName)
                if (file.exists()) file.readText() else ""
            } catch (_: Exception) { "" }
        }

        @JavascriptInterface
        fun listFiles(): String {
            val names = filesDir.listFiles()?.filter { it.isFile && it.extension == "py" }?.map { it.name } ?: emptyList()
            return JSONObject.quote(names.joinToString("\n"))
        }

        private fun sendResult(result: String, isError: Boolean) {
            runOnUiThread {
                val safe = JSONObject.quote(result)
                webView.evaluateJavascript("window.onPythonResult($safe, ${if (isError) "true" else "false"});", null)
            }
        }
    }

    override fun onDestroy() {
        worker.shutdown()
        webView.destroy()
        super.onDestroy()
    }
}

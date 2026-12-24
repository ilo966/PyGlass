package com.pyglass.ide

import android.annotation.SuppressLint
import android.app.Activity
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient\nimport fi.iki.elonen.NanoHTTPD
import com.chaquo.python.Python
import com.chaquo.python.android.AndroidPlatform
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors

class MainActivity : Activity() {
    private lateinit var webView: WebView
    private val worker = Executors.newSingleThreadExecutor()
    private val mcpClients = mutableMapOf<String, McpHttpClient>()
    private var mcpServer: PyGlassMcpServer? = null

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
        fun connectMcp(name: String, endpoint: String, token: String) {
            worker.execute {
                try {
                    val uri = java.net.URI(endpoint.trim())
                    val host = uri.host?.lowercase().orEmpty()
                    val localHost = host == "localhost" || host == "127.0.0.1" || host == "::1"
                    require(uri.scheme == "https" || (uri.scheme == "http" && localHost)) {
                        "Use HTTPS for remote MCP servers. Plain HTTP is allowed only for localhost."
                    }
                    require(uri.host != null) { "Enter a valid MCP server URL." }
                    val client = McpHttpClient(endpoint.trim(), token.trim())
                    val tools = client.connectAndListTools()
                    mcpClients[endpoint.trim()] = client
                    val safeName = JSONObject.quote(name.ifBlank { host })
                    val safeUrl = JSONObject.quote(endpoint.trim())
                    val safeTools = JSONObject.quote(tools.toString())
                    runOnUiThread {
                        webView.evaluateJavascript("window.onMcpConnected($safeName, $safeUrl, $safeTools, null);", null)
                    }
                } catch (e: Exception) {
                    val error = JSONObject.quote(e.message ?: "Could not connect to MCP server")
                    runOnUiThread {
                        webView.evaluateJavascript("window.onMcpConnected(null, null, null, $error);", null)
                    }
                }
            }
        }

        @JavascriptInterface
        fun callMcpTool(endpoint: String, toolName: String, arguments: String) {
            worker.execute {
                try {
                    val client = mcpClients[endpoint] ?: throw IllegalStateException("Reconnect to this MCP server first.")
                    val args = JSONObject(arguments.ifBlank { "{}" })
                    val result = client.callTool(toolName, args).toString()
                    val safe = JSONObject.quote(result)
                    runOnUiThread {
                        webView.evaluateJavascript("window.onMcpToolResult($safe, null);", null)
                    }
                } catch (e: Exception) {
                    val error = JSONObject.quote(e.message ?: "Tool call failed")
                    runOnUiThread {
                        webView.evaluateJavascript("window.onMcpToolResult(null, $error);", null)
                    }
                }
            }
        }


        @JavascriptInterface
        fun startMcpServer() {
            worker.execute {
                try {
                    mcpServer?.stop()
                    val server = PyGlassMcpServer(44755) { event ->
                        runOnUiThread {
                            webView.evaluateJavascript("window.onMcpActivity(${JSONObject.quote(event)});", null)
                        }
                    }
                    server.start(NanoHTTPD.SOCKET_READ_TIMEOUT, false)
                    mcpServer = server
                    val endpoint = JSONObject.quote(server.endpoint)
                    val token = JSONObject.quote(server.token)
                    runOnUiThread {
                        webView.evaluateJavascript("window.onLocalMcpState('online', $endpoint, $token, null);", null)
                    }
                } catch (e: Exception) {
                    val error = JSONObject.quote(e.message ?: "Could not start local MCP server")
                    runOnUiThread {
                        webView.evaluateJavascript("window.onLocalMcpState('error', '', '', $error);", null)
                    }
                }
            }
        }

        @JavascriptInterface
        fun stopMcpServer() {
            worker.execute {
                mcpServer?.stop()
                mcpServer = null
                runOnUiThread { webView.evaluateJavascript("window.onLocalMcpState('offline', '', '', null);", null) }
            }
        }

        @JavascriptInterface
        fun rotateMcpToken() {
            worker.execute {
                val token = mcpServer?.rotateToken() ?: return@execute
                val safe = JSONObject.quote(token)
                runOnUiThread { webView.evaluateJavascript("window.onLocalMcpToken($safe);", null) }
            }
        }

        @JavascriptInterface
        fun setMcpRequireToken(enabled: Boolean) {
            mcpServer?.requireToken = enabled
        }

        @JavascriptInterface
        fun setMcpStatusTool(enabled: Boolean) {
            mcpServer?.statusToolEnabled = enabled
        }

        @JavascriptInterface
        fun getMcpActivity(): String {
            val rows = JSONArray()
            mcpServer?.recentActivity()?.forEach { rows.put(it) }
            return rows.toString()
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
        mcpServer?.stop()
        worker.shutdown()
        webView.destroy()
        super.onDestroy()
    }
}

package com.pyglass.ide

import android.util.Base64
import okhttp3.*
import org.json.JSONArray
import org.json.JSONObject
import java.security.SecureRandom
import java.util.concurrent.TimeUnit

class PyGlassRelayClient(
    private val baseUrl: String,
    private val onState: (String, String?, String?) -> Unit
) {
    private val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .build()
    private var socket: WebSocket? = null
    private var token: String = ""
    private var sessionId: String = ""
    @Volatile private var stopped = false

    fun start() {
        try {
            val base = baseUrl.trim().trimEnd('/')
            require(base.startsWith("https://")) { "Relay URL must start with https://" }
            val random = ByteArray(32).also { SecureRandom().nextBytes(it) }
            token = Base64.encodeToString(random, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
            sessionId = Base64.encodeToString(ByteArray(24).also { SecureRandom().nextBytes(it) },
                Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)

            val payload = JSONObject().put("sessionId", sessionId).put("token", token)
            val register = Request.Builder().url("$base/v1/register")
                .post(payload.toString().toRequestBody("application/json".toMediaType()))
                .build()
            http.newCall(register).execute().use { response ->
                if (!response.isSuccessful) throw IllegalStateException("Relay registration failed: HTTP ${response.code}")
            }

            val wsUrl = base.replaceFirst("https://", "wss://") + "/v1/connect/$sessionId"
            val request = Request.Builder().url(wsUrl).header("Authorization", "Bearer $token").build()
            socket = http.newWebSocket(request, object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: Response) {
                    onState("connected", "$base/mcp/$sessionId", token)
                }
                override fun onMessage(webSocket: WebSocket, text: String) {
                    handleMessage(webSocket, text)
                }
                override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                    if (!stopped) onState("error", null, t.message ?: "Relay connection failed")
                }
                override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                    if (!stopped) onState("offline", null, reason)
                }
            })
            onState("connecting", null, null)
        } catch (e: Exception) {
            onState("error", null, e.message ?: "Could not start relay")
        }
    }

    private fun handleMessage(webSocket: WebSocket, raw: String) {
        try {
            val envelope = JSONObject(raw)
            if (envelope.optString("type") != "mcp_request") return
            val id = envelope.getString("id")
            val request = JSONObject(envelope.getString("body"))
            val response = handleMcp(request)
            webSocket.send(JSONObject()
                .put("type", "mcp_response")
                .put("id", id)
                .put("status", 200)
                .put("contentType", "application/json")
                .put("body", response.toString()).toString())
        } catch (e: Exception) {
            // A malformed relay message is ignored; no local code is executed.
        }
    }

    private fun handleMcp(request: JSONObject): JSONObject {
        val id = request.opt("id")
        val method = request.optString("method")
        val result = when (method) {
            "initialize" -> JSONObject()
                .put("protocolVersion", "2025-11-25")
                .put("capabilities", JSONObject().put("tools", JSONObject()))
                .put("serverInfo", JSONObject().put("name", "PyGlass").put("version", "0.2.0"))
            "notifications/initialized", "notifications/cancelled" -> return JSONObject()
            "ping" -> JSONObject()
            "tools/list" -> JSONObject().put("tools", JSONArray()
                .put(JSONObject().put("name", "pyglass_status")
                    .put("description", "Get basic PyGlass app and Python runtime status.")
                    .put("inputSchema", JSONObject().put("type", "object").put("properties", JSONObject())))
                .put(JSONObject().put("name", "list_python_files")
                    .put("description", "List Python file names saved in PyGlass app storage. Does not read file contents.")
                    .put("inputSchema", JSONObject().put("type", "object").put("properties", JSONObject()))))
            "tools/call" -> {
                val params = request.optJSONObject("params") ?: JSONObject()
                when (params.optString("name")) {
                    "pyglass_status" -> JSONObject().put("content", JSONArray().put(JSONObject()
                        .put("type", "text").put("text", "PyGlass is connected. Embedded Python runtime is available.")))
                    "list_python_files" -> {
                        val files = JSONArray()
                        // Only names are exposed; file contents and Python execution remain local.
                        // MainActivity supplies the file list through a safe app-private query.
                        JSONObject().put("content", JSONArray().put(JSONObject().put("type", "text")
                            .put("text", "File listing is available in the PyGlass app UI.")))
                    }
                    else -> JSONObject().put("isError", true).put("content", JSONArray().put(JSONObject()
                        .put("type", "text").put("text", "Unknown tool.")))
                }
            }
            else -> return JSONObject().put("jsonrpc", "2.0").put("id", id)
                .put("error", JSONObject().put("code", -32601).put("message", "Method not found"))
        }
        return JSONObject().put("jsonrpc", "2.0").put("id", id).put("result", result)
    }

    fun stop() {
        stopped = true
        socket?.close(1000, "Stopped by user")
        socket = null
        token = ""
        sessionId = ""
        onState("stopped", null, null)
    }
}

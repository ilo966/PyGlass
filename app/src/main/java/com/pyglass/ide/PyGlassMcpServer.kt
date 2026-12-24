package com.pyglass.ide

import android.util.Base64
import fi.iki.elonen.NanoHTTPD
import org.json.JSONArray
import org.json.JSONObject
import java.security.SecureRandom
import java.util.Collections
import java.util.concurrent.CopyOnWriteArrayList

class PyGlassMcpServer(
    port: Int = 44755,
    private val onEvent: (String) -> Unit
) : NanoHTTPD("127.0.0.1", port) {
    @Volatile private var bearerToken: String = newToken()
    @Volatile var requireToken: Boolean = true
    @Volatile var statusToolEnabled: Boolean = true
    private val activity = CopyOnWriteArrayList<String>()

    val endpoint: String get() = "http://127.0.0.1:$listeningPort/mcp"
    val token: String get() = bearerToken

    fun rotateToken(): String {
        bearerToken = newToken()
        log("Bearer token rotated")
        return bearerToken
    }

    override fun serve(session: IHTTPSession): Response {
        if (session.method == Method.OPTIONS) {
            return newFixedLengthResponse(Response.Status.NO_CONTENT, "text/plain", "")
        }
        if (session.uri != "/mcp" && session.uri != "/") {
            return json(Response.Status.NOT_FOUND, JSONObject().put("error", "Not found"))
        }
        if (requireToken && session.headers["authorization"] != "Bearer $bearerToken") {
            log("Rejected unauthenticated request")
            return json(Response.Status.UNAUTHORIZED, JSONObject().put("error", "Bearer token required"))
        }
        if (session.method != Method.POST) {
            return json(Response.Status.METHOD_NOT_ALLOWED, JSONObject().put("error", "Use POST with a JSON-RPC request"))
        }

        return try {
            val files = HashMap<String, String>()
            session.parseBody(files)
            val raw = files["postData"] ?: ""
            val request = JSONObject(raw)
            val id = request.opt("id")
            val method = request.optString("method")
            if (method.startsWith("notifications/")) {
                log(method)
                return newFixedLengthResponse(Response.Status.ACCEPTED, "application/json", "")
            }
            val result = when (method) {
                "initialize" -> JSONObject()
                    .put("protocolVersion", "2025-11-25")
                    .put("capabilities", JSONObject().put("tools", JSONObject()))
                    .put("serverInfo", JSONObject().put("name", "PyGlass").put("version", "0.3.0"))
                "ping" -> JSONObject()
                "tools/list" -> {
                    val tools = JSONArray()
                    if (statusToolEnabled) tools.put(JSONObject()
                        .put("name", "pyglass_status")
                        .put("description", "Read the PyGlass server and embedded Python runtime status.")
                        .put("inputSchema", JSONObject().put("type", "object").put("properties", JSONObject())))
                    JSONObject().put("tools", tools)
                }
                "tools/call" -> {
                    val params = request.optJSONObject("params") ?: JSONObject()
                    if (params.optString("name") == "pyglass_status" && statusToolEnabled) {
                        log("Tool called: pyglass_status")
                        JSONObject().put("content", JSONArray().put(JSONObject()
                            .put("type", "text")
                            .put("text", "PyGlass MCP server is online. Embedded Python runtime is available.")))
                    } else {
                        JSONObject().put("isError", true).put("content", JSONArray().put(JSONObject()
                            .put("type", "text").put("text", "Tool is disabled or unknown.")))
                    }
                }
                else -> return json(Response.Status.OK, JSONObject().put("jsonrpc", "2.0").put("id", id)
                    .put("error", JSONObject().put("code", -32601).put("message", "Method not found")))
            }
            log("MCP request: $method")
            json(Response.Status.OK, JSONObject().put("jsonrpc", "2.0").put("id", id).put("result", result))
        } catch (e: Exception) {
            log("Invalid MCP request")
            json(Response.Status.BAD_REQUEST, JSONObject().put("error", e.message ?: "Invalid JSON-RPC request"))
        }
    }

    fun recentActivity(): List<String> = Collections.unmodifiableList(activity.toList())

    private fun log(message: String) {
        val line = "${System.currentTimeMillis()} · $message"
        activity.add(0, line)
        while (activity.size > 60) activity.removeAt(activity.lastIndex)
        onEvent(message)
    }

    private fun json(status: Response.IStatus, body: JSONObject): Response =
        newFixedLengthResponse(status, "application/json; charset=utf-8", body.toString())

    private fun newToken(): String {
        val bytes = ByteArray(32).also { SecureRandom().nextBytes(it) }
        return Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
    }
}

package com.pyglass.ide

import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

class McpHttpClient(
    private val endpoint: String,
    private val bearerToken: String
) {
    private var sessionId: String? = null
    private var protocolVersion = "2025-11-25"
    private var nextId = 1

    fun connectAndListTools(): JSONArray {
        val init = JSONObject()
            .put("protocolVersion", protocolVersion)
            .put("capabilities", JSONObject())
            .put("clientInfo", JSONObject().put("name", "PyGlass").put("version", "0.1.0"))
        val initialized = request("initialize", init)
        val result = initialized.optJSONObject("result")
            ?: throw IllegalStateException("MCP server did not return an initialize result")
        protocolVersion = result.optString("protocolVersion", protocolVersion)
        postNotification("notifications/initialized")
        val toolsResult = request("tools/list", JSONObject()).optJSONObject("result")
            ?: throw IllegalStateException("MCP server did not return a tools list")
        return toolsResult.optJSONArray("tools") ?: JSONArray()
    }

    fun callTool(name: String, arguments: JSONObject): JSONObject {
        val params = JSONObject().put("name", name).put("arguments", arguments)
        return request("tools/call", params).optJSONObject("result")
            ?: throw IllegalStateException("MCP server returned an empty tool result")
    }

    private fun request(method: String, params: JSONObject): JSONObject {
        val id = nextId++
        val body = JSONObject()
            .put("jsonrpc", "2.0")
            .put("id", id)
            .put("method", method)
            .put("params", params)
        return send(body, true)
    }

    private fun postNotification(method: String) {
        val body = JSONObject().put("jsonrpc", "2.0").put("method", method)
        send(body, false)
    }

    private fun send(body: JSONObject, expectsResponse: Boolean): JSONObject {
        val connection = (URL(endpoint).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 12000
            readTimeout = 20000
            doOutput = true
            setRequestProperty("Content-Type", "application/json")
            setRequestProperty("Accept", "application/json, text/event-stream")
            setRequestProperty("MCP-Protocol-Version", protocolVersion)
            sessionId?.let { setRequestProperty("Mcp-Session-Id", it) }
            if (bearerToken.isNotBlank()) setRequestProperty("Authorization", "Bearer $bearerToken")
        }
        try {
            connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val code = connection.responseCode
            if (code !in 200..299) {
                val error = connection.errorStream?.bufferedReader()?.use { it.readText() }.orEmpty()
                throw IllegalStateException("MCP HTTP $code: ${error.take(300)}")
            }
            connection.getHeaderField("Mcp-Session-Id")?.let { sessionId = it }
            if (!expectsResponse) return JSONObject()
            val raw = connection.inputStream.bufferedReader().use { it.readText() }
            val jsonText = if (raw.trimStart().startsWith("data:")) {
                raw.lineSequence().filter { it.startsWith("data:") }
                    .map { it.removePrefix("data:").trim() }
                    .lastOrNull { it.isNotBlank() } ?: "{}"
            } else raw
            val response = JSONObject(jsonText)
            if (response.has("error")) {
                val error = response.getJSONObject("error")
                throw IllegalStateException(error.optString("message", "MCP request failed"))
            }
            return response
        } finally {
            connection.disconnect()
        }
    }
}

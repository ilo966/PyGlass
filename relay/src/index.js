export class PyGlassRelay {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.phone = null;
    this.pending = new Map();
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/internal/register" && request.method === "POST") {
      const { tokenHash } = await request.json();
      if (typeof tokenHash !== "string" || tokenHash.length !== 64) {
        return Response.json({ error: "Invalid token hash" }, { status: 400 });
      }
      if (await this.ctx.storage.get("tokenHash")) { return Response.json({ error: "Session is already registered" }, { status: 409 }); }
      await this.ctx.storage.put("tokenHash", tokenHash);
      return Response.json({ ok: true });
    }

    const expected = await this.ctx.storage.get("tokenHash");
    const supplied = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
    if (!expected || !supplied || !(await matchesToken(supplied, expected))) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (url.pathname === "/mcp" && request.method === "DELETE") {
      await this.ctx.storage.delete("tokenHash");
      for (const ws of this.ctx.getWebSockets()) {
        try { ws.close(1000, "Session revoked"); } catch {}
      }
      this.phone = null;
      return new Response(null, { status: 204 });
    }

    if (url.pathname === "/connect" && request.headers.get("Upgrade") === "websocket") {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      this.phone = server;
      return new Response(null, { status: 101, webSocket: client });
    }

    if (url.pathname === "/mcp" && request.method === "POST") {
      const phone = this.ctx.getWebSockets()[0] || this.phone;
      if (!phone) return Response.json({ error: "PyGlass phone is offline" }, { status: 503 });
      const body = await request.text();
      const id = crypto.randomUUID();
      const result = new Promise((resolve) => {
        const timer = setTimeout(() => {
          this.pending.delete(id);
          resolve(Response.json({ error: "Phone request timed out" }, { status: 504 }));
        }, 25000);
        this.pending.set(id, (message) => {
          clearTimeout(timer);
          resolve(new Response(message.body ?? "", {
            status: message.status || 200,
            headers: { "Content-Type": message.contentType || "application/json" }
          }));
        });
      });
      phone.send(JSON.stringify({ type: "mcp_request", id, body }));
      return result;
    }

    return Response.json({ error: "Not found" }, { status: 404 });
  }

  webSocketMessage(_socket, raw) {
    let message;
    try { message = JSON.parse(raw); } catch { return; }
    if (message?.type === "mcp_response" && typeof message.id === "string") {
      const resolve = this.pending.get(message.id);
      if (resolve) {
        this.pending.delete(message.id);
        resolve(message);
      }
    }
  }

  webSocketClose(socket) {
    if (this.phone === socket) this.phone = null;
  }

  webSocketError(socket) {
    if (this.phone === socket) this.phone = null;
  }
}

async function matchesToken(token, expectedHex) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const actual = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return actual === expectedHex;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") return Response.json({ ok: true, service: "PyGlass relay" });

    const register = url.pathname === "/v1/register" && request.method === "POST";
    const match = url.pathname.match(/^\/(?:v1\/connect|mcp)\/([a-zA-Z0-9_-]{20,80})$/);
    if (!register && !match) return Response.json({ error: "Not found" }, { status: 404 });

    if (register) {
      const { sessionId, token } = await request.json();
      if (!/^[a-zA-Z0-9_-]{20,80}$/.test(sessionId || "") || typeof token !== "string" || token.length < 32) {
        return Response.json({ error: "Invalid session credentials" }, { status: 400 });
      }
      const id = env.PYGLASS_RELAY.idFromName(sessionId);
      const stub = env.PYGLASS_RELAY.get(id);
      const tokenHash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)))].map((b) => b.toString(16).padStart(2, "0")).join("");
      const response = await stub.fetch("https://relay.internal/internal/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tokenHash })
      });
      if (!response.ok) return response;
      return Response.json({ ok: true, sessionId, mcpUrl: `${url.origin}/mcp/${sessionId}`, connectUrl: `${url.origin}/v1/connect/${sessionId}` });
    }

    const sessionId = match[1];
    const id = env.PYGLASS_RELAY.idFromName(sessionId);
    const stub = env.PYGLASS_RELAY.get(id);
    const target = new URL(request.url);
    target.pathname = url.pathname.startsWith("/mcp/") ? "/mcp" : "/connect";
    return stub.fetch(new Request(target, request));
  }
};

# PyGlass Cloud Relay

Cloudflare Worker + SQLite-backed Durable Object relay for PyGlass MCP hosting.

## Status

This is the relay scaffold, not a deployed public service yet. The Android app still needs its matching registration, WebSocket, and MCP request/response bridge before an AI client can use it.

## Free-tier target

The design uses a SQLite-backed Durable Object, which Cloudflare makes available on the Workers Free plan. Free usage is limited and can change; check the current [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and [limits](https://developers.cloudflare.com/workers/platform/limits/) before public deployment.

## Deploy

1. Create a Cloudflare account and open Workers & Pages.
2. Install Node.js and Wrangler on a computer.
3. From this folder, run `npm install` then `npx wrangler deploy`.
4. Configure the resulting Worker URL in the PyGlass app after the Android relay client is implemented.

Do not publish session tokens, API credentials, or private configuration in this repository.

## Protocol outline

- Android app registers a random session ID and high-entropy bearer token.
- Android app opens an authenticated WebSocket to the session's Durable Object.
- MCP clients POST JSON-RPC requests to `/mcp/{sessionId}` with the bearer token.
- The relay forwards each request to the connected phone and returns the phone's response.
- A disconnected phone returns HTTP 503; a request that does not receive a phone response times out.

The phone-side bridge must validate and approve tool calls locally. Do not expose arbitrary Python execution or unrestricted file access as an automatically approved MCP tool.

# PyGlass IDE

A landscape Android Python IDE prototype with a glass-inspired interface and an embedded Python runtime.

## Requirements
- Android Studio
- JDK 17
- Android SDK Platform 36
- Gradle 8.13
- Internet connection for the first Gradle sync

## Build
1. Open this repository in Android Studio.
2. Let Gradle sync finish.
3. Select **Build > Build Bundle(s) / APK(s) > Build APK(s)**.
4. Find the debug APK at `app/build/outputs/apk/debug/app-debug.apk`.

## Compatibility
- Minimum Android: 8.0 (API 26).
- Python: 3.11 embedded with Chaquopy.
- ABIs configured: `arm64-v8a` and `armeabi-v7a`.
- Orientation: landscape.

## Current prototype
- Python runs locally inside the app process.
- Saved `.py` files are stored in app-private storage.
- Includes an HTML/CSS/JavaScript editor shell, output panel, basic indentation, file save/open and local execution bridge.
- Syntax-colored token rendering and external file import/export are not implemented yet.

Run only code you trust: Python scripts execute inside the app process and may access the app's private files.

## Dependency
[Chaquopy documentation](https://chaquo.com/chaquopy/doc/current/)


## Hosted MCP server (early implementation)

PyGlass is being extended to host an MCP server through a Cloudflare Worker relay. The Android app keeps an outbound WebSocket open; MCP-compatible clients send authenticated JSON-RPC requests to the Worker URL. The phone must remain online with PyGlass open.

### Cloudflare relay deployment

The relay source is in `relay/`. It uses a SQLite-backed Durable Object.

1. Install Node.js on a computer.
2. In a terminal, enter the `relay` folder.
3. Run `npm install`.
4. Run `npx wrangler login` and authorize your Cloudflare account.
5. Run `npx wrangler deploy`.
6. Copy the Worker HTTPS URL into PyGlass's **PyGlass MCP Server** panel.

Do not put bearer tokens in GitHub or share them publicly. The initial app build exposes only a basic status tool; arbitrary Python execution and file reading are intentionally not exposed. This feature is experimental and has not yet been validated against all MCP clients. The relay currently supports authenticated JSON-RPC POST requests; clients requiring additional Streamable HTTP features (such as server-sent event streams) may not be compatible yet.

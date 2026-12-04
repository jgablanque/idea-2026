# BeYou static demo

This folder is a frontend-only version of BeYou. It does not need the Node.js backend.

## Publish from a `demo` branch

1. Copy the **contents** of this folder (`index.html`, `app.js`, `styles.css`, `demo-api.js`, and `assets/`) into the root of your `demo` branch.
2. In GitHub, open the repository's **Settings → Pages**.
3. Choose **Deploy from a branch**, select `demo` and `/(root)`, then save.
4. Open the Pages URL GitHub provides after its deployment finishes.

The page uses external CDN libraries and fonts, so visitors need an internet connection. Camera features require permission and a secure origin such as the HTTPS GitHub Pages URL.

Settings are temporary and reset when the page reloads. Suggestions and hosted AI garment generation are unavailable without a backend. The in-browser fitting tools and local `.glb`/`.gltf` garment preview remain available.

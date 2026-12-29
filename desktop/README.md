# Dong Boys Racing — Desktop App

Native macOS, Windows, and Linux wrapper for **Dong Boys Racing — Wodonga 3690** with an **embedded authoritative LAN Co-op server**.

Every packaged executable supports all three modes out of the box:

- **Solo Grand Prix & Park Explorer:** Runs offline inside the native window (served from an internal `127.0.0.1` loopback server for full ES modules, WebGL2, and `/audio/` support).
- **Host Local Network Co-op:** Starts the bundled `server/dist/server.mjs` authoritative server in-process on `0.0.0.0:3000` (auto-falling back if port `3000` is busy) and cleanly shuts it down when you stop hosting or close the window.
- **Join Local Network Co-op:** Connects directly to any LAN host (`ws://<host-ip>:3000/ws`) from inside the app.

## Browser Mates Can Join Zero-Install

When you host from the Desktop App, mates on the same Wi-Fi/LAN do **not** need to download the desktop app:

1. Click **Host LAN Co-op** in the Desktop App.
2. Share the displayed LAN URL (e.g. `http://192.168.1.42:3000` or the `.local` address) or let mates scan the on-screen QR code.
3. Mates open that link in Safari, Chrome, or Edge and join your lobby immediately.

## Build & Package

1. **Build the client and LAN server bundles** from the repository root:

   ```bash
   npm run build
   ```

2. **Install desktop packaging dependencies** (first time only):

   ```bash
   cd desktop
   npm install
   ```

3. **Run locally in Electron (dev preview of built bundles):**

   ```bash
   npm start
   ```

4. **Create distributable installers** (outputs to `desktop/dist/`):

   ```bash
   npm run pack        # Unpacked app directory (fast local smoke test)
   npm run dist:mac    # macOS .dmg + .zip (arm64 + x64, unsigned)
   npm run dist:win    # Windows portable .exe + NSIS installer (x64)
   npm run dist:linux  # Linux AppImage (x64)
   ```

## Platform Notes

- **macOS Gatekeeper (unsigned local builds):** Local `dist:mac` builds set `identity: null` so no Apple Developer certificate is required. On first launch on another Mac, **Right-click → Open** (or Control-click → Open) the app once to bypass Gatekeeper.
- **Windows Firewall (LAN Co-op hosting):** The first time you click **Host LAN Co-op** on Windows, click **Allow access** for **Private networks** in the Windows Defender Firewall prompt so mates can reach TCP port `3000` on your LAN.

## Automated GitHub Releases

`.github/workflows/release-desktop.yml` automatically builds macOS (`arm64` + `x64` `.dmg`/`.zip`) and Windows (`x64` `.exe`) apps and publishes them to GitHub Releases whenever you do any of the following:

1. **Bump `"version"` in `package.json` or `desktop/package.json` and push to `main`** (e.g., `0.1.0` → `0.2.0` publishes `v0.2.0`).
2. **Include `[release]` (or start with `release:` / `feat!:`) in a commit message pushed to `main`.**
3. **Push a version tag** (`git tag v0.2.0 && git push origin v0.2.0`).
4. **Click "Run workflow"** on the **Release Desktop Apps** workflow in GitHub Actions.

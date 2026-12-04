# PZO

Fan-style browser launcher for **Project Zomboid Online** that boots the real WebGPU greenhouse showcase (no rickroll).

[![HTML](https://img.shields.io/badge/HTML-Launcher-black?style=flat-square&logo=html5&logoColor=white)](#)
[![Three.js](https://img.shields.io/badge/Three.js-0.187-WebGPU?style=flat-square&logo=threedotjs&logoColor=white)](#)
[![Windows](https://img.shields.io/badge/Serve-localhost%3A8080-blue?style=flat-square&logo=windows&logoColor=white)](#)

---

## Quick Start

1. Clone or open this repo root.
2. Double-click **`RUN.bat`** — starts the local server and opens the menu in your browser.
3. **New Game** → survivor setup → pick **play area** (default **Suburban neighborhood** → `world-neighborhood.html`, or **Greenhouse** → `game.html` with full EHR/HUD). **Continue** uses last level + survivor.
4. Keep the server window open while playing.

First run downloads missing `assets/` files when online (~8 MB).

---

## Controls (in-game)

- **W A S D** — move · **Shift** — run · **C** — camera · **G** / **F** / **H** — god rays, fog, HUD
- HUD **Menu** link returns to the launcher.

Requirements: Chrome or Edge with WebGPU. Use `http://localhost:8080/` — not `file://`.

**Player model:** Dev panel → Character → **Model preset** — `soldier` (default) or `basp` (`SKM_BASP_SandboxCharacter.glb` at repo root). Page reloads. Export separate `Idle` / `Walk` / `Run` clips in Blender when ready; until then BASP uses `ArmatureAction` as a stand-in for all states.

## GitHub Pages (static workflow)

- **Live URL:** [https://gamedev44.github.io/PZO/](https://gamedev44.github.io/PZO/) after `main` deploys (Actions → *Deploy static content to Pages*).
- Entry: **`index.html`** → **New Game** → `spawn.html` → `game.html`.
- Commit **`assets/`**, **`src/`**, **`game.html`**, and root **`SKM_BASP_SandboxCharacter.glb`** so loads work on Pages (no `RUN.bat` on the server).
- Asset paths resolve from the repo root via `src/paths.js` (`import.meta.url`), so the `/PZO/` project path matches local `http://localhost:8080/`.
- WebGPU: Chrome or Edge only; HTTPS is required (Pages provides it). Do not open raw `file://` URLs.
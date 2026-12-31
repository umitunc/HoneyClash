<div align="center">

<img src="public/assets/logo/honey-clash-font-type.webp" alt="HoneyClash Logo" width="420" />

### 3D 1v1 Online Bee Duel

**Gather nectar, fly home, and sting honey raiders!**  
A real-time multiplayer 3D arena game built with **TypeScript**, **Three.js**, **Vite**, and an **authoritative Node.js WebSocket server**.

![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-0.172-000000?style=flat-square&logo=three.js&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6.0-646CFF?style=flat-square&logo=vite&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-ws-339933?style=flat-square&logo=node.js&logoColor=white)
![Vitest](https://img.shields.io/badge/Tests-Vitest-6E9F18?style=flat-square&logo=vitest&logoColor=white)

[Features](#-features) • [Controls](#-controls) • [Getting Started](#-getting-started) • [Architecture](#-architecture) • [Asset Pipeline](#-asset-pipeline--licenses)

</div>

---

## Overview

**HoneyClash** pits two players against each other in a sunlit 3D meadow suspended between two rival hives—the **Gold Hive (Left)** and the **Turquoise Hive (Right)**. Race to harvest pollen from four flower tiers, bank nectar back at your hive, duel your opponent in mid-air with 3D stingers, and fend off climbing **Hive Raiders** before the timer runs out.

| Arena & HUD Concept | Hive Raider & Sting Action |
| :---: | :---: |
| ![Arena Gameplay Mockup](docs/mockups/02-arena-gameplay-hud.jpg) | ![Hive Raider Sting Action Mockup](docs/mockups/03-hive-raider-sting-action.jpg) |

| Lobby & Matchmaking | Match Result & Mobile Concept |
| :---: | :---: |
| ![Lobby Matchmaking Mockup](docs/mockups/01-lobby-matchmaking.jpg) | ![Match Result Mobile Mockup](docs/mockups/04-match-result-mobile-preview.jpg) |

---

## Features

- **Real-Time 1v1 Multiplayer (`/ws`):** Automatic matchmaking queue and 4-character **Private Room** codes with a `3 → 2 → 1` countdown.
- **Single-Player vs Bot:** Server-side AI opponent with selectable **Easy**, **Normal**, and **Hard** difficulties.
- **Configurable Match Duration:** Choose `60s`, `90s`, or `120s` matches directly from the lobby (clamped between `30s` and `180s`).
- **Authoritative Server Simulation:** Shared, DOM-free physics and rules engine running at **30 Hz** tick rate with **20 Hz** snapshot broadcasts and smooth client-side interpolation.
- **Hive Raiders & Defense Bonus:** Raiders periodically climb the trees to steal honey. Sting their hand (`X` / Right-Click) to knock them down and earn a **+15 Honey Defense Bonus**.
- **Risk/Reward Aerial Combat:** Landing a stinger on the rival bee briefly stuns them and knocks loose **15 pollen**, at a self-HP cost—bank pollen at your hive to heal!
- **Home Return Boost:** Collecting pollen charges your **Return Home Boost** (`G`) for high-speed dashes back to your hive.
- **Hybrid 3D Visuals:** Procedural bee rig (chitin PBR, veined wings, growing pollen baskets, animated fur), GPU-instanced wind-swayed meadow grass, Poly Haven 1K PBR textures, and a golden-hour HDRI skybox.
- **Bilingual UI & Audio:** Built-in **English / Turkish** language toggle, Web Audio music & CC0 sound effects, and dedicated **Desktop** + **Mobile Touch** controls.

---

## Flower Tiers

| Flower | Pollen | Score Multiplier | Harvest Rate | Respawn | Count |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Daisy** | 30 | `1.0x` | 22 / s | 10s | 12 |
| **Lavender** | 50 | `1.5x` | 24 / s | 14s | 8 |
| **Poppy** | 65 | `2.0x` | 26 / s | 16s | 6 |
| **Golden Sunflower** | 100 | `3.0x` | 30 / s | 20s | 3 |

---

## Controls

| Action | Desktop (Keyboard / Mouse) |
| :--- | :--- |
| **Move (relative to camera)** | `W` `A` `S` `D` |
| **Ascend / Descend** | `Space` / `E` (Up) · `C` / `Q` / `Ctrl` (Down) |
| **Turbo Flight** | `Shift` |
| **Land / Harvest Flower** | `F` (or fly close to a flower) |
| **Return Home Boost** | `G` |
| **Fire Stinger** | `X` or `Right-Click` |
| **Orbit Camera** | `Left-Click Drag` or `Arrow Keys` |
| **Zoom Camera** | `Mouse Wheel` |
| **Toggle Help Overlay** | `H` |

Touch controls (virtual stick and action buttons) are automatically supported on mobile devices via `TouchInputAdapter`.

---

## Getting Started

### Prerequisites

- **Node.js** `>= 20` (LTS recommended)
- **npm** `>= 10`

### 1. Clone & Install

```bash
git clone https://github.com/umitunc/HoneyClash.git
cd HoneyClash
npm install
```

### 2. Run in Development Mode

Starts both the authoritative WebSocket server (`tsx watch`) and the Vite dev server concurrently:

```bash
npm run dev
```

Or run them separately:

```bash
npm run dev:server   # Starts the Node.js WebSocket server (default port: 8080)
npm run dev:client   # Starts the Vite client dev server
```

### 3. Typecheck, Test & Production Build

```bash
npm run typecheck    # TypeScript type checking (tsc --noEmit)
npm test             # Run unit tests with Vitest
npm run build        # Typecheck + build client bundle into dist/
```

### 4. Start Production Server

After running `npm run build`, serve both the static client (`dist/`) and the WebSocket endpoint (`/ws`) from the Node.js server:

```bash
PORT=8080 npm start
```

Verify the server is running via the health endpoint:

```bash
curl http://localhost:8080/health
# {"ok":true,"version":"1.0.1","queue":0,"rooms":0}
```

### Environment Variables

| Variable | Default | Description |
| :--- | :---: | :--- |
| `PORT` | `8080` | HTTP and WebSocket (`/ws`) listening port |

---

## Architecture

HoneyClash enforces clean boundaries across three layers so the simulation core runs identically on the server and stays completely decoupled from DOM/WebGL:

```mermaid
flowchart TD
    subgraph Client["Client (TypeScript + Three.js + Vite)"]
        UI["UI Controller (Lobby · 3-2-1 · HUD · Results)"]
        Input["Input Adapters (Keyboard/Mouse · Touch)"]
        App["GameApp & SnapshotInterpolator"]
        Assets["AssetRegistry (HDRI · PBR · Fallbacks)"]
        Render["3D Scene (Bee · Arena · Grass · Raider · Effects)"]
        WsC["WsGameClient"]
    end

    subgraph Shared["Shared Core (src/shared)"]
        Domain["Domain Types & Interfaces"]
        Config["GameConfig & FlowerCatalog"]
        Protocol["WebSocket Message Protocol (C2S / S2C)"]
        Sim["Simulation Engine (Flight · Flower · Raider · Combat)"]
    end

    subgraph Server["Authoritative Server (Node.js + ws)"]
        Gateway["HTTP & WS Server (/ws, /health, static dist/)"]
        MM["Matchmaker (Queue · Private Rooms · Bot)"]
        Room["MatchRoom (30Hz Physics · 20Hz Snapshots)"]
        Bot["BotPlayerController"]
    end

    UI --> App
    Input --> App
    App --> Render
    Assets --> Render
    App <--> WsC
    WsC <-->|"JSON / WebSocket"| Gateway
    Gateway --> MM
    MM --> Room
    Room --> Sim
    Bot --> Room
    App -.-> Protocol
```

### Project Structure

```text
HoneyClash/
├── public/
│   └── assets/
│       ├── audio/          # Background theme music
│       ├── hdri/           # Golden-hour HDRI environment map
│       ├── logo/           # Layered animated WebP logo assets
│       ├── sfx/            # CC0 WAV sound effects
│       └── textures/       # Poly Haven 1K PBR sets (grass & bark)
├── scripts/
│   ├── deploy.mjs          # Production build & SSH/PM2 deployment script
│   ├── fetch-cc0-assets.mjs# Downloads CC0 HDRI & PBR textures from Poly Haven
│   └── fetch-cc0-sfx.mjs   # Downloads CC0 interface sound effects
├── src/
│   ├── client/
│   │   ├── application/    # GameApp, AudioEngine, SnapshotInterpolator
│   │   ├── infrastructure/ # WsGameClient, AssetRegistry, Input, i18n (EN/TR)
│   │   ├── presentation/   # Three.js factories (Bee, Arena, Grass, Tree/Hive, Raider, UI)
│   │   └── styles/         # HUD & lobby styling
│   ├── server/
│   │   ├── application/    # Matchmaker, MatchRoom, BotPlayerController
│   │   ├── infrastructure/ # WsClientSession, SystemClock
│   │   └── main.ts         # HTTP + WebSocket entrypoint
│   └── shared/
│       ├── config/         # gameConfig.ts, flowerCatalog.ts
│       ├── domain/         # Types, interfaces, math helpers
│       ├── protocol/       # C2S / S2C message validation
│       └── simulation/     # MatchEngine, Flight, Flower, Raider, Combat systems
├── tests/                  # Vitest unit tests (engine, matchmaker, raider & sting)
└── docs/                   # Implementation plan, license log, logo & mockups
```

---

## Asset Pipeline & Licenses

External 3D textures, HDRIs, and sound effects are sourced under **CC0 1.0 (Public Domain)** and can be re-fetched via:

```bash
node scripts/fetch-cc0-assets.mjs
node scripts/fetch-cc0-sfx.mjs
```

| Asset | Type | License | Source |
| :--- | :--- | :--- | :--- |
| `hdri/meadow_sunrise_1k.hdr` | 1K HDRI (`bloem_field_sunrise`) | CC0 1.0 | [Poly Haven](https://polyhaven.com/a/bloem_field_sunrise) |
| `textures/leafy_grass/*` | 1K PBR Texture Set | CC0 1.0 | [Poly Haven](https://polyhaven.com/a/leafy_grass) |
| `textures/tree_bark_03/*` | 1K PBR Texture Set | CC0 1.0 | [Poly Haven](https://polyhaven.com/a/tree_bark_03) |
| `sfx/*.wav` (16 files) | Sound Effects | CC0 1.0 | [Kenney Interface Sounds](https://kenney.nl/assets/interface-sounds) |

See [docs/ASSETS_LICENSES.md](docs/ASSETS_LICENSES.md) for the full license record.

---

<div align="center">
  Made with TypeScript, Three.js &amp; Node.js
</div>

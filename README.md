# Spotify Synesthetic Visualizer

A real-time, browser-based music visualizer that reads your Spotify playback, captures the audio actually playing on your PC, and turns it into a fullscreen WebGL light show that borrows its colours from the album art.

> **Status:** Feature-complete. Spotify "now playing" (OAuth PKCE), real system/input audio capture with spectral analysis, three distinct Three.js scenes, album-art palettes, and a responsive overlay UI are implemented, tested, and documented. Spotify dashboard setup is the only manual step left for live track metadata.

## Features

- **Spotify now playing (optional).** Browser-side Authorization Code + PKCE (no client secret, read-only scopes `user-read-playback-state` and `user-read-currently-playing`). Shows track, artist, album, artwork, playback state and a smoothly interpolated progress bar. Polls every 2.5 s while playing and 3.5 s when idle, refreshes tokens before expiry, retries once on `401`, backs off on network errors/`429` (honouring `Retry-After`), and refreshes immediately when the tab becomes visible again. Without configuration it shows clear in-app setup guidance instead of failing silently.
- **Real audio capture — never simulated.** Capture system audio with `getDisplayMedia` (screen or tab + audio) or a microphone/line-in/Stereo Mix/virtual cable with `getUserMedia`. A Web Audio `AnalyserNode` (FFT 2048) feeds a custom `SpectralAnalyzer`: 64 log-spaced bands (30 Hz – 16 kHz), bass, midrange, treble, RMS energy and a spectral-flux beat/transient detector. Live meters in the Audio panel show the real signal.
- **Three visually distinct WebGL2 scenes.**
  - **Liquid** — an organic, noise-displaced glowing blob with subsurface veins, iridescent rim and orbiting droplets. Bass drives its breathing displacement and bloom; beats send ripples through the surface; treble brightens specular highlights and droplets.
  - **Geometry** — a beat-driven wireframe structure: faceted solid core, three counter-rotating spectrum-textured wireframe shells, a 64-band mirrored instanced equalizer ring, a reactive grid floor with beat shockwaves, and orbiting octahedra. Bass expands the floor and core; mids drive shells and equalizer bars; beats pulse shock rings.
  - **Particles** — a 22,000-point spiral galaxy plus halo dust. Each particle is mapped to a frequency band, so bass swells the core, mids and treble ripple through the arms, and beats flare the disc. 4.5k extra dust points and a nebula backdrop add depth.
- **Album-art colour palettes.** Dominant primary, secondary and accent colours plus a dark tinted background and highlight are extracted from the album art on a 48 px canvas. The palette eases into the scenes, bloom, and every overlay accent (CSS variables) without restarting the scene; changing track fires a brief shimmer pulse. Grayscale or missing artwork falls back to deterministic palettes per track.
- **Polished dark overlay UI.** The visualizer owns the screen; minimal glass panels float above it: now-playing card, style selector, intensity slider (0–200%), fullscreen toggle, audio-source popover, Spotify status popover, and a dismissible "Make it move" prompt when nothing is being captured. Fully responsive from wide desktops down to compact phone layouts, with focus-visible styles and `prefers-reduced-motion` support.

## Tech stack

| Layer        | Choice                                                                     |
| ------------ | -------------------------------------------------------------------------- |
| UI           | React 19                                                                   |
| Language     | TypeScript 5.9 (strict, project references)                                |
| Build tool   | Vite 6                                                                     |
| Rendering    | Three.js r188 (WebGL2, `EffectComposer` + `UnrealBloomPass`, ACES output)  |
| Audio        | Web Audio API (`getDisplayMedia` / `getUserMedia`, `AnalyserNode`)         |
| Spotify auth | Authorization Code with PKCE (browser-only, no backend, no client secret)  |
| Testing      | Vitest 3 (unit tests for auth, API, analysis, palette, formatting, prefs)  |
| Linting      | ESLint 9 + typescript-eslint + React Hooks / React Refresh plugins         |
| Runtime      | Node.js `>= 20.14.0` (npm 10+)                                             |

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org/) `>= 20.14.0` (includes npm) and [Git](https://git-scm.com/)
- A desktop Chromium browser (Chrome or Edge) for **system audio** capture and the best WebGL2 performance. Microphone/input capture also works in current Firefox and Safari.
- Optional: a Spotify account and a free [Spotify Developer](https://developer.spotify.com/dashboard) app for live track metadata and album-art palettes.

### 1. Install dependencies

```bash
cd spotify-synesthetic-visualizer
npm install
```

### 2. Start the dev server

```bash
npm run dev
```

Open <http://localhost:5173>. The app is fully usable at this point: audio capture and all three scenes work without any configuration. The Spotify pill reads "Spotify setup" and opens an in-app guide until you add a Client ID (see [Spotify setup](#spotify-setup-optional)).

### 3. Make it move

1. Click **Add audio** (or the audio pill) in the top bar.
2. Under **System audio**, click **Share system audio**.
3. In the browser picker choose a screen, window, or the Spotify tab, then switch on **"Share system audio"** (for screens/windows) or **"Share tab audio"** (for tabs). The toggle is off by default in some browsers — without it the browser shares no sound.
4. Click **Share**. The pill turns into **System audio live**, the meters move, and the visuals react to the real signal.

Alternatively, under **Audio inputs** pick a microphone, line-in, Stereo Mix or virtual audio cable and click **Listen**.

## Spotify setup (optional, one time)

The app uses Spotify's Authorization Code flow with PKCE entirely in the browser. It needs only your **public Client ID** — never a Client Secret. Spotify redirects back to `/callback` on this app, which exchanges the code for tokens and starts polling your playback.

1. **Create an app.** Open the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard), sign in, and choose **Create app**. Any name/description works; choose **Web API** if asked which APIs you plan to use.
2. **Add Redirect URIs** in the app's settings. They must match exactly, including scheme, host, port and path. Register both loopback spellings so either address works:
   - `http://localhost:5173/callback`
   - `http://127.0.0.1:5173/callback`

   If you also preview a production build (`npm run preview` serves on port `4173`), add `http://localhost:4173/callback` as well. Save the settings.
3. **Copy the Client ID** from the app's settings page (the Client Secret is not needed and should never be put in the frontend).
4. **Create `.env.local`** in the project folder:

   ```bash
   cp .env.example .env.local
   ```

   On Windows PowerShell:

   ```powershell
   Copy-Item .env.example .env.local
   ```

   Set the value:

   ```dotenv
   VITE_SPOTIFY_CLIENT_ID=your_client_id_here
   ```

   `VITE_SPOTIFY_REDIRECT_URI` is optional; when omitted the app uses `<current origin>/callback`, e.g. `http://localhost:5173/callback`. If you set it, it must exactly match a registered Redirect URI.
5. **Allow your Spotify account.** Development-mode Spotify apps only accept accounts listed under the app's **User Management** tab. Add the Spotify account you sign in with (name and email).
6. **Restart** `npm run dev` after changing `.env.local`, reload the page, then click **Connect Spotify** (top pill or now-playing card) and approve the read-only permissions on `accounts.spotify.com`.
7. Start playback in Spotify (desktop app, web player, or phone controlling the same account). The now-playing card shows the track and artwork, the palette transitions to the album-art colours, and audio from your PC drives the scene.

Notes:

- **Read-only.** The app can observe playback but cannot play, pause or skip tracks.
- **Private Session** in Spotify hides listening activity from the Web API, so now playing may appear empty while Private Session is on.
- Tokens are kept in browser `localStorage` (`ssv.spotify.auth.v1`); the short-lived PKCE verifier lives in `sessionStorage` (`ssv.spotify.pending.v1`). **Disconnect** in the Spotify panel clears both. Refreshing tokens and the OAuth callback are handled client-side.
- Playback is read from wherever it is active on your account, so Spotify Connect playback on another device still appears in the now-playing card.

## Audio capture notes

- **Requirements for system audio:** a desktop Chromium browser (Chrome or Edge) on a secure context — `http://localhost` counts as secure, as does HTTPS. The feature is not available in Firefox or Safari.
- **Screen vs. tab:** choose **Entire screen** (or a window) and enable **"Share system audio"** to capture Spotify desktop or any other app. To capture only the browser's audio, choose the **Spotify tab** and enable **"Share tab audio"**.
- **DRM-protected playback:** some browsers share silence when tab-capturing DRM streams such as the Spotify Web Player. If the meters stay at zero, use the Spotify desktop app with entire-screen + "Share system audio", or route playback into an input (Stereo Mix or a virtual audio cable).
- **Audio inputs:** microphones, line-in, "Stereo Mix" (may need enabling in Windows Sound settings) and virtual cables (e.g. VB-CABLE, Voicemeeter) all work. Device labels appear after the first permission prompt. Inputs such as Stereo Mix or a cable output can capture system sound as well.
- **Privacy:** captured audio goes only to a silent gain sink and an `AnalyserNode` — nothing is played back, recorded, or uploaded. No fake or synthesised audio is ever used for reactivity.
- **Analysis:** 2048-point FFT; 64 log-spaced bands (30 Hz – 16 kHz); bass 20–250 Hz, midrange 250–2000 Hz, treble 2–14 kHz; RMS energy; spectral-flux bass onset with a 160 ms beat refractory period. Live meters in the Audio panel display bass, midrange, treble and energy.

## Controls

| Action                         | Control                                                                                  |
| ------------------------------ | ---------------------------------------------------------------------------------------- |
| Switch scene                   | **Liquid** / **Geometry** / **Particles** buttons or keys `1` / `2` / `3`                |
| Change intensity               | Intensity slider (0–200%)                                                               |
| Toggle fullscreen              | `F` key or the top-right button; `Esc` exits fullscreen                                  |
| Open Spotify / audio popovers  | Top-bar pills (or **Setup guide** / **Add audio** on the now-playing card)               |
| Close a popover                | `Esc`, the close button, or clicking/tapping outside                                     |
| Connect / disconnect / refresh | Buttons in the Spotify popover                                                           |
| Start / stop / switch audio    | **Share system audio**, **Listen**, **Stop listening**, **Stop** in the Audio popover    |

Keyboard shortcuts are ignored while typing in inputs/selects or when modifier keys are held. The chosen scene and intensity persist in `localStorage` (`ssv.preferences.v1`). With `prefers-reduced-motion`, ambient scene motion slows down and overlay animations are minimized.

## Configuration

All environment variables are optional. Put local values in `.env.local` (git-ignored); `.env.example` is the tracked template.

| Variable                    | Required | Default             | Description                                                                                          |
| --------------------------- | -------- | ------------------- | ---------------------------------------------------------------------------------------------------- |
| `VITE_SPOTIFY_CLIENT_ID`    | No       | —                   | Public Client ID from the Spotify Developer Dashboard. Blank disables Spotify and shows setup help.  |
| `VITE_SPOTIFY_REDIRECT_URI` | No       | `<origin>/callback` | Must exactly match a Redirect URI registered in the Spotify app (e.g. `http://localhost:5173/callback`). |

### Environment variables and security

Only `.env.example` is tracked by Git. `.env`, `.env.*`, and `*.local` files are ignored, along with keys, certificates, and common credential files.

- **Never commit real credentials.** Keep API keys, tokens, and Spotify client secrets out of tracked files, tests, fixtures, and screenshots.
- **Never put secrets in `VITE_*` variables.** Vite inlines them into the client bundle, so anyone can read them. Only public values such as the Spotify Client ID belong there.
- **No Spotify client secret in this app.** Auth uses Authorization Code with PKCE in the browser; the client secret must never ship to the frontend.
- **If a secret is ever exposed,** rotate it in the Spotify Developer Dashboard immediately and purge it from Git history.

## Scripts

| Script              | What it does                                                                |
| ------------------- | --------------------------------------------------------------------------- |
| `npm run dev`       | Start the Vite dev server with HMR on <http://localhost:5173> (strict port) |
| `npm run build`     | Type-check and create a production build in `dist/`                         |
| `npm run preview`   | Serve the production build locally on port 4173                             |
| `npm run typecheck` | Run the TypeScript project build checks                                    |
| `npm run lint`      | Lint the repository with ESLint                                             |
| `npm test`          | Run the Vitest unit test suite                                              |

Tests cover PKCE helpers, OAuth authorization URL and token exchange, Spotify API response/error mapping (including `204`, `401`, `403`, `429`), spectral analysis (bands, energy, beat detection, silence), album-art palette extraction and fallbacks, formatting helpers, and preference persistence. `npm run build` reports a single chunk larger than 500 kB because Three.js is bundled; the build succeeds and this is expected for a WebGL app.

## Project structure

```text
spotify-synesthetic-visualizer/
├─ public/
│  └─ favicon.svg                 # App icon
├─ src/
│  ├─ App.tsx                     # Root overlay UI, keyboard shortcuts, palette CSS variables
│  ├─ main.tsx                    # Entry; mounts providers around <App />
│  ├─ index.css                   # Dark glass design system, responsive rules, reduced motion
│  ├─ components/
│  │  ├─ SpotifyPanel.tsx         # Spotify status pill, setup guide, connect/disconnect controls
│  │  ├─ AudioPanel.tsx           # Audio pill, system/input capture controls, live meters
│  │  ├─ NowPlayingCard.tsx       # Album art, metadata, playback state, progress
│  │  ├─ VisualControls.tsx       # Scene switcher and intensity slider
│  │  ├─ VisualizerStage.tsx      # Canvas host + WebGL fallback/error states
│  │  ├─ LiveMeters.tsx           # Bass/mid/treble/energy meters
│  │  ├─ ErrorNotice.tsx, icons.tsx
│  ├─ hooks/                      # useAlbumPalette, useFullscreen, useDismiss, useReducedMotion
│  ├─ lib/
│  │  ├─ spotify/                 # config, PKCE helpers, OAuth flow, API client, types (+ tests)
│  │  ├─ audio/                   # AudioEngine (capture, silent sink) + SpectralAnalyzer (+ tests)
│  │  ├─ palette/                 # Album-art colour extraction and loader (+ tests)
│  │  └─ format.ts, preferences.ts, clipboard.ts (+ tests)
│  ├─ providers/                  # SpotifyProvider + context, AudioCaptureProvider + context
│  └─ visualizer/
│     ├─ engine.ts                # Renderer, composer/bloom, render loop, smoothing, resize
│     ├─ types.ts                 # Shared scene/update types and intensity helper
│     ├─ scenes/                  # liquid.ts, geometry.ts, particles.ts, common.ts
│     └─ shaders/noise.ts         # Shared GLSL simplex noise
├─ .env.example                   # Environment template (safe to commit)
├─ index.html                     # HTML entry point
├─ vite.config.ts                 # Vite config (dev port 5173, preview 4173)
├─ vitest.config.ts               # Vitest config (node environment)
├─ eslint.config.js               # ESLint 9 flat config
├─ tsconfig*.json                 # Project references config
└─ package.json
```

## Browser support and limitations

- **WebGL2** is required; without it the stage shows a readable fallback message. If the GPU context is lost, it is restored automatically.
- **System/tab audio capture** requires desktop Chromium (Chrome or Edge) on `localhost` or HTTPS. Firefox and Safari are limited to microphone/input capture (tested layouts and input paths target modern evergreen browsers).
- **Fullscreen** uses the Fullscreen API; all current desktop browsers support it. On iOS Safari, fullscreen is not available for arbitrary elements, so the button is hidden when unsupported.
- **User gestures are required** to start audio capture or enter fullscreen; capture cannot auto-start on page load.
- **Spotify** is read-only: no playback control, search, or queue. Polling means track changes can take up to ~2.5 s to appear, and the progress bar is interpolated between polls (it may briefly lag if playback is controlled from another device). The currently-playing endpoints return `204` when nothing is active; a `403` means the account or app is not permitted to use the Web API.
- **Mobile layouts** are responsive and microphone capture may work, but system-audio capture is a desktop feature.

## Troubleshooting

- **Spotify says "Redirect URI mismatch"** — compare the URI shown in the app's Spotify panel with the Redirect URIs in your dashboard; they must match character for character (scheme, `localhost` vs `127.0.0.1`, port, `/callback`). Restart the dev server after any `.env.local` change.
- **Sign-in is refused or the app returns `403`** — development-mode Spotify apps only allow accounts added under **User Management** in the dashboard. Add your Spotify account, confirm the app is saved, and try again.
- **Connected but nothing playing** — start playback on the account (any Spotify Connect device), turn off Private Session, and use **Refresh now**. The app polls automatically every few seconds.
- **Audio meters stay flat** — reopen **Add audio** and share again, making sure the **"Share system audio"** / **"Share tab audio"** toggle in the browser picker is switched on. For DRM-protected streams use the desktop app with entire-screen system audio or Stereo Mix/virtual cable. Check that the OS output device is actually playing sound.
- **No inputs are listed** — plug in or enable the device (for Stereo Mix, enable it in Windows Sound settings), grant microphone permission when prompted, then reopen the Audio panel. Labels appear after the first permission grant.
- **Spotify rate limiting (`429`)** — the app honours `Retry-After` and backs off; keep a single tab open and it will recover automatically.

## Git workflow

- Commits follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`).
- Each working feature is committed as its own milestone; avoid large catch-all commits.
- Before committing, confirm `git status` shows no `.env*` files (other than `.env.example`), tokens, or build output.

## Roadmap

- [x] Milestone 01: Project initialization, Git, tooling, starter shell
- [x] Spotify authentication (Authorization Code + PKCE) and now-playing integration
- [x] Real audio capture (system + inputs) and spectral analysis
- [x] Three.js synesthetic visual engine with three distinct scenes
- [x] Album-art palettes, overlay UI, responsive polish, tests and documentation

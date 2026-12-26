# Spotify Synesthetic Visualizer

A beautiful, immersive, real-time music visualizer that synchronizes with Spotify playing locally on your PC and turns it into a reactive, synesthetic light show.

> **Status:** Milestone 01 complete. The repository is initialized, tooling is configured, and a starter shell builds and runs. Spotify integration and audio-reactive visuals land in upcoming, separately committed milestones.

## Overview

Spotify Synesthetic Visualizer is a React + TypeScript single-page app built with Vite. The goal is to connect to a listener's Spotify playback and render visuals that respond to the music in real time.

This initial milestone establishes a clean, secure foundation:

- React 19 + TypeScript 5.9 + Vite 6
- Strict TypeScript config with project references
- ESLint 9 flat config (TypeScript, React Hooks, React Refresh)
- A starter landing shell with an animated equalizer motif
- Environment template and ignore rules that keep credentials out of Git

## Tech stack

| Layer      | Choice                                   |
| ---------- | ---------------------------------------- |
| UI         | React 19                                 |
| Language   | TypeScript 5.9 (strict)                  |
| Build tool | Vite 6                                   |
| Linting    | ESLint 9 + typescript-eslint             |
| Runtime    | Node.js 20.14+ (npm 10+)                 |

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org/) `>= 20.14.0` (includes npm)
- [Git](https://git-scm.com/)
- A [Spotify Developer](https://developer.spotify.com/dashboard) account and app, needed once Spotify integration is implemented

### 1. Install dependencies

```bash
cd spotify-synesthetic-visualizer
npm install
```

### 2. Create your local environment file

```bash
cp .env.example .env.local
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env.local
```

Open `.env.local` and fill in the values from your Spotify Developer Dashboard:

| Variable                    | Required | Description                                                                 |
| --------------------------- | -------- | --------------------------------------------------------------------------- |
| `VITE_SPOTIFY_CLIENT_ID`    | Later    | Public Client ID of your Spotify app. Safe to expose in the browser.        |
| `VITE_SPOTIFY_REDIRECT_URI` | Later    | Must exactly match a Redirect URI registered in the Spotify dashboard.      |

The starter shell runs without these values. They are needed for the authentication milestone.

### 3. Start the dev server

```bash
npm run dev
```

Open <http://localhost:5173>.

### Available scripts

| Script              | What it does                                  |
| ------------------- | --------------------------------------------- |
| `npm run dev`       | Start the Vite dev server with HMR            |
| `npm run build`     | Type-check and create a production build      |
| `npm run preview`   | Serve the production build locally            |
| `npm run typecheck` | Run the TypeScript project build checks      |
| `npm run lint`      | Lint the repository with ESLint               |

## Environment variables and security

Only `.env.example` is tracked by Git. `.env`, `.env.*`, and `*.local` files are ignored, along with keys, certificates, and common credential files.

- **Never commit real credentials.** Keep API keys, tokens, and Spotify client secrets out of tracked files, tests, fixtures, and screenshots.
- **Never put secrets in `VITE_*` variables.** Vite inlines them into the client bundle, so anyone can read them. Only public values such as the Spotify Client ID belong there.
- **No Spotify client secret in this app.** Browser apps should use Spotify's Authorization Code with PKCE flow (or delegate token exchange to a server). The client secret must never ship to the browser.
- **If a secret is ever exposed,** rotate it in the Spotify Developer Dashboard immediately and purge it from Git history.

## Project structure

```text
spotify-synesthetic-visualizer/
├─ public/
│  └─ favicon.svg            # App icon
├─ src/
│  ├─ App.tsx                # Starter landing shell
│  ├─ index.css              # Global styles and landing visuals
│  ├─ main.tsx               # React entry point
│  └─ vite-env.d.ts          # Typed Vite environment variables
├─ .env.example              # Environment template (safe to commit)
├─ .gitattributes            # Line-ending and binary rules
├─ .gitignore                # Excludes deps, builds, env files, secrets
├─ eslint.config.js          # ESLint 9 flat config
├─ index.html                # HTML entry point
├─ package.json              # Scripts and dependencies
├─ tsconfig.app.json         # App TypeScript config
├─ tsconfig.node.json        # Tooling TypeScript config
├─ tsconfig.json             # Project references root
├─ vite.config.ts            # Vite configuration
└─ README.md
```

## Git workflow

- Commits follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`).
- Each working feature is committed as its own milestone; avoid large catch-all commits.
- Before committing, confirm `git status` shows no `.env*` files, tokens, or build output.
- The initial commit for this repository is `chore: initialize project`.

## Roadmap

- [x] Milestone 01: Project initialization, Git, tooling, starter shell
- [ ] Spotify authentication and playback integration
- [ ] Audio analysis and synesthetic visual engine
- [ ] Visual presets, settings, and polish

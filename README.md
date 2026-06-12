# Claude Code Analytics Dashboard

A **local-first** analytics dashboard for [Claude Code](https://claude.com/claude-code). It reads the session logs Claude Code already writes to `~/.claude` on your own machine and turns them into a live dashboard: token usage over time, plan/usage limits, per-project distribution, and a sortable conversation table.

> 🔒 **100% local.** Your data never leaves your computer. The file reading happens inside the local Vite dev server and is served only over `localhost`. Nothing is uploaded, logged externally, or sent to any third party.

![Claude Code Analytics Dashboard](docs/screenshots/dashboard.png)

---

## Table of contents

- [Features](#features)
- [Screenshots](#-screenshots)
- [How it works](#how-it-works)
- [Requirements](#requirements)
- [Quick start](#quick-start)
- [Usage](#usage)
- [Real data vs. mock data](#real-data-vs-mock-data)
- [Custom themes](#custom-themes)
- [Project structure](#project-structure)
- [Tech stack](#tech-stack)
- [A note on building / deploying](#a-note-on-building--deploying)
- [Privacy](#privacy)
- [License](#license)

---

## Features

- **📊 Live metrics** — total conversations, sessions this month/week, total tokens, projects, and estimated storage. Click any metric card to open a detailed breakdown overlay.
- **📈 Token usage chart** — daily or hourly consumption with selectable time ranges (Today, Yesterday, 7 Days, 1 Month, 3 Months, All Time) plus a custom date-range picker.
- **🍩 Project distribution** — donut chart + legend showing how your tokens split across projects.
- **🎛️ Plan usage widget** — pick your plan (Free, Pro, Max 5×, Max 20×, Teams, or a custom limit) and see tokens used within a rolling **5h / 24h / 7d / 30d** window, with a live reset countdown.
- **🗂️ Conversation table** — every session with model, message count, tokens, last activity, state, and live/running status. Filter by state.
- **🎨 Themes** — built-in Dark, Light, and Dracula themes via a dropdown, plus upload-your-own JSON themes.
- **🔄 Auto-refresh** — real data re-reads every 30 seconds so the dashboard stays current while you work.

## 📸 Screenshots

| | |
| :---: | :---: |
| ![Plan usage widget](docs/screenshots/plan-usage.png) | ![Token usage chart and project distribution](docs/screenshots/charts.png) |
| **Plan usage** — tokens used per 5h / 24h / 7d / 30d window with a live reset countdown. | **Usage over time** — selectable time ranges plus per-project distribution. |
| ![Metric detail overlay](docs/screenshots/metric-detail.png) | ![Theme dropdown](docs/screenshots/themes.png) |
| **Metric detail** — click any card for a breakdown overlay. | **Themes** — Dark / Light / Dracula dropdown + custom JSON themes. |

<p align="center"><img src="docs/screenshots/mobile.png" alt="Dashboard on a phone" width="280"></p>
<p align="center"><em>Responsive layout — reachable from your phone over Wi-Fi (see <a href="#-open-it-on-your-phone-same-wi-fi">mobile setup</a>).</em></p>

## How it works

```
┌─────────────────────────┐      HTTP (localhost only)      ┌──────────────────────────┐
│  Browser (the dashboard)│ ──────────────────────────────▶ │  Vite dev server          │
│  src/*.js + index.html  │   GET /api/claude-data          │  vite.config.js plugin    │
│                         │ ◀────────────────────────────── │  → server/reader.js       │
└─────────────────────────┘        JSON usage data          └────────────┬─────────────┘
                                                                          │ reads (on-device)
                                                                          ▼
                                                              ~/.claude/projects/*.jsonl
                                                              ~/.claude/sessions/*.json
```

1. Claude Code writes a `.jsonl` log per session under `~/.claude/projects/` (and tracks open sessions in `~/.claude/sessions/`).
2. `server/reader.js` streams those files line by line and aggregates token usage (input, output, cache read/write), daily/hourly breakdowns, per-project totals, and a 5-hour rolling window.
3. A small Vite middleware plugin (`vite.config.js`) exposes the result at `GET /api/claude-data` — **served only on localhost**.
4. The browser front-end fetches that endpoint and renders everything with Chart.js + vanilla JS. If the endpoint is unavailable (e.g. Claude Code has never been run), it falls back to generated **mock data** so the UI still works.

The home directory is resolved with Node's `os.homedir()`, so it works the same on **Windows, macOS, and Linux**.

## Requirements

- **Node.js 18+** and npm
- [Claude Code](https://claude.com/claude-code) installed and used at least once (so `~/.claude/projects/` exists). *Optional* — without it the dashboard runs on mock data.

## Quick start

```bash
# 1. Clone
git clone https://github.com/Pakkapon06/claude-code-analytics-dashboard.git
cd claude-code-analytics-dashboard

# 2. Install dependencies
npm install

# 3. Start the dashboard
npm run dev
```

Then open **http://localhost:3000**.

> ✅ Yes — this works out of the box for anyone who clones it. It reads *your own* `~/.claude` directory. If you've never used Claude Code, it shows realistic mock data instead, and a built-in Setup Guide explains how to enable real data.

### Available scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Start the dashboard on `localhost:3000` with the real-data API. **This is the one you want.** |
| `npm run dev:network` | Same, but also exposes it on your LAN (`--host`). |
| `npm run build` | Build a static front-end into `dist/` (mock data only — see note below). |
| `npm run preview` | Preview the static build. |

To use a different port: `PORT=5000 npm run dev`.

### 📱 Open it on your phone (same Wi-Fi)

The dashboard layout is fully responsive, so it looks great on a phone. Because the data lives on your computer (in `~/.claude`), your computer stays the "server" and your phone is just a remote screen on the same network.

1. **Start with network access** instead of the normal dev command:

   ```bash
   npm run dev:network
   ```

   This runs Vite with `--host`, which exposes the dashboard to other devices on your local network. After it starts, Vite prints something like:

   ```
   ➜  Local:   http://localhost:3000/
   ➜  Network: http://192.168.1.42:3000/   ← use this one on your phone
   ```

2. **Make sure your phone and computer are on the same Wi-Fi** (same router/network).

3. **On your phone's browser, open the `Network` URL** Vite printed — e.g. `http://192.168.1.42:3000`.

4. *(Optional)* **Add it to your home screen** for an app-like experience — in Safari tap **Share → Add to Home Screen**, or in Chrome tap **⋮ → Add to Home screen**.

> 💡 **Can't find the Network URL?** Look up your computer's local IP manually and use `http://<that-ip>:3000`:
> - **Windows:** run `ipconfig` and read the **IPv4 Address** (usually starts with `192.168.` or `10.`).
> - **macOS:** run `ipconfig getifaddr en0` (Wi-Fi).
> - **Linux:** run `hostname -I` and use the first address.

> 🔥 **Phone can't connect?** It's almost always a firewall. On Windows the first time you run `dev:network`, allow Node.js through **Windows Defender Firewall** when prompted (or allow it for **Private networks**). Also confirm both devices are on the same network — guest Wi-Fi or "client isolation" on some routers blocks device-to-device traffic.

> 🔒 **Privacy note:** `dev:network` only exposes the dashboard to devices on **your local network** — it is *not* on the public internet. Don't run it on untrusted/public Wi-Fi, since anyone on the same network could reach `http://<your-ip>:3000`.

## Usage

- **Switch themes** — use the theme dropdown in the header (Dark / Light / Dracula), or **Upload Theme** for a custom JSON theme.
- **Change the time range** — click a preset (Today → All Time) or pick a custom **From → To** range with the calendar pickers. The chart and table update together.
- **Inspect a metric** — click any of the six metric cards to open a blurred overlay with a detailed breakdown (by state, model, token type, project, etc.).
- **Track plan usage** — click the plan name (e.g. **Pro ▾**) in the Plan Usage widget to choose your plan or set a custom token limit. Switch the **5h / 24h / 7d / 30d** tabs to see usage and the reset countdown for each window.
- **Refresh** — real data auto-refreshes every 30s; the **Refresh** button forces an immediate re-read.

> ℹ️ **About plan limits:** Anthropic does not publicly disclose exact token quotas, so the plan presets are *approximate* and meant as a personal gauge. Adjust them (or set a custom limit) to match your observed usage.

## Real data vs. mock data

The header shows a banner telling you which mode you're in:

- **🟢 Live Data** — reading from `~/.claude`. Auto-refreshes every 30s.
- **🟡 Mock Data** — the API couldn't read `~/.claude/projects/`. The dashboard runs on generated sample data and shows a **Setup Guide** button explaining how to switch to real data.

Common reasons you'd see mock data:

1. Claude Code hasn't been run yet, so `~/.claude/projects/` doesn't exist.
2. You opened `index.html` directly instead of starting via `npm run dev` (the reader only runs inside the Vite dev server).

## Custom themes

Click **Upload Theme** in the header and pick a `.json` file. It applies instantly and is remembered in your browser's `localStorage`. Only `name` and `colors` are required — any color you omit falls back to the Dark theme.

```json
{
  "name": "My Theme",
  "colors": {
    "bgPrimary":     "#09090b",
    "bgSecondary":   "#111113",
    "bgCard":        "#18181b",
    "bgCardHover":   "#27272a",
    "textPrimary":   "#fafafa",
    "textSecondary": "#a1a1aa",
    "textMuted":     "#52525b",
    "accent":        "#f97316",
    "accentHover":   "#ea580c",
    "accentLight":   "#fed7aa",
    "border":        "#27272a",
    "borderAccent":  "#f97316",
    "success":       "#22c55e",
    "warning":       "#eab308",
    "danger":        "#ef4444",
    "info":          "#3b82f6",
    "chartColors":   ["#f97316", "#3b82f6", "#a855f7", "#22c55e"],
    "chartGrid":     "#27272a",
    "chartText":     "#71717a"
  }
}
```

Built-in themes live in [`src/themes/`](src/themes/) if you want to use one as a starting point.

## Project structure

```
claude-code-analytics-dashboard/
├── index.html              # App shell, layout, and modals
├── vite.config.js          # Vite config + the /api/claude-data middleware plugin
├── server/
│   └── reader.js           # Reads & aggregates ~/.claude session logs (on-device)
├── src/
│   ├── main.js             # UI controller — rendering, events, plan widget, themes
│   ├── dataSource.js       # Fetches real data; falls back to mock
│   ├── mockData.js         # Generates sample data when real data is unavailable
│   ├── charts.js           # Chart.js line + donut setup
│   ├── datePicker.js       # Custom date-range picker
│   ├── themeManager.js     # Theme loading, switching, localStorage persistence
│   ├── icons.js            # Inline SVG icon system
│   ├── style.css           # Tailwind + Hero UI design system
│   └── themes/             # Built-in theme JSON files (dark-orange, light, dracula, glass)
└── package.json
```

## Tech stack

- [Vite](https://vitejs.dev/) — dev server, build tooling, and the local data API
- [Chart.js](https://www.chartjs.org/) — line and donut charts
- [Tailwind CSS](https://tailwindcss.com/) — utility styling, on top of a small Hero UI–style design system
- [Heroicons](https://heroicons.com/) + [Inter](https://rsms.me/inter/) — icons and typography
- Vanilla JavaScript (ES modules) — no front-end framework

## A note on building / deploying

This dashboard is designed to **run locally** with `npm run dev`. The real-data API (`/api/claude-data`) is implemented as **Vite dev-server middleware**, so:

- `npm run build` produces a static site **without** that endpoint — it would only ever show mock data.
- You should **not** deploy this to a public host expecting real data, and you wouldn't want to anyway, since that would mean uploading your private `~/.claude` logs.

Keep it local. That's the whole point. 🙂

## Privacy

- All file reading happens in the local Vite dev-server process on your machine.
- Data is served over loopback (`localhost`) only.
- Nothing is uploaded, sent to a server, or cached beyond your machine's RAM and your browser's `localStorage` (used only for your theme and plan preferences).

## License

[MIT](LICENSE) © Pakkapon06

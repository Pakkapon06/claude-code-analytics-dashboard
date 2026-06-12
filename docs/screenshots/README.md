# Screenshots

Drop the dashboard screenshots here using **exactly these filenames** so the main
[`README.md`](../../README.md) picks them up automatically:

| Filename | What to capture | Suggested size |
| --- | --- | --- |
| `dashboard.png` | The full dashboard (hero shot) — header, metric cards, plan widget, charts, and the top of the conversations table. | ~1400px wide |
| `plan-usage.png` | A close-up of the **Plan Usage** widget, ideally with one of the 5h/24h/7d/30d tabs active. | ~900px wide |
| `charts.png` | The **Token Usage Over Time** chart together with the **Project Distribution** donut. | ~1400px wide |
| `metric-detail.png` | A metric card clicked open, showing the blurred **detail overlay** (e.g. "Total Tokens"). | ~900px wide |
| `themes.png` | The **theme dropdown** open, or the app rendered in the Dracula/Light theme. | ~900px wide |
| `mobile.png` | The dashboard at a narrow/phone width (use your browser's device toolbar at ~390px, or a real phone). | ~390px wide |

## How to capture

1. Run the app: `npm run dev`, then open <http://localhost:3000>.
2. Use your OS screenshot tool:
   - **Windows:** `Win` + `Shift` + `S` (Snipping Tool), then save as PNG.
   - **macOS:** `Cmd` + `Shift` + `4` (drag to select), or `Cmd` + `Shift` + `5`.
3. For the **mobile** shot, open DevTools (`F12`) → toggle the device toolbar (`Ctrl`/`Cmd` + `Shift` + `M`) → pick a phone preset → screenshot.
4. Save each file into this folder with the matching name above.

## ⚠️ Privacy

Your real dashboard shows **your own** project names and token counts. If this repo is
public, either:

- switch to **mock data** before capturing (rename/move `~/.claude/projects` temporarily, or capture on a machine that hasn't run Claude Code), **or**
- crop / blur anything you'd rather not share.

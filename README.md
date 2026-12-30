# JEE Main Simulator

An offline desktop CBT-style practice simulator for JEE Main, built with **Tauri v2**, **React**, **TypeScript**, and **Vite**.

## Features

- **ZIP-based question papers (schema 1.0)** — Import a `.zip` archive containing `questions.json` and `images/*.png` and jump straight into the test. See [zip-format-spec.md](zip-format-spec.md) for the full format.
- **Zero-dependency in-memory ZIP reader** — Reads STORE and DEFLATE archives directly in memory with path-safety checks and validation (schema version, duplicate/missing questions & answers, image existence, question count).
- **Rich question rendering** — Supports LaTeX math via **KaTeX**, multiple question figures, image-only or text+image options, single-choice MCQ, multi-choice (`multi_mcq`), and numerical questions.
- **Difficulty / timer presets** — Choose **Easy (3 hrs)**, **Moderate (2 hrs)**, or **Difficult (1 hr)** before starting the test.
- **Subject-wise results & feedback graphs** — After submitting, view:
  - Attempt breakdown bar (Correct / Wrong / Skipped)
  - Subject-wise marks chart
  - Average time per question by subject chart
  - Subject-wise and section-wise breakdown tables
  - Question-by-question review and CSV export
- **Local-first storage** — Saved papers and attempts stay on your computer (app data folder in Tauri, `localStorage` in browser dev mode).

## Development

### Prerequisites
- [Node.js](https://nodejs.org/) (with npm)
- [Rust & Cargo](https://www.rust-lang.org/tools/install)
- Windows: Visual Studio C++ Build Tools & WebView2 Runtime (pre-installed on Windows 10/11)

### Run locally
```powershell
npm install
npm run dev        # Frontend only (browser)
npm run tauri dev  # Full desktop app
```

### Build frontend
```powershell
npm run build
```

## Packaging for Windows

```powershell
npm run tauri build
```

Outputs:
- Installer: `src-tauri\target\release\bundle\nsis\JEE Main Simulator_0.1.0_x64-setup.exe`
- Standalone executable: `src-tauri\target\release\jee-simulator.exe`

> Build artifacts (`dist/`, `src-tauri/target/`, `*.exe`, `*.msi`) are excluded via `.gitignore` and should be attached to GitHub Releases instead.

## Project Structure

- `src/lib/zipImport.ts` — In-memory ZIP reader and schema 1.0 parser
- `src/lib/scoring.ts` — Scoring engine (MCQ, `multi_mcq`, numerical, subject-wise marks & timing)
- `src/screens/ImportScreen.tsx` — ZIP import and difficulty/timer selection
- `src/screens/ExamScreen.tsx` — Timed CBT exam interface with KaTeX and image rendering
- `src/screens/ResultScreen.tsx` — Score summary, feedback graphs, subject/section tables, and CSV export
- `src-tauri/` — Tauri v2 desktop backend and Windows installer configuration
- `zip-format-spec.md` — Specification for question paper ZIP archives

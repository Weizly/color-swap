# Color Swap

Local desktop app (Electron) for **batch color-swapping clothing photos** using AI image models — Google Gemini (Nano Banana) or OpenAI `gpt-image-2`.

Made for e-commerce teams: take one product photo, add one or more color references (a garment in the target color, or a fabric swatch), and generate the same product in every colorway — same fabric texture, same background, same model, same framing.

## Features

- **Two providers** — Gemini (Nano Banana Pro / 2 / 1) and OpenAI `gpt-image-2`, switchable per job.
- **Three prompt modes**:
  - *Model · neutral pose* — keep the model, swap the color, clean standing pose.
  - *Hanger · fabric drape* — keep the hanger shot and natural fabric drape, swap only the color.
  - *Model · pose variation* — generate distinct natural poses while keeping color and everything else.
- **Parameter combos** — select multiple aspect ratios, sizes/qualities, and models at once; the app generates the full cartesian product.
- **Job queue** — configurable concurrency (1–10), automatic retries with backoff, per-task status.
- **Batch tools** — retry failed/selected tasks, re-roll versions, export a whole job as a ZIP.
- **Local & private** — runs entirely on your machine. API keys are encrypted with the OS keychain (Electron `safeStorage`) and never leave your computer except to call the provider APIs directly.

## Getting started

Requirements: [Node.js](https://nodejs.org) 20+.

```bash
git clone https://github.com/weizly/color-swap.git
cd color-swap
npm install
npm start
```

Then open **Settings** in the app and paste your API key(s):

- **Gemini** — create a key at [Google AI Studio](https://aistudio.google.com/apikey) (`AIza...`)
- **OpenAI** — create a key at [platform.openai.com](https://platform.openai.com/api-keys) (`sk-...`)

Keys can be tested and cleared from the same panel.

## Usage

1. Drop a **product image** (the garment to recolor).
2. Drop one or more **color references** — each reference produces its own set of generations.
3. Pick a prompt mode, a provider, and the parameter combos you want.
4. Launch the job and watch the queue. Failed tasks can be retried individually or in bulk.
5. Export the results as a ZIP, or open the output folder directly.

Generated images are saved to the output folder set in Settings (defaults to the app's user-data directory).

## Building distributables

```bash
npm run build:mac   # .dmg (arm64 + x64)
npm run build:win   # portable .exe + .zip (x64)
```

Artifacts land in `dist/`.

## Project structure

```
main.js          Electron main process: windows, IPC, settings, key storage
preload.js       Context-isolated bridge between main and renderer
lib/
  providers.js   Provider registry (models, axes, combo builder)
  prompts.js     Color-swap prompt templates
  gemini.js      Gemini image generation
  openai.js      OpenAI image generation
  queue.js       Job/task queue with concurrency and retries
  retry.js       Retry with backoff
  files.js       Output paths, mime types, ZIP export
renderer/        UI (vanilla HTML/CSS/JS)
```

## License

[GPL-3.0](LICENSE) © [Weizly](https://weizly.com) (WEIZ CORP)

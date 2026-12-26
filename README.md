<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./public/fcp-logo-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="./public/fcp-logo-light.png" />
    <img alt="F*cp — cp with friends" src="./public/fcp-logo-light.png" width="280" />
  </picture>
</p>

<p align="center">
  <strong>Solve Codeforces solo, or race up to 5 friends in C++20.</strong><br />
  Built for the Sarvam Year-End Hackathon · Powered by Sarvam AI.
</p>

<p align="center">
  <a href="https://f-cp.vercel.app"><strong>Live Demo</strong></a> &nbsp;·&nbsp;
  <a href="https://f-cp.vercel.app/solo">Solo</a> &nbsp;·&nbsp;
  <a href="https://f-cp.vercel.app/spaces">Spaces</a> &nbsp;·&nbsp;
  <a href="#how-sarvam-ai-powers-fcp">Architecture</a> &nbsp;·&nbsp;
  <a href="#run-locally">Run Locally</a>
</p>

<p align="center">
  <img alt="F*cp landing page" src="./docs/screenshots/landing.png" width="100%" />
</p>

---

## Why we built this

Grinding Codeforces usually means bouncing between five tabs, accidentally glancing at spoilers, and debugging alone.

**F\*cp** gives you one quiet workspace for the problem itself. Enter an ID like `1750C` or `112B` and you get the formatted Codeforces-style statement beside a C++20 editor on GCC 14.1 with custom test cases. No signup wall, and no auto-submit—when your samples pass, copy your code and submit directly on Codeforces.

<p align="center">
  <img alt="F*cp Solo workspace with KaTeX problem statement, Monaco C++20 editor, and Codi dock" src="./docs/screenshots/solo-workspace.png" width="100%" />
</p>

---

## Two ways to solve

### Solo (`/solo`)
- Load any Codeforces problem by ID or URL (`open-r1/codeforces` dataset for 2010 to early 2025, plus paste/edit or **Sarvam Vision** screenshot/PDF scanning for anything newer).
- Resizable split view (`Problem` / `Split` / `Code`) with KaTeX math rendering and a Monaco C++20 editor (`Ctrl/Cmd+Enter` to run, one-click beautify, custom test cases).
- **0–20 min:** solve on your own.
- **20 min+:** 3 progressive hints (nudge, key idea, approach outline) grounded in the editorial and your current draft.
- **30 min+:** open text chat or live voice with **Codi** in English, Hinglish, or Hindi.
- **Give up / Unlock early:** reveal hints, solution walkthrough, and live voice whenever you just want to learn the trick.
- Session state persists locally in your browser (`localStorage`), so Solo keeps working smoothly with zero login.

### Spaces (`/spaces`)
- **Create or join:** name a room, pick a timer length (`5–180` min; quick presets for `15/30/45/60/90m`), and share the 6-character Space ID with up to **4 friends** (**5 people max**).
- **Host-only controls:** only the creator chooses the problem, locks the duration, and starts or resets the server-synced countdown.
- **During the round:** other players' code is stripped server-side so nobody can peek, while quick reactions (`😂`, `💀`, `😭`, `🤡`, `🤯`, `🥲`, `🫠`, `🔥`, `🫡`, `😤`) keep the room lively.
- **When time ends:** everyone's C++ code unlocks read-only, along with hints, room chat, and **Codi**. No give-up shortcut inside Spaces.

<p align="center">
  <img alt="F*cp Spaces hub to create or join a 5-person room" src="./docs/screenshots/spaces-hub.png" width="100%" />
</p>

---

## Meet Codi — Live Voice & Code Companion

When you are stuck (or reviewing after a round), **Codi** joins as a floating voice window you can drag anywhere and resize freely (`192 × 136` mini orb up to nearly full viewport) so your chat and editor stay readable.

- **Hands-free voice loop:** Silero VAD v5 detects pauses and interrupts in-browser, streams speech to Sarvam **Saaras v4** STT, streams tokens from **Sarvam-105B**, and pipes sentences straight into **Bulbul v4 Flash** (`24 kHz` MP3) for low-latency playback.
- **Reads your actual code:** receives up to **600 lines / 24,000 characters** of numbered C++ source, your latest compiler/test output, and any Vision-scanned notes—citing exact line numbers instead of giving vague advice.
- **Live Code Watch (`Watch`):** debounced background review flags bugs or edge cases right inside the dock and floating voice header while you type.
- **Stays open until you end it:** switch between `Hints`, `Discuss`, `Solution`, or room chat without killing the call—close manually with **End**.
- **Built for Gen Z without the cringe:** restrained, dry deadpan wit (primed via a one-shot style turn) in `EN`, `Hin+En`, or `HI`—never forced hype, never slang stacks, never burying the real fix.

---

## How Sarvam AI powers F\*cp

Instead of throwing a generic prompt at a problem ID, F\*cp grounds hints, live code review, and voice replies in real editorial context first:

```mermaid
flowchart LR
    A["Problem ID (e.g. 1750C)"] --> B["open-r1/codeforces dataset"]
    B -->|Found| D["Editorial context"]
    B -->|Newer problem| C["Sarvam Managed Agent (web_search)"]
    C --> D
    S["Screenshot / PDF / Notes"] --> V["Sarvam Vision (doc-ai/v1)"]
    V --> D
    D --> E["sarvam-105b-conversations"]
    U["Live C++ code + test output"] --> E
    E --> F["Hints · Watch · Discuss"]
    F --> G["Silero VAD v5 -> Saaras v4 STT -> Bulbul v4 Flash TTS"]
```

| Capability | Powered by | Route |
| --- | --- | --- |
| Hints, editorial brief, chat, live voice LLM | `sarvam-105b-conversations` (SSE streaming) | `/api/solo/*`, `/api/spaces/*`, `/api/ai/voice-turn` |
| Editorial lookup for newer problems | `@sarvam/managed-agents` (`web_search`) | `src/lib/sarvam-editorial-search.ts` |
| Live speech-to-text | Sarvam **Saaras v4** (`codemix`) | `/api/ai/stt` |
| Streaming text-to-speech | Sarvam **Bulbul v4 Flash** (`mp3`, 24 kHz) | `/api/ai/tts`, `/api/ai/voice-turn` |
| Problem screenshot / handwritten notes OCR | Sarvam **Vision** (`doc-ai/v1`) | `/api/ai/vision-parse` |
| Background C++ bug & edge-case watch | `sarvam-105b-conversations` on numbered source | `/api/ai/code-review` |
| C++20 compile & execution | Judge0 (optional) → Godbolt GCC 14.1 → Wandbox | `/api/solo/run`, `/api/spaces/[code]/run` |
| In-browser voice activity detection | `@ricky0123/vad-web` (Silero VAD v5 ONNX) | `src/components/Voice/LiveVoiceOverlay.tsx` |

---

## Run locally

### Requirements
- **Node.js 20+**
- A **Sarvam AI API key**

### Setup

```bash
git clone https://github.com/jipal5212-wq/SARVAM-EOY-HACK.git
cd SARVAM-EOY-HACK
npm install
cp .env.example .env
```

Set your key in `.env`:

```env
SARVAM_API_KEY=your_key_here
```

Optional environment variables in `.env.example`:
- `JUDGE0_API_URL` / `JUDGE0_API_KEY` — custom Judge0 runner (without them, runs fall back automatically to Godbolt GCC 14.1 and Wandbox).
- `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` — shared Redis store for multi-instance serverless **Spaces** (e.g. on Vercel). Locally, Solo and Spaces work out of the box with zero database setup.

Start the app:

```bash
npm run dev
```

Visit `http://localhost:3000`.

### Checks

```bash
npm run typecheck
npm run build
```

---

## Project structure

```text
.
├── docs/screenshots/              README preview screenshots (landing, solo, spaces)
├── public/                        F*cp logos (light/dark) and app icon
├── scripts/sarvam-sdk/            Standalone Python experiments for individual Sarvam APIs
├── src/
│   ├── app/
│   │   ├── page.tsx               Landing page (Solo & Spaces first, Codi below)
│   │   ├── solo/                  Solo practice workspace
│   │   ├── spaces/                Create/join hub + live 5-person room ([code])
│   │   └── api/
│   │       ├── ai/                voice-turn (SSE), stt, tts, vision-parse, code-review
│   │       ├── solo/              problem, editorial, code, run, hint, discuss, giveup
│   │       └── spaces/            room lifecycle, host clock, emojis, run, hint, discuss
│   ├── components/
│   │   ├── Editor/                Warm editorial Monaco themes (light & dark)
│   │   ├── Solo/                  Codeforces statement, KaTeX renderer, AI dock
│   │   ├── Spaces/                Spaces hub, room workspace, read-only code viewer
│   │   ├── Voice/                 FloatingVoiceWindow + Silero VAD LiveVoiceOverlay
│   │   ├── Nav.tsx                Responsive F*cp brand mark
│   │   └── ThemeContext.tsx       Light/dark editorial theme provider
│   └── lib/
│       ├── cf-dataset.ts          Hugging Face open-r1/codeforces loader & cache
│       ├── codeforces.ts          Codeforces problem metadata lookup
│       ├── cpp-runner.ts          Judge0 -> Godbolt GCC 14.1 -> Wandbox runner
│       ├── format-cpp.ts          Zero-dependency C++20 beautifier
│       ├── kv-store.ts            Zero-dep Upstash Redis / Vercel KV REST client
│       ├── rate-limit.ts          Per-guest and per-IP rate limiting
│       ├── sarvam.ts              Chat, hint, editorial, and Codi voice prompts
│       ├── sarvam-vision.ts       Sarvam Vision (doc-ai/v1) parse client
│       ├── sarvam-editorial-search.ts  Managed Agent web search fallback
│       ├── solo.ts / solo-context.ts   Solo state & stateless serverless context
│       ├── spaces.ts              Room rules, privacy stripping, TTL auto-expiry
│       └── voice-text.ts          Sentence chunking & speech sanitization
├── .env.example
├── next.config.ts
├── package.json
└── tsconfig.json
```

---

## Security, privacy & honest limits

- **Keys stay server-side:** `SARVAM_API_KEY` is never exposed to the browser. `.env*` (except `.env.example`), `.cp-era-data/`, virtual environments, and build artifacts are gitignored.
- **No scraping, no auto-submit:** statements come from the public `open-r1/codeforces` dataset (2010 to early 2025); newer problems can be scanned via **Sarvam Vision** or pasted cleanly, and submissions stay on your own Codeforces account.
- **Ephemeral rooms:** closed and idle Spaces auto-erase (`120s` heartbeat prune; `1h` after buzzer or `2h` idle).
- **Serverless Spaces note:** on Vercel, connecting a free **Upstash Redis** instance under Project → Storage enables cross-instance sync for multi-user Spaces. **Solo** mode and **Codi** live voice work on `https://f-cp.vercel.app` with zero external database.
- **C++20 only** right now, to keep compilation fast and focused.

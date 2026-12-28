<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./public/fcp-logo-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="./public/fcp-logo-light.png" />
    <img alt="F*cp — cp with friends" src="./public/fcp-logo-light.png" width="280" />
  </picture>
</p>

<p align="center">
  <strong>Solve Codeforces solo, with friends, or in a custom contest.</strong><br />
  Built for the Sarvam Year-End Hackathon · C++20 · Powered by Sarvam AI.
</p>

<p align="center">
  <a href="https://f-cp.vercel.app"><strong>Live Demo</strong></a> &nbsp;·&nbsp;
  <a href="https://f-cp.vercel.app/solo">Solo</a> &nbsp;·&nbsp;
  <a href="https://f-cp.vercel.app/spaces">Spaces</a> &nbsp;·&nbsp;
  <a href="https://f-cp.vercel.app/contests">Make Contest</a> &nbsp;·&nbsp;
  <a href="#how-sarvam-ai-powers-fcp">Architecture</a> &nbsp;·&nbsp;
  <a href="#run-locally">Run Locally</a>
</p>

<p align="center">
  <img alt="F*cp landing page showing Solo, Spaces, and Make Contest modes" src="./docs/screenshots/landing.png" width="100%" />
</p>

---

## Why we built this

Grinding Codeforces usually means bouncing between five tabs, accidentally glancing at spoilers, and debugging alone.

**F\*cp** gives you one quiet workspace for the problem itself—enter any Codeforces ID (or URL), even brand-new post-2025 rounds, and get the formatted statement beside a C++20 editor on GCC 14.1 with custom test cases. No signup wall, no auto-submit: when your samples pass, copy your code and submit directly on Codeforces.

---

## Three ways to solve

### 1. Solo (`/solo`)
- Enter any Codeforces problem ID or URL—statements load in **`~250–500 ms`** from Upstash Redis when cached, from `open-r1/codeforces` via parallel race, or automatically via **Sarvam `web_search`** for newer post-2025 rounds (plus **Paste/Edit** and **Sarvam Vision `Scan`**).
- Resizable split view (`Problem` / `Split` / `Code`) with KaTeX math rendering and a Monaco C++20 editor (`Ctrl/Cmd+Enter` to run, one-click beautify, custom test cases, `Submit ↗` link to Codeforces).
- **0–20 min:** solve on your own.
- **20 min+:** 3 progressive hints (nudge, key idea, approach outline) grounded in the editorial and your current draft.
- **30 min+:** open text chat or live voice with **Codi** in English, Hinglish, or Hindi.
- **Give up / Unlock early:** reveal hints, solution walkthrough, and live voice anytime you just want to learn the trick.
- Session state persists locally in your browser (`localStorage`), keeping Solo instant with zero login.

<p align="center">
  <img alt="F*cp Solo workspace with KaTeX statement, Monaco C++20 editor, and Codi dock" src="./docs/screenshots/solo-workspace.png" width="100%" />
</p>

### 2. Spaces (`/spaces`)
- **Required temporary name, zero login:** pick a name for the session (no account needed).
- **Create or join:** name a room, set the timer (`5–180` min; presets `15/30/45/60/90m`), and share the 6-character Space ID with up to **4 friends** (**5 people max**).
- **Host-only controls:** only the creator picks the problem, locks the duration, and starts or resets the server-synced countdown.
- **During the round:** other players' code is stripped server-side so nobody peeks, while quick reactions (`😂`, `💀`, `😭`, `🤡`, `🤯`, `🥲`, `🫠`, `🔥`, `🫡`, `😤`) keep the room lively.
- **When time runs out:** everyone's C++ code unlocks read-only, along with hints, room chat, and **Codi**. No give-up shortcut inside Spaces.
- Synced live across Vercel serverless instances via **Upstash Redis** (`fcp-redis`, `bom1` Mumbai).

<p align="center">
  <img alt="F*cp Spaces hub to create or join a 5-person room" src="./docs/screenshots/spaces-hub.png" width="100%" />
</p>

### 3. Make Contest (`/contests`)
- **Full contest mode — zero hints, zero give-up, zero AI:** bundle **1 to 6** Codeforces problems (`A`–`F`) by ID or full URL, set duration (`10–300` min; presets `60/90/120/150/180m`), and invite up to **9 friends** (**10 contestants max**).
- **Required temporary name, zero login:** everyone joins with a session display name via the 6-character Contest ID or full invite link.
- **Host controls:** add/remove problems and adjust duration in the lobby, **`Start contest`** to sync everyone's countdown clock, **`End contest`** early when ready, and **`Close & erase`** to wipe the contest completely.
- **During the contest:** switch smoothly across `A`–`F` tabs with `localStorage` draft backup + server autosave, run tests on GCC 14.1, click **`Copy & open CF`** to submit on Codeforces, and click **`Submit here`** to record your AC snapshot and solve time in temporary storage. Problem tags and every other contestant's code stay **strictly stripped server-side**.
- **After the contest ends:** tags and all **submitted** code snapshots unlock **read-only** from the ranked **Standings & Submissions** table. Closing the contest hard-erases it from Redis (`404` for everyone).

<p align="center">
  <img alt="F*cp Contests hub to create or join a custom 1-6 problem contest" src="./docs/screenshots/contests-hub.png" width="100%" />
</p>

<p align="center">
  <img alt="F*cp live contest room with synced clock, problem tabs, and Submit here" src="./docs/screenshots/contest-room.png" width="100%" />
</p>

---

## Meet Codi — Live Voice & Tool-Calling Code Companion

In **Solo** (and **Spaces** after unlock), **Codi** floats in a **draggable, freely resizable window** (`192 × 136` mini orb up to nearly full viewport) that stays open across tabs until you click **End**.

- **Hands-free voice loop:** Silero VAD v5 detects pauses and interrupts in-browser → Sarvam **Saaras v4** STT → streaming **Sarvam-105B** → sentence-pipelined **Bulbul v4 Flash** (`24 kHz` MP3).
- **Voice agent tools** ([`src/lib/voice-tools.ts`](./src/lib/voice-tools.ts)):
  - *"Analyze my code"* / *"Read my code"* → **`analyze_solution_cpp`**: inspects up to **600 lines / 24,000 chars** of live numbered `solution.cpp` + latest test run + Vision notes, posts a copyable ```` ```cpp ```` block + structured **Analysis / Findings / Complexity / Next step** in chat, and speaks a crisp summary out loud.
  - *"Send my solution.cpp in chat"* → **`show_solution_cpp`**: drops your current `solution.cpp` straight into chat with a one-click Copy button.
  - *"What failed?"* / *"Latest test run"* → **`get_latest_test_run`**: posts the latest compiler/test result block into chat and reads the headline aloud.
- **Live Code Watch (`Watch`):** debounced background review flags bugs or edge cases inside the dock and floating voice header while you type.
- **Sharp, restrained dry Gen Z wit:** primed via a one-shot turn in `EN`, `Hin+En`, or `HI`—zero cringe slang or AI-slop hype, never burying the real bug.

---

## Fast statement fetching + Sarvam AI architecture

Problem lookups run through a **3-tier pipeline** shared across Solo, Spaces, and Contests:

```mermaid
flowchart LR
    ID["Problem ID / URL"] --> R["Tier 1: Mem + Upstash Redis (~250-500 ms)"]
    R -->|Miss| HF["Tier 2: open-r1/codeforces parallel race (/filter + title /search)"]
    HF -->|Post-2025 miss| SW["Tier 3: Sarvam Managed Agent (web_search)"]
    SW -->|Cached 30d| R
    HF -->|Cached 30d| R
    ID --> M["CF Metadata (cached 7d in Redis)"]
    S["Screenshot / PDF / Notes"] --> V["Sarvam Vision (doc-ai/v1)"]
    V --> LLM["sarvam-105b-conversations"]
    R --> LLM
    U["Live C++ code + test output"] --> LLM
    LLM --> Voice["Silero VAD v5 -> Saaras v4 STT -> Bulbul v4 Flash TTS"]
    LLM --> Tools["Voice Agent Tools (analyze / show / run)"]
```

| Capability | Powered by | Route / Module |
| --- | --- | --- |
| Hints, editorial brief, chat, live voice LLM | `sarvam-105b-conversations` (SSE streaming) | `/api/solo/*`, `/api/spaces/*`, `/api/ai/voice-turn` |
| Post-2025 problem statement fallback | `@sarvam/managed-agents` (`web_search`) | `src/lib/sarvam-statement-search.ts` |
| Editorial lookup for newer problems | `@sarvam/managed-agents` (`web_search`) | `src/lib/sarvam-editorial-search.ts` |
| Live speech-to-text | Sarvam **Saaras v4** (`codemix`) | `/api/ai/stt` |
| Streaming text-to-speech | Sarvam **Bulbul v4 Flash** (`mp3`, 24 kHz) | `/api/ai/tts`, `/api/ai/voice-turn` |
| Problem screenshot / handwritten notes OCR | Sarvam **Vision** (`doc-ai/v1`) | `/api/ai/vision-parse` |
| Background C++ bug & edge-case watch | `sarvam-105b-conversations` on numbered source | `/api/ai/code-review` |
| Voice agent tools | `analyze_solution_cpp`, `show_solution_cpp`, `get_latest_test_run` | `src/lib/voice-tools.ts` |
| Shared multiplayer state & statement cache | Upstash Redis (`fcp-redis`, `bom1` Mumbai) + local fallback | `src/lib/kv-store.ts` |
| C++20 compile & execution | Judge0 (optional) → Godbolt GCC 14.1 → Wandbox | `/api/solo/run`, `/api/spaces/[code]/run`, `/api/contests/[code]/run` |
| In-browser voice activity detection | `@ricky0123/vad-web` (Silero VAD v5 ONNX) | `src/components/Voice/LiveVoiceOverlay.tsx` |

Verified live on `https://f-cp.vercel.app` across both classic (`1750C`, `1900A`, `1931A`, `1899C`, `112B`, `1850E`) and post-2025 rounds including **Codeforces Round 1144 (Div. 2)** (`2300A`), `2271A`, `2120A`, `2106A`, and `2094A`.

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
- `JUDGE0_API_URL` / `JUDGE0_API_KEY` — custom Judge0 runner (otherwise falls back automatically to Godbolt GCC 14.1 → Wandbox).
- `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_URL` / `KV_REST_API_TOKEN`) — shared Redis store for multi-instance serverless **Spaces**, **Contests**, and cross-Lambda statement caching. Locally, everything works out of the box with zero database setup.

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
├── docs/screenshots/              Live README screenshots (landing, solo, spaces, contests)
├── public/                        F*cp logos (light/dark) and app icon
├── scripts/sarvam-sdk/            Standalone Python experiments for individual Sarvam APIs
├── src/
│   ├── app/
│   │   ├── page.tsx               Landing page (Solo, Spaces, Make Contest, Codi below)
│   │   ├── solo/                  Solo practice workspace
│   │   ├── spaces/                Create/join hub + live 5-person room ([code])
│   │   ├── contests/              Create/join hub + custom 1-6 Q contest room ([code])
│   │   └── api/
│   │       ├── ai/                voice-turn (SSE + tools), stt, tts, vision-parse, code-review
│   │       ├── solo/              problem, editorial, code, run, hint, discuss, giveup
│   │       ├── spaces/            room lifecycle, host clock, emojis, run, hint, discuss
│   │       └── contests/          1-6 Q setup, host start/end/close, draft, run, submit, leave
│   ├── components/
│   │   ├── Editor/                Warm editorial Monaco themes (light & dark)
│   │   ├── Solo/                  Codeforces statement, KaTeX renderer, AI dock
│   │   ├── Spaces/                Spaces hub, room workspace, read-only code viewer
│   │   ├── Contests/              Contests hub, contest room, standings & read-only code modal
│   │   ├── Voice/                 FloatingVoiceWindow + Silero VAD LiveVoiceOverlay
│   │   ├── Nav.tsx                Responsive F*cp brand mark
│   │   └── ThemeContext.tsx       Light/dark editorial theme provider
│   └── lib/
│       ├── cf-dataset.ts          3-tier statement cache + parallel HF race
│       ├── codeforces.ts          Codeforces API metadata lookup + Redis cache
│       ├── contests.ts            Contest rules, privacy stripping, submissions, hard erase
│       ├── cpp-runner.ts          Judge0 -> Godbolt GCC 14.1 -> Wandbox runner
│       ├── format-cpp.ts          Zero-dependency C++20 beautifier
│       ├── kv-store.ts            Zero-dep Upstash Redis / Vercel KV REST client
│       ├── rate-limit.ts          Per-guest and per-IP rate limiting
│       ├── sarvam.ts              Chat, hint, editorial, and Codi voice prompts
│       ├── sarvam-vision.ts       Sarvam Vision (doc-ai/v1) parse client
│       ├── sarvam-statement-search.ts  Managed Agent web search fallback for post-2025 statements
│       ├── sarvam-editorial-search.ts  Managed Agent web search fallback for editorials
│       ├── solo.ts / solo-context.ts   Solo state & stateless serverless context
│       ├── spaces.ts              Space rules, privacy stripping, TTL auto-expiry
│       ├── voice-text.ts          Sentence chunking & speech sanitization
│       └── voice-tools.ts         Codi tool registry (analyze/show solution.cpp, test run)
├── .env.example
├── next.config.ts
├── package.json
└── tsconfig.json
```

---

## Security, privacy & honest limits

- **Keys stay server-side:** `SARVAM_API_KEY` and Redis credentials are never sent to the browser. `.env*` (except `.env.example`), `.cp-era-data/`, virtual environments, and build artifacts are gitignored.
- **No scraping bypass, no auto-submit:** statements come from the public `open-r1/codeforces` dataset (2010 to early 2025) and Sarvam Managed Agent `web_search` fallback for newer rounds; **Paste/Edit** and **Sarvam Vision `Scan`** stay available anytime, and final submissions happen on your own Codeforces account.
- **Strict room privacy & ephemeral storage:** during both **Spaces** and **Contests**, other members' code is stripped server-side (`null`) and tags stay hidden until unlock/end. Closed **Contests** hard-erase immediately (`404`); idle **Spaces** and **Contests** auto-expire via Redis TTL.
- **C++20 only** right now, to keep compilation fast and focused.

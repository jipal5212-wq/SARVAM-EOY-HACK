<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./public/fcp-logo-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="./public/fcp-logo-light.png" />
    <img alt="F*cp — cp with friends" src="./public/fcp-logo-light.png" width="280" />
  </picture>
</p>

<p align="center">
  <strong>cp with friends</strong> — a fast C++ practice room for Codeforces problems, alone or with up to 5 friends.<br />
  Built for the Sarvam Year-End Hackathon.
</p>

<p align="center">
  <code>Wrong answer on pretest 2</code> &nbsp;·&nbsp; <code>Stuck for 20 min</code> &nbsp;·&nbsp; <code>Ask Sarvam Dost</code> &nbsp;·&nbsp; <code>Copy &amp; submit on CF</code>
</p>

---

## What this is

We wanted a quieter place to grind Codeforces without bouncing between five tabs, reading spoilers too early, or solving completely alone.

You type a problem ID like `1750C` or `1900A`. **F\*cp** pulls the problem statement, renders the math the way Codeforces does, drops you into a C++20 editor with custom test cases, and starts a clock. You don't submit through us—when your samples pass, copy your code and submit directly on Codeforces.

No signup wall to jump in. Pick a name and start.

---

## Two ways to solve

### Solo (`/solo`)
- Enter any Codeforces problem ID (or URL) to load the statement and sample tests automatically.
- Resizable 50/50 split (`Wide Q` / `50/50` / `Wide Code`) with a Codeforces-style KaTeX problem view and a Monaco C++20 editor (`Ctrl+Enter` to run, `Shift+Alt+F` to beautify).
- **0–20 min:** solve on your own.
- **20 min+:** 3 progressive hints (nudge, key idea, approach outline).
- **30 min+:** talk through your approach by text or voice with Sarvam Dost in Hinglish, Hindi, or English.
- **Give up:** unlocks hints, full discussion, and the breakdown immediately whenever you just want to learn the trick.

### Spaces (`/spaces`)
- **Create space:** name a room, pick a timer length (`5–180` min, presets for `15/30/45/60/90m`), and get a 6-character Space ID.
- **Join space:** friends enter the ID to jump in—capped at **5 people per room**.
- **Host-only controls:** only the creator picks the problem, sets the duration, and starts or resets the clock. Everyone sees the exact same server-synced countdown.
- **During the timer:** other members' code is stripped server-side so nobody peeks. You can still spam approved funny emojis (`😂`, `💀`, `😭`, `🤡`, `🤯`, `🥲`, `🫠`, `🔥`, `🫡`, `😤`) that pop up across the room.
- **When time runs out:** everyone can view each other's C++ code (read-only), and hints, room chat, and Sarvam Dost unlock. No give-up shortcut in Spaces.

---

## How Sarvam AI fits in

Instead of throwing a generic chatbot at a problem ID, F\*cp grounds hints and voice review in real editorial context first:

```mermaid
flowchart LR
    A["Problem ID (e.g. 1750C)"] --> B["open-r1/codeforces (2010 to early 2025)"]
    B -->|Found| D["Editorial context"]
    B -->|Newer round| C["Sarvam Managed Agent (web_search)"]
    C --> D
    D --> E["sarvam-105b-conversations"]
    E --> F["20m: hints · 30m: discuss"]
    F --> G["Saaras STT + Bulbul TTS"]
```

| Feature | What we use |
| --- | --- |
| Hints, editorial brief, discussion | `sarvam-105b-conversations` |
| Finding editorials for newer problems | `@sarvam/managed-agents` with `web_search` |
| Voice input (push-to-talk) | Sarvam Saaras STT (`/api/ai/stt`) |
| Spoken replies | Sarvam Bulbul TTS (`/api/ai/tts`) |
| C++20 compile & run | Judge0 (if configured) → Godbolt GCC 14.1 → Wandbox fallback |
| Statement rendering | KaTeX + Georgia serif formatting (`p_i`, `a_2`, `2^k`, etc.) |

---

## Running it locally

### Requirements
- Node.js 20+
- A Sarvam AI API key

### Setup

```bash
git clone https://github.com/jipal5212-wq/SARVAM-EOY-HACK.git
cd SARVAM-EOY-HACK
npm install
cp .env.example .env
```

Open `.env` and add your key:

```env
SARVAM_API_KEY=your_key_here
```

Everything else in `.env.example` is optional:
- Solo and Spaces run directly with zero login on a local JSON store (`.cp-era-data/`, gitignored; `/tmp/fcp-data` on Vercel).
- Without `JUDGE0_API_URL` / `JUDGE0_API_KEY`, C++20 runs fall back to Godbolt GCC 14.1 and Wandbox automatically.

Start the dev server:

```bash
npm run dev
```

Open `http://localhost:3000` and pick **Solo** or **Solve with Friends**.

### Build & typecheck

```bash
npm run typecheck
npm run build
```

---

## Repo layout

```text
src/
  app/
    page.tsx                 Landing page (Solo & Spaces)
    solo/                    Solo workspace
    spaces/                  Create/join hub + live 5-person room ([code])
    api/solo/                Solo problem, timer, run, hints, discuss, give up
    api/spaces/              Room lifecycle, host controls, emoji, run, AI
    api/ai/                  Server routes for Sarvam STT & TTS
  components/
    Nav.tsx                  F*cp logo & icon
    Solo/                    Codeforces statement, KaTeX renderer, AI panel
    Spaces/                  Hub, room workspace, read-only code viewer
    Voice/                   Inline full-duplex Live Voice orb
    ThemeContext.tsx         Warm light/dark editorial theme
  lib/
    cf-dataset.ts            Hugging Face open-r1/codeforces loader + cache
    codeforces.ts            Codeforces problem metadata lookup
    cpp-runner.ts            C++20 execution (Judge0 -> Godbolt -> Wandbox)
    data-dir.ts              Local .cp-era-data / Vercel /tmp directory helper
    format-cpp.ts            Zero-dependency C++ code beautifier
    guest.ts                 HttpOnly guest cookie session
    sarvam.ts                Sarvam chat, hint, and editorial prompts
    sarvam-editorial-search.ts  Managed Agent web search fallback
    solo.ts / spaces.ts      Persistence, timer/privacy rules, auto-expiry
public/                      F*cp logos and icon
main.py, test_*.py           Standalone Sarvam Python SDK experiments
```

---

## Python SDK scripts

Before building the web app, we tested individual Sarvam APIs with standalone Python scripts at the root (`main.py`, `test_tts.py`, `test_stt.py`, `test_translate.py`, `test_transliterate.py`, `test_language_id.py`, `test_models_v2.py`, `test_responses.py`, `test_decisions.py`, `test_dictate.py`, `test_doc_ai.py`, `test_voice_cloning.py`, `test_pronunciation_dict.py`).

To run any of them:

```bash
pip install sarvamai python-dotenv
python main.py
```

---

## Notes & honest limits

- **No scraping, no auto-submit:** Codeforces pages are behind Cloudflare, and submitting should happen on your own account. Statements come from the public `open-r1/codeforces` dataset (2010 to early 2025); if a brand-new problem isn't there, you can paste the statement and let Sarvam search for the editorial.
- **No secrets in the client:** `SARVAM_API_KEY` stays strictly server-side. Local state (`.cp-era-data/`), `.env`, virtual environments, and build outputs are gitignored.
- **Zero-login Rooms:** Closed and idle Spaces auto-erase (members silent for `120s` are pruned, rooms expire `1h` after timer end or `2h` idle).
- **Code editor focus:** C++20 only right now, to keep compilation and templates fast.

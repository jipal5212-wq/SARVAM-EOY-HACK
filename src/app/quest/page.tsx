"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bot,
  Code2,
  Eye,
  FileText,
  Flame,
  LayoutDashboard,
  Loader2,
  MessageSquare,
  Moon,
  PenTool,
  Play,
  Sparkles,
  Sun,
} from "lucide-react";
import { FcpLogo } from "@/components/Nav";
import type {
  ChatLang,
  CodeDraftRecord,
  HintRecord,
  Language,
  MemeCard,
  MessageRecord,
  QuestView,
  SketchRecord,
  UserRecord,
  Verdict,
} from "@/lib/types";
import { HINTS_UNLOCK_MINUTES, VOICE_UNLOCK_MINUTES } from "@/lib/timer";
import { useTheme } from "@/components/ThemeContext";
import SolveTimer from "@/components/Workspace/SolveTimer";
import ProblemPanel from "@/components/Workspace/ProblemPanel";
import CodeEditorPanel from "@/components/Workspace/CodeEditorPanel";
import RoughPad from "@/components/Workspace/RoughPad";
import AiDostPanel from "@/components/Workspace/AiDostPanel";
import VerdictModal from "@/components/Workspace/VerdictModal";
import {
  STARTER_TEMPLATES,
  formatClock,
  pickMemeFromPayload,
  type MemesPayload,
} from "@/components/Workspace/workspaceUtils";

type MobileTab = "problem" | "code" | "pad" | "dost";
type RightTab = "pad" | "dost";

export default function QuestWorkspacePage() {
  const router = useRouter();
  const { isLight, toggleTheme } = useTheme();

  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [user, setUser] = useState<UserRecord | null>(null);
  const [seriousMode, setSeriousMode] = useState(false);
  const [chatLang, setChatLang] = useState<ChatLang>("hinglish");

  const [quest, setQuest] = useState<QuestView | null>(null);
  const [sketch, setSketch] = useState<SketchRecord | null>(null);
  const [hints, setHints] = useState<HintRecord[]>([]);
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [memes, setMemes] = useState<MemesPayload>(null);

  const [statement, setStatement] = useState("");
  const [sampleInput, setSampleInput] = useState("");
  const [sampleOutput, setSampleOutput] = useState("");

  const [language, setLanguage] = useState<Language>("cpp");
  const [codes, setCodes] = useState<Record<Language, string>>({
    cpp: STARTER_TEMPLATES.cpp,
    python: STARTER_TEMPLATES.python,
    java: STARTER_TEMPLATES.java,
  });

  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const serverClockOffsetRef = useRef(0);
  const refreshedAt20Ref = useRef(false);
  const refreshedAt30Ref = useRef(false);

  const [rightTab, setRightTab] = useState<RightTab>("dost");
  const [mobileTab, setMobileTab] = useState<MobileTab>("problem");

  const [checkingVerdict, setCheckingVerdict] = useState(false);
  const [abandoning, setAbandoning] = useState(false);
  const [modalState, setModalState] = useState<{
    verdict: Verdict | "ABANDONED";
    meme: MemeCard | null;
  } | null>(null);

  const applyQuestPayload = useCallback(
    (payload: {
      quest: QuestView | null;
      drafts?: CodeDraftRecord[];
      sketch?: SketchRecord | null;
      hints?: HintRecord[];
      messages?: MessageRecord[];
      memes?: MemesPayload;
    }) => {
      setMemes(payload.memes ?? null);
      if (!payload.quest) {
        setQuest(null);
        return;
      }

      const q = payload.quest;
      setQuest(q);
      setStatement(q.pasted_statement ?? "");
      setSampleInput(q.sample_input ?? "");
      setSampleOutput(q.sample_output ?? "");
      setElapsedSeconds(q.elapsed_seconds);

      const startMs = Date.parse(q.started_at);
      if (Number.isFinite(startMs)) {
        const estimatedServerNow = startMs + q.elapsed_seconds * 1000;
        serverClockOffsetRef.current = estimatedServerNow - Date.now();
      }

      if (q.elapsed_seconds >= HINTS_UNLOCK_MINUTES * 60) {
        refreshedAt20Ref.current = true;
      }
      if (q.elapsed_seconds >= VOICE_UNLOCK_MINUTES * 60) {
        refreshedAt30Ref.current = true;
      }

      if (payload.drafts && payload.drafts.length > 0) {
        const nextCodes: Record<Language, string> = {
          cpp: STARTER_TEMPLATES.cpp,
          python: STARTER_TEMPLATES.python,
          java: STARTER_TEMPLATES.java,
        };
        let newestLang: Language | null = null;
        let newestTime = 0;
        payload.drafts.forEach((d) => {
          if (d.language === "cpp" || d.language === "python" || d.language === "java") {
            if (d.code && d.code.trim().length > 0) {
              nextCodes[d.language] = d.code;
            }
            const t = Date.parse(d.updated_at);
            if (t >= newestTime) {
              newestTime = t;
              newestLang = d.language;
            }
          }
        });
        setCodes(nextCodes);
        if (newestLang) setLanguage(newestLang);
      }

      setSketch(payload.sketch ?? null);
      setHints(payload.hints ?? []);
      setMessages(payload.messages ?? []);
    },
    []
  );

  const loadWorkspace = useCallback(async () => {
    setLoadError(null);
    try {
      const meRes = await fetch("/api/auth/me", { cache: "no-store" });
      if (!meRes.ok) {
        router.replace("/onboarding");
        return;
      }
      const meData = await meRes.json();
      const currentUser = meData.user as UserRecord | null;
      if (!currentUser || !currentUser.cf_verified) {
        router.replace("/onboarding");
        return;
      }
      setUser(currentUser);
      setSeriousMode(Boolean(currentUser.serious_mode));
      setChatLang(currentUser.chat_lang ?? "hinglish");

      const questRes = await fetch("/api/quest/today", { cache: "no-store" });
      if (!questRes.ok) {
        setLoadError("Failed to load today's quest.");
        return;
      }
      const questData = await questRes.json();
      applyQuestPayload(questData);
    } catch {
      setLoadError("Network error while loading workspace.");
    } finally {
      setLoading(false);
    }
  }, [applyQuestPayload, router]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const refreshQuestState = useCallback(async () => {
    try {
      const res = await fetch("/api/quest/today", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data.quest) {
        setQuest(data.quest as QuestView);
        setElapsedSeconds(data.quest.elapsed_seconds);
        if (data.memes) setMemes(data.memes);
        if (Array.isArray(data.hints)) setHints(data.hints);
        if (Array.isArray(data.messages)) setMessages(data.messages);
      }
    } catch {
      return;
    }
  }, []);

  useEffect(() => {
    if (!quest || quest.status !== "active") return;
    const startMs = Date.parse(quest.started_at);
    if (!Number.isFinite(startMs)) return;

    const interval = setInterval(() => {
      const serverNow = Date.now() + serverClockOffsetRef.current;
      const secs = Math.max(0, Math.floor((serverNow - startMs) / 1000));
      setElapsedSeconds(secs);

      if (secs >= HINTS_UNLOCK_MINUTES * 60 && !refreshedAt20Ref.current) {
        refreshedAt20Ref.current = true;
        void refreshQuestState();
      }
      if (secs >= VOICE_UNLOCK_MINUTES * 60 && !refreshedAt30Ref.current) {
        refreshedAt30Ref.current = true;
        void refreshQuestState();
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [quest, refreshQuestState]);

  async function handleStartQuest() {
    setStarting(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/quest/start", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLoadError(data.error ?? "Could not start today's quest.");
        return;
      }
      await loadWorkspace();
    } catch {
      setLoadError("Network error while starting quest.");
    } finally {
      setStarting(false);
    }
  }

  async function handleToggleSeriousMode() {
    const next = !seriousMode;
    setSeriousMode(next);
    try {
      await fetch("/api/user/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seriousMode: next }),
      });
    } catch {
      setSeriousMode(!next);
    }
  }

  async function handleCheckVerdict() {
    if (!quest) return;
    setCheckingVerdict(true);
    try {
      const res = await fetch(`/api/quest/${quest.id}/check-verdict`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLoadError(data.error ?? "Could not check Codeforces verdict right now.");
        return;
      }
      if (data.quest) {
        setQuest(data.quest as QuestView);
        setElapsedSeconds((data.quest as QuestView).elapsed_seconds);
      }
      setModalState({
        verdict: (data.verdict as Verdict) ?? "NONE",
        meme: (data.meme as MemeCard) ?? null,
      });
    } catch {
      setLoadError("Network error checking Codeforces verdict.");
    } finally {
      setCheckingVerdict(false);
    }
  }

  async function handleAbandon() {
    if (!quest) return;
    setAbandoning(true);
    try {
      const res = await fetch(`/api/quest/${quest.id}/abandon`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLoadError(data.error ?? "Could not abandon quest.");
        return;
      }
      if (data.quest) {
        setQuest(data.quest as QuestView);
        setElapsedSeconds((data.quest as QuestView).elapsed_seconds);
      }
      setModalState({
        verdict: "ABANDONED",
        meme: (data.meme as MemeCard) ?? null,
      });
    } catch {
      setLoadError("Network error abandoning quest.");
    } finally {
      setAbandoning(false);
    }
  }

  function getActiveMeme(): MemeCard | null {
    if (!quest) return null;
    if (quest.status === "solved") {
      return (
        pickMemeFromPayload(memes, quest.bonus_badge ? "early_bonus" : "accepted") ??
        pickMemeFromPayload(memes, "accepted")
      );
    }
    if (quest.status === "abandoned") {
      return pickMemeFromPayload(memes, "abandoned");
    }
    if (elapsedSeconds >= VOICE_UNLOCK_MINUTES * 60) {
      return pickMemeFromPayload(memes, "voice_unlocked");
    }
    if (elapsedSeconds >= HINTS_UNLOCK_MINUTES * 60) {
      return pickMemeFromPayload(memes, "hint_unlocked");
    }
    return pickMemeFromPayload(memes, "timer_start");
  }

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[var(--bg)] text-[var(--text-muted)]">
        <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" />
        <p className="font-mono text-xs uppercase tracking-widest text-[var(--text-soft)]">
          Loading workspace...
        </p>
      </div>
    );
  }

  if (!quest) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-4">
        <div className="ed-card w-full max-w-md rounded-3xl p-7 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--accent-soft)] text-[var(--accent)]">
            <Flame className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight text-[var(--text)]">
            No quest started today
          </h1>
          <p className="mt-2 text-sm text-[var(--text-muted)]">
            Ready to solve a fresh Codeforces problem around{" "}
            <span className="font-mono font-medium text-[var(--accent)]">
              {Math.max(800, Math.round((user?.cf_rating ?? 600) / 100) * 100 + 200)}
            </span>{" "}
            rating?
          </p>
          {loadError && (
            <p className="mt-3 rounded-xl border border-[var(--danger)] bg-[var(--danger-soft)] p-2 text-xs text-[var(--danger)]">
              {loadError}
            </p>
          )}
          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
            <button
              type="button"
              onClick={handleStartQuest}
              disabled={starting}
              className="ed-btn-primary inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-medium transition disabled:opacity-60"
            >
              {starting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4 fill-current" />
              )}
              Start today&apos;s quest
            </button>
            <Link
              href="/dashboard"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3 text-sm font-medium text-[var(--text)] transition hover:border-[var(--border-strong)]"
            >
              <LayoutDashboard className="h-4 w-4" />
              Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const activeMeme = getActiveMeme();

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)] text-[var(--text)]">
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--bg)]/95 px-3 py-2.5 backdrop-blur lg:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/dashboard"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text)] transition hover:border-[var(--border-strong)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Back to Dashboard</span>
          </Link>

          <div className="flex min-w-0 items-center gap-2">
            <span className="hidden items-center gap-1.5 sm:inline-flex">
              <FcpLogo className="h-6 w-auto" />
            </span>
            <span className="hidden text-[var(--text-soft)] sm:inline">/</span>
            <span className="truncate font-mono text-xs font-medium text-[var(--text-muted)]">
              {quest.contest_id}
              {quest.problem_index} · {quest.problem_name}
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-xs font-semibold text-[var(--accent)] lg:hidden">
            {formatClock(elapsedSeconds)}
          </span>

          {(quest.status === "solved" || quest.status === "abandoned") && (
            <Link
              href={`/discuss/${quest.contest_id}/${quest.problem_index}`}
              className="hidden items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--accent-soft)] px-2.5 py-1.5 text-xs font-medium text-[var(--accent)] transition hover:opacity-90 sm:inline-flex"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Discuss Room
            </Link>
          )}

          <button
            type="button"
            onClick={handleToggleSeriousMode}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
              seriousMode
                ? "border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent)]"
                : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]"
            }`}
          >
            {seriousMode ? <Eye className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{seriousMode ? "Serious Mode" : "Memes On"}</span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] transition hover:border-[var(--border-strong)]"
          >
            {isLight ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {loadError && (
        <div className="mx-3 mt-2 rounded-xl border border-[var(--danger)] bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)] lg:mx-5">
          {loadError}
        </div>
      )}

      <nav className="sticky top-[53px] z-20 grid grid-cols-4 gap-1 border-b border-[var(--border)] bg-[var(--bg)]/95 p-1.5 backdrop-blur lg:hidden">
        {(
          [
            { id: "problem", label: "Problem", icon: FileText },
            { id: "code", label: "Code", icon: Code2 },
            { id: "pad", label: "Pad", icon: PenTool },
            { id: "dost", label: "Dost", icon: Bot },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setMobileTab(id)}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium transition ${
              mobileTab === id
                ? "border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--accent)]"
                : "text-[var(--text-muted)]"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </nav>

      <main className="mx-auto grid w-full max-w-[1920px] flex-1 grid-cols-1 gap-3 p-3 lg:h-[calc(100vh-58px)] lg:grid-cols-[minmax(300px,28%)_minmax(420px,42%)_minmax(320px,30%)] lg:overflow-hidden lg:p-4">
        <section
          className={`flex-col gap-3 lg:flex lg:min-h-0 lg:overflow-y-auto lg:pr-1 ${
            mobileTab === "problem" ? "flex" : "hidden"
          }`}
        >
          <SolveTimer
            quest={quest}
            elapsedSeconds={elapsedSeconds}
            checkingVerdict={checkingVerdict}
            abandoning={abandoning}
            onCheckVerdict={handleCheckVerdict}
            onAbandon={handleAbandon}
          />
          <ProblemPanel
            quest={quest}
            elapsedSeconds={elapsedSeconds}
            seriousMode={seriousMode}
            activeMeme={activeMeme}
            statement={statement}
            sampleInput={sampleInput}
            sampleOutput={sampleOutput}
            onStatementChange={setStatement}
            onSampleInputChange={setSampleInput}
            onSampleOutputChange={setSampleOutput}
          />
        </section>

        <section
          className={`flex-col lg:flex lg:min-h-0 ${mobileTab === "code" ? "flex" : "hidden"}`}
        >
          <CodeEditorPanel
            questId={quest.id}
            language={language}
            code={codes[language]}
            sampleInput={sampleInput}
            isLight={isLight}
            onLanguageChange={setLanguage}
            onCodeChange={(nextCode) =>
              setCodes((prev) => ({
                ...prev,
                [language]: nextCode,
              }))
            }
          />
        </section>

        <section
          className={`flex-col lg:flex lg:min-h-0 ${
            mobileTab === "pad" || mobileTab === "dost" ? "flex" : "hidden"
          }`}
        >
          <div className="mb-2 hidden grid-cols-2 gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-1 lg:grid">
            <button
              type="button"
              onClick={() => setRightTab("pad")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition ${
                rightTab === "pad"
                  ? "border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              <PenTool className="h-3.5 w-3.5" />
              Rough Pad
            </button>
            <button
              type="button"
              onClick={() => setRightTab("dost")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition ${
                rightTab === "dost"
                  ? "border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              <Bot className="h-3.5 w-3.5" />
              AI Dost
            </button>
          </div>

          <div
            className={`min-h-0 flex-1 ${
              mobileTab === "pad" ? "block" : "hidden"
            } ${rightTab === "pad" ? "lg:block" : "lg:hidden"}`}
          >
            <RoughPad
              questId={quest.id}
              initialScene={sketch?.scene_json ?? null}
              isLight={isLight}
            />
          </div>

          <div
            className={`min-h-0 flex-1 ${
              mobileTab === "dost" ? "block" : "hidden"
            } ${rightTab === "dost" ? "lg:block" : "lg:hidden"}`}
          >
            <AiDostPanel
              quest={quest}
              elapsedSeconds={elapsedSeconds}
              chatLang={chatLang}
              currentCode={codes[language]}
              hints={hints}
              messages={messages}
              onChatLangChange={setChatLang}
              onHintUnlocked={(hint) => {
                setHints((prev) => {
                  const filtered = prev.filter((h) => h.level !== hint.level);
                  return [...filtered, hint].sort((a, b) => a.level - b.level);
                });
              }}
              onMessagesAdded={(userMsg, assistantMsg) => {
                setMessages((prev) => [...prev, userMsg, assistantMsg]);
              }}
            />
          </div>
        </section>
      </main>

      {modalState && (
        <VerdictModal
          verdict={modalState.verdict}
          quest={quest}
          meme={modalState.meme}
          seriousMode={seriousMode}
          onClose={() => setModalState(null)}
        />
      )}
    </div>
  );
}

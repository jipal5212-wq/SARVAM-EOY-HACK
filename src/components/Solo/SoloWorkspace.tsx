"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  AlignLeft,
  Check,
  Columns2,
  Copy,
  ExternalLink,
  Flag,
  FlaskConical,
  GripHorizontal,
  GripVertical,
  Lightbulb,
  Loader2,
  MessageSquare,
  Moon,
  Play,
  Plus,
  RotateCcw,
  Sun,
  Trash2,
} from "lucide-react";
import { formatCppCode } from "@/lib/format-cpp";
import { FcpLogo } from "@/components/Nav";
import { useTheme } from "@/components/ThemeContext";
import { CodeforcesStatement, type ParsedCfExample } from "./CodeforcesStatement";
import { SoloAiPanel } from "./SoloAiPanel";
import {
  CPP_TEMPLATE,
  formatClock,
  type SoloRunResponse,
  type SoloTestCase,
  type SoloView,
} from "./soloTypes";

const MonacoEditor = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center font-mono text-xs text-[var(--text-muted)]">
      Loading C++ editor…
    </div>
  ),
});

type MobileTab = "problem" | "code" | "dock";
type DockTab = "tests" | "ai";

const QUICK_PROBLEMS = [
  { id: "1750C", label: "1750C · Complementary XOR" },
  { id: "112B", label: "112B · Petya and Square" },
  { id: "4A", label: "4A · Watermelon" },
];

const LAYOUT_KEY = "fcp-solo-layout-v1";

export function SoloWorkspace() {
  const { isLight, toggleTheme } = useTheme();
  const [solo, setSolo] = useState<SoloView | null>(null);
  const [loading, setLoading] = useState(true);
  const [problemInput, setProblemInput] = useState("");
  const [loadingProblem, setLoadingProblem] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cppCode, setCppCode] = useState(CPP_TEMPLATE);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [copiedCode, setCopiedCode] = useState(false);
  const [statementDraft, setStatementDraft] = useState("");
  const [editingStatement, setEditingStatement] = useState(false);
  const [savingStatement, setSavingStatement] = useState(false);
  const [statementNotice, setStatementNotice] = useState<string | null>(null);
  const [testCases, setTestCases] = useState<SoloTestCase[]>([]);
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState<SoloRunResponse | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<MobileTab>("problem");
  const [dockTab, setDockTab] = useState<DockTab>("tests");
  const [splitPct, setSplitPct] = useState(50);
  const [editorPct, setEditorPct] = useState(60);
  const [fontSize, setFontSize] = useState(15);
  const [dragging, setDragging] = useState<"vertical" | "horizontal" | null>(null);
  const [confirmGiveUp, setConfirmGiveUp] = useState(false);
  const [nowTick, setNowTick] = useState(Date.now());
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rightPaneRef = useRef<HTMLDivElement | null>(null);
  const runTestsRef = useRef<() => void>(() => undefined);
  const formatCodeRef = useRef<() => void>(() => undefined);
  const codeInitRef = useRef(false);
  const codeDirtyRef = useRef(false);
  const latestCodeRef = useRef(CPP_TEMPLATE);
  const stmtDirtyRef = useRef(false);
  const testsDirtyRef = useRef(false);
  const lastKeyRef = useRef<string | null>(null);
  const codeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const testsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(LAYOUT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { splitPct?: number; editorPct?: number; fontSize?: number };
        if (typeof parsed.splitPct === "number") {
          setSplitPct(Math.min(75, Math.max(25, parsed.splitPct)));
        }
        if (typeof parsed.editorPct === "number") {
          setEditorPct(Math.min(82, Math.max(28, parsed.editorPct)));
        }
        if (typeof parsed.fontSize === "number") {
          setFontSize(Math.min(20, Math.max(12, parsed.fontSize)));
        }
      }
    } catch {
      return;
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(LAYOUT_KEY, JSON.stringify({ splitPct, editorPct, fontSize }));
    } catch {
      return;
    }
  }, [editorPct, fontSize, splitPct]);

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: MouseEvent) => {
      if (dragging === "vertical" && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const pct = ((e.clientX - rect.left) / rect.width) * 100;
        setSplitPct(Math.min(75, Math.max(25, Math.round(pct * 10) / 10)));
      } else if (dragging === "horizontal" && rightPaneRef.current) {
        const rect = rightPaneRef.current.getBoundingClientRect();
        const pct = ((e.clientY - rect.top) / rect.height) * 100;
        setEditorPct(Math.min(82, Math.max(28, Math.round(pct * 10) / 10)));
      }
    };
    const onUp = () => setDragging(null);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [dragging]);

  useEffect(() => {
    return () => {
      if (codeTimerRef.current) clearTimeout(codeTimerRef.current);
      if (testsTimerRef.current) clearTimeout(testsTimerRef.current);
    };
  }, []);

  const applySolo = useCallback((next: SoloView) => {
    const nextKey = next.problem?.key ?? null;
    if (lastKeyRef.current !== null && lastKeyRef.current !== nextKey) {
      setRunResult(null);
      setRunError(null);
      stmtDirtyRef.current = false;
      testsDirtyRef.current = false;
      setStatementNotice(null);
    }
    lastKeyRef.current = nextKey;
    setSolo(next);
    if (!codeInitRef.current) {
      const initialCode = next.code || CPP_TEMPLATE;
      setCppCode(initialCode);
      latestCodeRef.current = initialCode;
      codeInitRef.current = true;
    }
    if (!stmtDirtyRef.current) {
      setStatementDraft(next.problem?.pastedStatement ?? "");
    }
    if (!testsDirtyRef.current) {
      setTestCases(next.testCases);
    }
  }, []);

  const fetchSolo = useCallback(async () => {
    try {
      const res = await fetch("/api/solo", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { solo: SoloView };
      applySolo(data.solo);
    } finally {
      setLoading(false);
    }
  }, [applySolo]);

  useEffect(() => {
    void fetchSolo();
  }, [fetchSolo]);

  useEffect(() => {
    if (!solo?.problem || solo.editorialStatus !== "preparing") return;
    const poll = setInterval(() => {
      void fetchSolo();
    }, 2000);
    return () => clearInterval(poll);
  }, [fetchSolo, solo?.editorialStatus, solo?.problem]);

  useEffect(() => {
    const tick = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  const loadProblemById = async (raw: string) => {
    const clean = raw.trim();
    if (!clean) return;
    setLoadingProblem(true);
    setError(null);
    setRunResult(null);
    setRunError(null);
    setStatementNotice(null);
    try {
      const res = await fetch("/api/solo/problem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ problemInput: clean }),
      });
      const data = (await res.json()) as { solo?: SoloView; error?: string };
      if (!res.ok || !data.solo) {
        setError(data.error || "Could not load problem.");
        return;
      }
      stmtDirtyRef.current = false;
      testsDirtyRef.current = false;
      applySolo(data.solo);
      setProblemInput("");
      setEditingStatement(false);
      setMobileTab("problem");
    } finally {
      setLoadingProblem(false);
    }
  };

  const handleLoadSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void loadProblemById(problemInput);
  };

  const handleReset = async () => {
    const res = await fetch("/api/solo/reset", { method: "POST" });
    if (res.ok) {
      const data = (await res.json()) as { solo: SoloView };
      setConfirmGiveUp(false);
      applySolo(data.solo);
    }
  };

  const handleGiveUp = async () => {
    setError(null);
    const res = await fetch("/api/solo/giveup", { method: "POST" });
    const data = (await res.json()) as { solo?: SoloView; error?: string };
    if (!res.ok || !data.solo) {
      setError(data.error || "Could not unlock solution.");
      return;
    }
    setConfirmGiveUp(false);
    applySolo(data.solo);
    setDockTab("ai");
    setMobileTab("dock");
  };

  const flushCodeSave = useCallback(async () => {
    if (codeTimerRef.current) {
      clearTimeout(codeTimerRef.current);
      codeTimerRef.current = null;
    }
    if (!codeDirtyRef.current) return;
    codeDirtyRef.current = false;
    setSaveState("saving");
    try {
      const res = await fetch("/api/solo/code", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: latestCodeRef.current }),
      });
      setSaveState(res.ok ? "saved" : "idle");
    } catch {
      codeDirtyRef.current = true;
      setSaveState("idle");
    }
  }, []);

  const handleCodeChange = (next: string) => {
    setCppCode(next);
    latestCodeRef.current = next;
    codeDirtyRef.current = true;
    setSaveState("saving");
    if (codeTimerRef.current) clearTimeout(codeTimerRef.current);
    codeTimerRef.current = setTimeout(() => {
      void flushCodeSave();
    }, 1200);
  };

  const persistTests = (next: SoloTestCase[]) => {
    setTestCases(next);
    testsDirtyRef.current = true;
    if (testsTimerRef.current) clearTimeout(testsTimerRef.current);
    testsTimerRef.current = setTimeout(async () => {
      try {
        const res = await fetch("/api/solo/testcases", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ testCases: next }),
        });
        if (res.ok) testsDirtyRef.current = false;
      } catch {
        setRunError("Could not save test cases.");
      }
    }, 500);
  };

  const handleSaveStatement = async (opts: { extractSamples: boolean; refreshEditorial: boolean }) => {
    setSavingStatement(true);
    setStatementNotice(null);
    try {
      const res = await fetch("/api/solo/statement", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pastedStatement: stmtDirtyRef.current
            ? statementDraft
            : (solo?.problem?.pastedStatement ?? statementDraft),
          extractSamples: opts.extractSamples,
          refreshEditorial: opts.refreshEditorial,
        }),
      });
      const data = (await res.json()) as {
        solo?: SoloView;
        extractedCount?: number;
        error?: string;
      };
      if (!res.ok || !data.solo) {
        setError(data.error || "Could not save statement.");
        return;
      }
      stmtDirtyRef.current = false;
      if (data.extractedCount && data.extractedCount > 0) {
        testsDirtyRef.current = false;
        setStatementNotice(`Extracted ${data.extractedCount} sample case(s) into the test runner.`);
      } else if (opts.extractSamples) {
        setStatementNotice("Statement saved.");
      }
      applySolo(data.solo);
      setEditingStatement(false);
    } finally {
      setSavingStatement(false);
    }
  };

  const handleRunTests = async (overrideCases?: SoloTestCase[]) => {
    const casesToRun = overrideCases ?? testCases;
    if (running || casesToRun.length === 0) return;
    setDockTab("tests");
    setRunning(true);
    setRunError(null);
    try {
      await flushCodeSave();
      const res = await fetch("/api/solo/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: cppCode, testCases: casesToRun }),
      });
      const data = (await res.json()) as SoloRunResponse & { error?: string };
      if (!res.ok) {
        setRunError(data.error || "Run failed.");
        return;
      }
      setRunResult(data);
    } finally {
      setRunning(false);
    }
  };

  runTestsRef.current = () => {
    void handleRunTests();
  };

  const handleRunExample = (example: ParsedCfExample) => {
    const exists = testCases.find(
      (tc) => tc.input.trim() === example.input.trim() && tc.expected.trim() === example.output.trim()
    );
    const nextCases = exists
      ? testCases
      : [
          {
            id: `ex-${Date.now()}`,
            input: example.input,
            expected: example.output,
          },
          ...testCases.filter((tc) => tc.input.trim() || tc.expected.trim()),
        ].slice(0, 10);
    persistTests(nextCases);
    setDockTab("tests");
    setMobileTab("dock");
    void handleRunTests(nextCases);
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(cppCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      setError("Could not copy code.");
    }
  };

  const handleBeautifyCode = () => {
    const formatted = formatCppCode(cppCode, 4);
    handleCodeChange(formatted);
  };

  formatCodeRef.current = handleBeautifyCode;

  const liveElapsed = (() => {
    if (!solo?.startedAt) return 0;
    const ms = Date.parse(solo.startedAt);
    if (!Number.isFinite(ms)) return solo.elapsedSeconds;
    return Math.max(0, Math.floor((nowTick - ms) / 1000));
  })();

  const liveSolo: SoloView | null = solo
    ? {
        ...solo,
        elapsedSeconds: liveElapsed,
        elapsedMinutes: liveElapsed / 60,
        hintsUnlocked:
          solo.gaveUp || solo.demoUnlocked || (Boolean(solo.startedAt) && liveElapsed >= 20 * 60),
        discussUnlocked:
          solo.gaveUp || solo.demoUnlocked || (Boolean(solo.startedAt) && liveElapsed >= 30 * 60),
        secondsToHints:
          solo.gaveUp || solo.demoUnlocked
            ? 0
            : solo.startedAt
              ? Math.max(0, 20 * 60 - liveElapsed)
              : 20 * 60,
        secondsToDiscuss:
          solo.gaveUp || solo.demoUnlocked
            ? 0
            : solo.startedAt
              ? Math.max(0, 30 * 60 - liveElapsed)
              : 30 * 60,
      }
    : null;

  return (
    <div className={`flex h-screen flex-col overflow-hidden bg-[var(--bg)] text-[var(--text)] ${dragging ? "select-none" : ""}`}>
      {dragging && (
        <div
          className={`fixed inset-0 z-50 ${dragging === "vertical" ? "cursor-col-resize" : "cursor-row-resize"}`}
        />
      )}

      <header className="shrink-0 border-b border-[var(--border)] bg-[var(--bg)]">
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-2">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-2">
              <FcpLogo className="h-7 w-auto" />
            </Link>
            <span className="rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
              Solo
            </span>
            <Link
              href="/spaces"
              className="hidden text-xs text-[var(--text-muted)] transition hover:text-[var(--text)] sm:inline"
            >
              Friends
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {liveSolo?.problem && (
              <div className="hidden items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5 text-[11px] lg:inline-flex">
                <button
                  type="button"
                  onClick={() => setSplitPct(65)}
                  className={`rounded px-2 py-1 transition ${
                    splitPct >= 60 ? "bg-[var(--surface-subtle)] font-medium text-[var(--text)]" : "text-[var(--text-muted)]"
                  }`}
                  title="Wide problem view (65/35)"
                >
                  Wide Q
                </button>
                <button
                  type="button"
                  onClick={() => setSplitPct(50)}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 transition ${
                    splitPct > 40 && splitPct < 60 ? "bg-[var(--surface-subtle)] font-medium text-[var(--text)]" : "text-[var(--text-muted)]"
                  }`}
                  title="Equal split (50/50)"
                >
                  <Columns2 className="h-3 w-3" /> 50/50
                </button>
                <button
                  type="button"
                  onClick={() => setSplitPct(35)}
                  className={`rounded px-2 py-1 transition ${
                    splitPct <= 40 ? "bg-[var(--surface-subtle)] font-medium text-[var(--text)]" : "text-[var(--text-muted)]"
                  }`}
                  title="Wide code view (35/65)"
                >
                  Wide Code
                </button>
              </div>
            )}

            <form onSubmit={handleLoadSubmit} className="flex items-center gap-1.5">
              <input
                type="text"
                value={problemInput}
                onChange={(e) => setProblemInput(e.target.value)}
                placeholder="1750C or 112B"
                className="w-28 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--text)] placeholder:text-[var(--text-soft)] outline-none focus:border-[var(--accent)] sm:w-40"
              />
              <button
                type="submit"
                disabled={loadingProblem || !problemInput.trim()}
                className="ed-btn-primary rounded-lg px-3 py-1.5 text-xs font-medium transition disabled:opacity-50"
              >
                {loadingProblem ? "Loading…" : "Load"}
              </button>
            </form>

            {liveSolo?.problem && (
              <div className="flex items-center gap-2">
                {liveSolo.gaveUp ? (
                  <span className="rounded-lg border border-[var(--warn)]/50 bg-[var(--warn-soft)] px-2.5 py-1.5 font-mono text-[11px] font-medium text-[var(--warn)]">
                    Gave up
                  </span>
                ) : confirmGiveUp ? (
                  <div className="inline-flex items-center gap-1 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-2 py-1 text-[11px]">
                    <span className="font-medium text-[var(--danger)]">Reveal solution?</span>
                    <button
                      type="button"
                      onClick={() => void handleGiveUp()}
                      className="rounded bg-[var(--danger)] px-2 py-0.5 font-medium text-white"
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmGiveUp(false)}
                      className="px-1.5 py-0.5 text-[var(--text-muted)] hover:text-[var(--text)]"
                    >
                      No
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmGiveUp(true)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-muted)] transition hover:border-[var(--danger)]/50 hover:text-[var(--danger)]"
                  >
                    <Flag className="h-3 w-3" />
                    Give up
                  </button>
                )}
                <div className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 font-mono text-xs tabular-nums">
                  <span>{formatClock(liveElapsed)}</span>
                  <button
                    type="button"
                    onClick={() => void handleReset()}
                    title="Reset timer & hints"
                    className="text-[var(--text-muted)] hover:text-[var(--text)]"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isLight ? "Switch to dark theme" : "Switch to light theme"}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              {isLight ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        {error && (
          <div className="border-t border-[var(--danger)]/30 bg-[var(--danger-soft)] px-4 py-1.5 text-xs text-[var(--danger)]">
            {error}
          </div>
        )}

        {liveSolo?.problem && (
          <div className="flex border-t border-[var(--border)] px-2 lg:hidden">
            {(["problem", "code", "dock"] as MobileTab[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setMobileTab(t)}
                className={`flex-1 py-2 text-xs font-medium ${
                  mobileTab === t
                    ? "border-b-2 border-[var(--accent)] text-[var(--accent)]"
                    : "text-[var(--text-muted)]"
                }`}
              >
                {t === "problem" ? "Problem" : t === "code" ? "Code" : "Tests & AI"}
              </button>
            ))}
          </div>
        )}
      </header>

      {loading ? (
        <div className="flex flex-1 items-center justify-center p-8 text-sm text-[var(--text-muted)]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[var(--accent)]" />
          Preparing your workspace…
        </div>
      ) : !liveSolo?.problem ? (
        <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center overflow-y-auto px-5 py-12">
          <div className="ed-card rounded-2xl p-8">
            <p className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--text-muted)]">
              Solve Solo · No login
            </p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
              Enter a Codeforces problem number.
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[var(--text-muted)]">
              Read the problem in Codeforces-style layout on the left half, write and run C++20 on the right half, drag the divider to resize either side, and use Sarvam hints and voice discussion when you want help.
            </p>

            <form onSubmit={handleLoadSubmit} className="mt-6 flex flex-col gap-2.5 sm:flex-row">
              <input
                type="text"
                value={problemInput}
                onChange={(e) => setProblemInput(e.target.value)}
                placeholder="e.g. 1750C, 112B, or paste a Codeforces URL"
                autoFocus
                className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3 font-mono text-sm text-[var(--text)] placeholder:text-[var(--text-soft)] outline-none focus:border-[var(--accent)]"
              />
              <button
                type="submit"
                disabled={loadingProblem || !problemInput.trim()}
                className="ed-btn-accent inline-flex shrink-0 items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-medium transition disabled:opacity-50"
              >
                {loadingProblem && <Loader2 className="h-4 w-4 animate-spin" />}
                {loadingProblem ? "Loading…" : "Load problem"}
              </button>
            </form>

            <div className="mt-5 flex flex-wrap items-center gap-2">
              <span className="text-xs text-[var(--text-muted)]">Try:</span>
              {QUICK_PROBLEMS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  disabled={loadingProblem}
                  onClick={() => void loadProblemById(p.id)}
                  className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 font-mono text-xs text-[var(--text)] transition hover:border-[var(--accent)]"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </main>
      ) : (
        <div ref={containerRef} className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <section
            style={{ "--left-pane": `${splitPct}%` } as React.CSSProperties}
            className={`min-h-0 min-w-0 flex-1 flex-col border-[var(--border)] bg-[var(--surface)] lg:w-[var(--left-pane)] lg:flex-none lg:border-r ${
              mobileTab === "problem" ? "flex" : "hidden lg:flex"
            }`}
          >
            {editingStatement ? (
              <div className="flex h-full flex-col p-5">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold">
                      Paste Codeforces statement for {liveSolo.problem.key}
                    </h2>
                    <p className="text-xs text-[var(--text-muted)]">
                      Open the problem on Codeforces, press Ctrl+A / Ctrl+C (or copy from title through Note), and paste below.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingStatement(false)}
                    className="rounded-md border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text)]"
                  >
                    Cancel
                  </button>
                </div>

                <textarea
                  value={statementDraft}
                  onChange={(e) => {
                    stmtDirtyRef.current = true;
                    setStatementDraft(e.target.value);
                  }}
                  placeholder={`time limit per test\n2 seconds\nmemory limit per test\n256 megabytes\n...\nInput\n...\nOutput\n...\nExamples\nInput\n...\nOutput\n...`}
                  autoFocus
                  className="min-h-0 flex-1 resize-none rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4 font-mono text-xs leading-relaxed text-[var(--text)] placeholder:text-[var(--text-soft)] outline-none focus:border-[var(--accent)]"
                />

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-[var(--text-muted)]">
                    {statementNotice || "Samples are automatically parsed into the test runner."}
                  </span>
                  <div className="flex items-center gap-2">
                    <a
                      href={liveSolo.problem.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-medium"
                    >
                      Open CF <ExternalLink className="h-3 w-3" />
                    </a>
                    <button
                      type="button"
                      disabled={savingStatement || !statementDraft.trim()}
                      onClick={() =>
                        void handleSaveStatement({ extractSamples: true, refreshEditorial: true })
                      }
                      className="ed-btn-accent rounded-lg px-4 py-1.5 text-xs font-medium disabled:opacity-50"
                    >
                      {savingStatement ? "Formatting…" : "Format & extract samples"}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <CodeforcesStatement
                contestId={liveSolo.problem.contestId}
                problemIndex={liveSolo.problem.index}
                problemName={liveSolo.problem.name}
                rating={liveSolo.problem.rating}
                url={liveSolo.problem.url}
                tags={liveSolo.problem.tags}
                tagsVisible={liveSolo.problem.tagsVisible}
                pastedStatement={liveSolo.problem.pastedStatement}
                structuredStatement={liveSolo.problem.structuredStatement ?? null}
                editorialStatus={liveSolo.editorialStatus}
                editorialHasStatement={Boolean(
                  liveSolo.editorialHasStatement || liveSolo.problem.structuredStatement
                )}
                editorialSource={liveSolo.editorialSource}
                fontSize={fontSize}
                onFontSizeChange={setFontSize}
                onEditClick={() => setEditingStatement(true)}
                onRetryNotes={() =>
                  void handleSaveStatement({ extractSamples: false, refreshEditorial: true })
                }
                onRunExample={handleRunExample}
              />
            )}
          </section>

          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize problem and code panes"
            title="Drag to resize · double-click for 50/50"
            onMouseDown={() => setDragging("vertical")}
            onDoubleClick={() => setSplitPct(50)}
            className="hidden w-2 shrink-0 cursor-col-resize items-center justify-center border-r border-[var(--border)] bg-[var(--bg)] transition hover:bg-[var(--accent-soft)] lg:flex"
          >
            <GripVertical className="h-4 w-3 text-[var(--text-soft)]" />
          </div>

          <div
            ref={rightPaneRef}
            className={`flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--bg)] ${
              mobileTab === "code" || mobileTab === "dock" ? "flex" : "hidden lg:flex"
            }`}
          >
            <section
              style={{ "--editor-pane": `${editorPct}%` } as React.CSSProperties}
              className={`min-h-0 flex-1 flex-col overflow-hidden bg-[var(--surface)] lg:h-[var(--editor-pane)] lg:flex-none ${
                mobileTab === "dock" ? "hidden lg:flex" : "flex"
              }`}
            >
              <div className="flex h-10 shrink-0 items-center justify-between gap-2 overflow-x-auto overflow-y-hidden border-b border-[var(--border)] bg-[var(--surface-subtle)] px-3 whitespace-nowrap">
                <div className="flex shrink-0 items-center gap-2">
                  <span className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-xs font-medium">
                    solution.cpp
                  </span>
                  <span className="hidden font-mono text-[11px] text-[var(--text-muted)] xl:inline">
                    C++20 · GCC 14.1
                  </span>
                  <span className="inline-block w-14 shrink-0 font-mono text-[11px] text-[var(--text-soft)]">
                    {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : ""}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={running}
                    onClick={() => void handleRunTests()}
                    className="ed-btn-accent inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium disabled:opacity-60"
                    title="Run all tests (Ctrl+Enter)"
                  >
                    {running ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
                    {running ? "Running…" : "Run"}
                  </button>
                  <button
                    type="button"
                    onClick={handleBeautifyCode}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text)]"
                    title="Beautify C++ code (Shift+Alt+F)"
                  >
                    <AlignLeft className="h-3 w-3" />
                    Beautify
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCodeChange(CPP_TEMPLATE)}
                    className="rounded-md border border-[var(--border)] px-2 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text)]"
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyCode()}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs font-medium"
                  >
                    {copiedCode ? <Check className="h-3 w-3 text-[var(--success)]" /> : <Copy className="h-3 w-3" />}
                    {copiedCode ? "Copied" : "Copy"}
                  </button>
                  <a
                    href={liveSolo.problem.url}
                    target="_blank"
                    rel="noreferrer"
                    className="ed-btn-primary inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium"
                  >
                    Submit <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>

              <div className="relative min-h-0 flex-1 overflow-hidden">
                <MonacoEditor
                  height="100%"
                  language="cpp"
                  theme={isLight ? "vs" : "vs-dark"}
                  value={cppCode}
                  onChange={(val) => handleCodeChange(val ?? "")}
                  onMount={(editor, monaco) => {
                    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
                      runTestsRef.current();
                    });
                    editor.addCommand(
                      monaco.KeyMod.Shift | monaco.KeyMod.Alt | monaco.KeyCode.KeyF,
                      () => {
                        formatCodeRef.current();
                      }
                    );
                  }}
                  options={{
                    minimap: { enabled: false },
                    fontSize: 14,
                    fontFamily: "var(--font-jetbrains-mono), monospace",
                    scrollBeyondLastLine: false,
                    automaticLayout: true,
                    tabSize: 4,
                    padding: { top: 10, bottom: 10 },
                    bracketPairColorization: { enabled: true },
                  }}
                />
              </div>
            </section>

            <div
              role="separator"
              aria-orientation="horizontal"
              aria-label="Resize code editor and bottom panel"
              title="Drag to resize · double-click to reset"
              onMouseDown={() => setDragging("horizontal")}
              onDoubleClick={() => setEditorPct(60)}
              className="hidden h-2 shrink-0 cursor-row-resize items-center justify-center border-y border-[var(--border)] bg-[var(--bg)] transition hover:bg-[var(--accent-soft)] lg:flex"
            >
              <GripHorizontal className="h-3 w-4 text-[var(--text-soft)]" />
            </div>

            <section
              className={`min-h-0 flex-1 flex-col overflow-hidden bg-[var(--surface)] ${
                mobileTab === "code" ? "hidden lg:flex" : "flex"
              }`}
            >
              <div className="flex h-10 shrink-0 items-center justify-between gap-2 overflow-x-auto overflow-y-hidden border-b border-[var(--border)] bg-[var(--surface-subtle)] px-3 whitespace-nowrap">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setDockTab("tests")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      dockTab === "tests"
                        ? "bg-[var(--surface)] text-[var(--text)] border border-[var(--border)]"
                        : "text-[var(--text-muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    <FlaskConical className="h-3.5 w-3.5" />
                    Test cases ({testCases.length})
                    {runResult && (
                      <span
                        className={`font-mono text-[10px] ${
                          runResult.allPassed
                            ? "text-[var(--success)]"
                            : runResult.compileError
                              ? "text-[var(--danger)]"
                              : "text-[var(--warn)]"
                        }`}
                      >
                        {runResult.compileError
                          ? "CE"
                          : runResult.gradedCount > 0
                            ? `${runResult.passedCount}/${runResult.gradedCount}`
                            : "ran"}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDockTab("ai")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      dockTab === "ai"
                        ? "bg-[var(--surface)] text-[var(--accent)] border border-[var(--border)]"
                        : "text-[var(--text-muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    {liveSolo.discussUnlocked ? (
                      <MessageSquare className="h-3.5 w-3.5" />
                    ) : (
                      <Lightbulb className="h-3.5 w-3.5" />
                    )}
                    Sarvam AI
                  </button>
                </div>

                {dockTab === "tests" && (
                  <button
                    type="button"
                    disabled={testCases.length >= 10}
                    onClick={() =>
                      persistTests([
                        ...testCases,
                        { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, input: "", expected: "" },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px] font-medium disabled:opacity-50"
                  >
                    <Plus className="h-3 w-3" /> Add case
                  </button>
                )}
              </div>

              {dockTab === "tests" ? (
                <div className="min-h-0 flex-1 overflow-y-auto p-3">
                  {runResult?.compileError && (
                    <pre className="mb-3 overflow-x-auto rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] p-3 font-mono text-xs text-[var(--danger)]">
                      {runResult.compileError}
                    </pre>
                  )}
                  {runResult?.allPassed && (
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--success)]/30 bg-[var(--success-soft)] px-3 py-2 text-xs text-[var(--success)]">
                      <span className="font-medium">
                        All {runResult.passedCount}/{runResult.gradedCount} tests passed ({runResult.engine}).
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyCode()}
                        className="inline-flex items-center gap-1 font-medium underline"
                      >
                        <Copy className="h-3 w-3" /> Copy for Codeforces
                      </button>
                    </div>
                  )}
                  {runError && (
                    <p className="mb-3 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
                      {runError}
                    </p>
                  )}

                  <div className="space-y-2.5">
                    {testCases.map((tc, idx) => {
                      const r = runResult?.results.find((item) => item.id === tc.id);
                      return (
                        <div key={tc.id} className="ed-subtle rounded-lg p-2.5">
                          <div className="mb-1.5 flex items-center justify-between text-xs">
                            <span className="font-mono font-medium">
                              Case {idx + 1}
                              {r && (
                                <span
                                  className={`ml-2 ${
                                    r.passed === true
                                      ? "text-[var(--success)]"
                                      : r.passed === false || !r.ok
                                        ? "text-[var(--danger)]"
                                        : "text-[var(--text-muted)]"
                                  }`}
                                >
                                  {r.passed === true ? "Passed" : r.passed === false ? "Mismatch" : r.status}
                                  {r.time ? ` · ${r.time}s` : ""}
                                </span>
                              )}
                            </span>
                            {testCases.length > 1 && (
                              <button
                                type="button"
                                onClick={() => persistTests(testCases.filter((item) => item.id !== tc.id))}
                                className="text-[var(--text-muted)] hover:text-[var(--danger)]"
                                aria-label={`Remove case ${idx + 1}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                          <div className="grid gap-2 sm:grid-cols-2">
                            <textarea
                              value={tc.input}
                              onChange={(e) =>
                                persistTests(
                                  testCases.map((item) =>
                                    item.id === tc.id ? { ...item, input: e.target.value } : item
                                  )
                                )
                              }
                              placeholder="Input"
                              rows={2}
                              className="w-full rounded border border-[var(--border)] bg-[var(--surface)] p-2 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--accent)]"
                            />
                            <textarea
                              value={tc.expected}
                              onChange={(e) =>
                                persistTests(
                                  testCases.map((item) =>
                                    item.id === tc.id ? { ...item, expected: e.target.value } : item
                                  )
                                )
                              }
                              placeholder="Expected output"
                              rows={2}
                              className="w-full rounded border border-[var(--border)] bg-[var(--surface)] p-2 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--accent)]"
                            />
                          </div>
                          {r && (r.stdout || r.stderr) && (
                            <div className="mt-2 space-y-1 font-mono text-[11px]">
                              {r.stdout && (
                                <pre className="overflow-x-auto rounded border border-[var(--border)] bg-[var(--surface)] p-2 text-[var(--text)]">
                                  {r.stdout}
                                </pre>
                              )}
                              {r.stderr && (
                                <pre className="overflow-x-auto rounded border border-[var(--danger)]/40 bg-[var(--danger-soft)] p-2 text-[var(--danger)]">
                                  {r.stderr}
                                </pre>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="relative min-h-0 flex-1 overflow-hidden">
                  <SoloAiPanel
                    solo={liveSolo}
                    currentCode={cppCode}
                    onRefresh={fetchSolo}
                    onApplySolo={applySolo}
                    onGiveUp={handleGiveUp}
                  />
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlignLeft,
  ArrowLeft,
  Check,
  Clock,
  Code2,
  Columns2,
  Copy,
  Crown,
  ExternalLink,
  Eye,
  FlaskConical,
  GripHorizontal,
  GripVertical,
  Lightbulb,
  Loader2,
  Lock,
  Moon,
  Play,
  Plus,
  RotateCcw,
  Sun,
  Trash2,
  Users,
} from "lucide-react";
import { FcpIcon } from "@/components/Nav";
import { CodeforcesStatement, type ParsedCfExample } from "@/components/Solo/CodeforcesStatement";
import { useTheme } from "@/components/ThemeContext";
import { formatCppCode } from "@/lib/format-cpp";
import { SpaceHelpDrawer } from "./SpaceHelpDrawer";
import {
  CPP_TEMPLATE,
  formatClock,
  FUNNY_EMOJIS,
  type FunnyEmoji,
  type RunSummaryResponse,
  type SpaceReaction,
  type SpaceTestCase,
  type SpaceView,
} from "./spaceTypes";

const MonacoEditor = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center font-mono text-xs text-[var(--text-muted)]">
      Loading C++ editor…
    </div>
  ),
});

type MobileTab = "problem" | "code" | "dock";
type DockTab = "tests" | "ai" | "codes";

const DURATION_PRESETS = [15, 30, 45, 60, 90];
const LAYOUT_KEY = "fcp-space-layout-v1";
const NICK_KEY = "fcp-nickname";

export function SpaceRoom({ code }: { code: string }) {
  const router = useRouter();
  const { isLight, toggleTheme } = useTheme();
  const [space, setSpace] = useState<SpaceView | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsJoin, setNeedsJoin] = useState(false);
  const [joinMeta, setJoinMeta] = useState<{ spaceName?: string; memberCount?: number; maxMembers?: number }>({});
  const [joinNick, setJoinNick] = useState("");
  const [joiningHere, setJoiningHere] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [problemInput, setProblemInput] = useState("");
  const [loadingProblem, setLoadingProblem] = useState(false);
  const [durationDraft, setDurationDraft] = useState(45);
  const [durationText, setDurationText] = useState("45");
  const [startingTimer, setStartingTimer] = useState(false);
  const [cppCode, setCppCode] = useState(CPP_TEMPLATE);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "idle">("idle");
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [statementDraft, setStatementDraft] = useState("");
  const [editingStatement, setEditingStatement] = useState(false);
  const [savingStatement, setSavingStatement] = useState(false);
  const [testCases, setTestCases] = useState<SpaceTestCase[]>([]);
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState<RunSummaryResponse | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<MobileTab>("problem");
  const [dockTab, setDockTab] = useState<DockTab>("tests");
  const [viewingUserId, setViewingUserId] = useState<string | null>(null);
  const [floatingReactions, setFloatingReactions] = useState<SpaceReaction[]>([]);
  const [sendingEmoji, setSendingEmoji] = useState(false);
  const [splitPct, setSplitPct] = useState(50);
  const [editorPct, setEditorPct] = useState(60);
  const [fontSize, setFontSize] = useState(15);
  const [dragging, setDragging] = useState<"vertical" | "horizontal" | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [nowTick, setNowTick] = useState(Date.now());
  const [confirmClose, setConfirmClose] = useState(false);
  const [closingSpace, setClosingSpace] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rightPaneRef = useRef<HTMLDivElement | null>(null);
  const runTestsRef = useRef<() => void>(() => undefined);
  const formatCodeRef = useRef<() => void>(() => undefined);
  const codeInitRef = useRef(false);
  const codeDirtyRef = useRef(false);
  const latestCodeRef = useRef(CPP_TEMPLATE);
  const statementDirtyRef = useRef(false);
  const testsDirtyRef = useRef(false);
  const lastProblemKeyRef = useRef<string | null>(null);
  const durationEditingRef = useRef(false);
  const etagRef = useRef<string | null>(null);
  const hadSpaceRef = useRef(false);
  const timerRunningRef = useRef(false);
  const seenReactionIdsRef = useRef<Set<string>>(new Set());
  const reactionsInitializedRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const testsSaveRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      const nick = window.localStorage.getItem(NICK_KEY);
      if (nick) setJoinNick(nick);
      const raw = window.localStorage.getItem(LAYOUT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { splitPct?: number; editorPct?: number; fontSize?: number };
        if (typeof parsed.splitPct === "number") setSplitPct(Math.min(75, Math.max(25, parsed.splitPct)));
        if (typeof parsed.editorPct === "number") setEditorPct(Math.min(82, Math.max(28, parsed.editorPct)));
        if (typeof parsed.fontSize === "number") setFontSize(Math.min(20, Math.max(12, parsed.fontSize)));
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
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      if (testsSaveRef.current) clearTimeout(testsSaveRef.current);
    };
  }, []);

  const queueReactionPopups = useCallback((incoming: SpaceReaction[]) => {
    if (!reactionsInitializedRef.current) {
      for (const r of incoming) seenReactionIdsRef.current.add(r.id);
      reactionsInitializedRef.current = true;
      return;
    }
    const fresh: SpaceReaction[] = [];
    for (const r of incoming) {
      if (!seenReactionIdsRef.current.has(r.id)) {
        seenReactionIdsRef.current.add(r.id);
        fresh.push(r);
      }
    }
    if (fresh.length === 0) return;
    setFloatingReactions((prev) => [...prev, ...fresh].slice(-6));
    for (const item of fresh) {
      setTimeout(() => {
        setFloatingReactions((prev) => prev.filter((p) => p.id !== item.id));
      }, 3600);
    }
  }, []);

  const applySpaceSnapshot = useCallback(
    (next: SpaceView) => {
      const nextKey = next.problem?.key ?? null;
      if (lastProblemKeyRef.current !== null && lastProblemKeyRef.current !== nextKey) {
        setRunResult(null);
        setRunError(null);
        statementDirtyRef.current = false;
        testsDirtyRef.current = false;
        setViewingUserId(null);
        seenReactionIdsRef.current.clear();
        reactionsInitializedRef.current = false;
      }
      lastProblemKeyRef.current = nextKey;
      hadSpaceRef.current = true;
      timerRunningRef.current = next.timerRunning;
      setClockOffsetMs(next.serverNowMs - Date.now());
      setSpace(next);
      setDurationDraft(next.durationMinutes);
      if (!durationEditingRef.current) {
        setDurationText(String(next.durationMinutes));
      }
      queueReactionPopups(next.reactions || []);
      if (!codeInitRef.current) {
        const initialCode = next.myCode || CPP_TEMPLATE;
        setCppCode(initialCode);
        latestCodeRef.current = initialCode;
        codeInitRef.current = true;
      }
      if (!statementDirtyRef.current) {
        setStatementDraft(next.problem?.pastedStatement ?? "");
      }
      if (!testsDirtyRef.current) {
        setTestCases(next.testCases);
      }
    },
    [queueReactionPopups]
  );

  const fetchSpace = useCallback(async (force: boolean = false) => {
    try {
      const headers: Record<string, string> = {};
      if (!force && etagRef.current) {
        headers["If-None-Match"] = etagRef.current;
      }
      const res = await fetch(`/api/spaces/${code}`, { cache: "no-store", headers });
      if (res.status === 304) {
        return;
      }
      if (res.status === 404) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        etagRef.current = null;
        if (hadSpaceRef.current) {
          setSpace(null);
        }
        setError(data.error || "This space was closed or expired.");
        return;
      }
      if (res.status === 403) {
        const data = (await res.json()) as {
          spaceName?: string;
          memberCount?: number;
          maxMembers?: number;
        };
        setJoinMeta(data);
        setNeedsJoin(true);
        return;
      }
      const data = (await res.json()) as { space?: SpaceView; error?: string };
      if (!res.ok || !data.space) {
        setError(data.error || "Could not load space.");
        return;
      }
      const nextEtag = res.headers.get("etag");
      if (nextEtag) {
        etagRef.current = nextEtag;
      }
      setNeedsJoin(false);
      setError(null);
      applySpaceSnapshot(data.space);
    } finally {
      setLoading(false);
    }
  }, [applySpaceSnapshot, code]);

  const flushCodeSave = useCallback(async () => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (!codeDirtyRef.current) return;
    codeDirtyRef.current = false;
    setSaveState("saving");
    try {
      const res = await fetch(`/api/spaces/${code}/code`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: latestCodeRef.current }),
      });
      setSaveState(res.ok ? "saved" : "idle");
    } catch {
      codeDirtyRef.current = true;
      setSaveState("idle");
    }
  }, [code]);

  useEffect(() => {
    void fetchSpace(true);
  }, [fetchSpace]);

  const hasSpace = Boolean(space);
  useEffect(() => {
    if (needsJoin || !hasSpace) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (!active) return;
      const delay = document.hidden ? 30_000 : timerRunningRef.current ? 2_500 : 6_000;
      timer = setTimeout(async () => {
        await fetchSpace(false);
        schedule();
      }, delay);
    };
    const onVisibility = () => {
      if (!document.hidden && active) {
        if (timer) clearTimeout(timer);
        void fetchSpace(false).then(schedule);
      }
    };
    schedule();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [fetchSpace, needsJoin, hasSpace]);

  useEffect(() => {
    const tick = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  const handleJoinHere = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoiningHere(true);
    setError(null);
    const nick = joinNick.trim() || "Coder";
    try {
      window.localStorage.setItem(NICK_KEY, nick);
    } catch {
      void 0;
    }
    try {
      const res = await fetch("/api/spaces/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, nickname: nick }),
      });
      const data = (await res.json()) as { space?: SpaceView; error?: string };
      if (!res.ok || !data.space) {
        setError(data.error || "Could not join space.");
        return;
      }
      setNeedsJoin(false);
      applySpaceSnapshot(data.space);
    } finally {
      setJoiningHere(false);
    }
  };

  const handleLoadProblem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!problemInput.trim()) return;
    setLoadingProblem(true);
    setError(null);
    setRunResult(null);
    try {
      const res = await fetch(`/api/spaces/${code}/problem`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ problemInput: problemInput.trim() }),
      });
      const data = (await res.json()) as { space?: SpaceView; error?: string };
      if (!res.ok || !data.space) {
        setError(data.error || "Could not load problem.");
        return;
      }
      statementDirtyRef.current = false;
      testsDirtyRef.current = false;
      applySpaceSnapshot(data.space);
      setProblemInput("");
      setEditingStatement(false);
    } finally {
      setLoadingProblem(false);
    }
  };

  const handleDurationChange = async (mins: number) => {
    const safe = Math.min(180, Math.max(5, Math.round(mins)));
    setDurationDraft(safe);
    setDurationText(String(safe));
    if (!space?.isOwner) return;
    const res = await fetch(`/api/spaces/${code}/duration`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ durationMinutes: safe }),
    });
    if (res.ok) {
      const data = (await res.json()) as { space: SpaceView };
      applySpaceSnapshot(data.space);
    }
  };

  const handleStartTimer = async () => {
    setStartingTimer(true);
    setError(null);
    try {
      const res = await fetch(`/api/spaces/${code}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ durationMinutes: durationDraft }),
      });
      const data = (await res.json()) as { space?: SpaceView; error?: string };
      if (!res.ok || !data.space) {
        setError(data.error || "Could not start timer.");
        return;
      }
      applySpaceSnapshot(data.space);
    } finally {
      setStartingTimer(false);
    }
  };

  const handleResetTimer = async () => {
    const res = await fetch(`/api/spaces/${code}/reset`, { method: "POST" });
    if (res.ok) {
      const data = (await res.json()) as { space: SpaceView };
      setViewingUserId(null);
      applySpaceSnapshot(data.space);
    }
  };

  const handleSendEmoji = async (emoji: FunnyEmoji) => {
    if (sendingEmoji) return;
    setSendingEmoji(true);
    try {
      const res = await fetch(`/api/spaces/${code}/emoji`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emoji }),
      });
      if (res.ok) {
        const data = (await res.json()) as { reaction?: SpaceReaction };
        if (data.reaction) queueReactionPopups([data.reaction]);
        void fetchSpace();
      } else {
        const data = (await res.json()) as { error?: string };
        if (data.error) setError(data.error);
      }
    } finally {
      setSendingEmoji(false);
    }
  };

  const handleCodeChange = (next: string) => {
    setCppCode(next);
    latestCodeRef.current = next;
    codeDirtyRef.current = true;
    setSaveState("saving");
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      void flushCodeSave();
    }, 1800);
  };

  const handleBeautifyCode = () => {
    handleCodeChange(formatCppCode(cppCode, 4));
  };

  formatCodeRef.current = handleBeautifyCode;

  const persistTestCases = (next: SpaceTestCase[]) => {
    setTestCases(next);
    testsDirtyRef.current = true;
    if (testsSaveRef.current) clearTimeout(testsSaveRef.current);
    testsSaveRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/spaces/${code}/testcases`, {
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
    try {
      const res = await fetch(`/api/spaces/${code}/statement`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pastedStatement: statementDirtyRef.current
            ? statementDraft
            : (space?.problem?.pastedStatement ?? statementDraft),
          extractSamples: opts.extractSamples,
          refreshEditorial: opts.refreshEditorial,
        }),
      });
      const data = (await res.json()) as { space?: SpaceView; error?: string };
      if (!res.ok || !data.space) {
        setError(data.error || "Could not save statement.");
        return;
      }
      statementDirtyRef.current = false;
      if (opts.extractSamples) testsDirtyRef.current = false;
      applySpaceSnapshot(data.space);
      setEditingStatement(false);
    } finally {
      setSavingStatement(false);
    }
  };

  const handleRunTests = async (overrideCases?: SpaceTestCase[]) => {
    const casesToRun = overrideCases ?? testCases;
    if (running || casesToRun.length === 0) return;
    setDockTab("tests");
    setRunning(true);
    setRunError(null);
    try {
      await flushCodeSave();
      const res = await fetch(`/api/spaces/${code}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: cppCode, testCases: casesToRun }),
      });
      const data = (await res.json()) as RunSummaryResponse & { error?: string };
      if (!res.ok) {
        setRunError(data.error || "Execution failed.");
        return;
      }
      setRunResult(data);
      etagRef.current = null;
      void fetchSpace(true);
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
          { id: `ex-${Date.now()}`, input: example.input, expected: example.output },
          ...testCases.filter((tc) => tc.input.trim() || tc.expected.trim()),
        ].slice(0, 10);
    persistTestCases(nextCases);
    setDockTab("tests");
    setMobileTab("dock");
    void handleRunTests(nextCases);
  };

  const handleCopyText = async (text: string, which: "code" | "invite" | "id") => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === "code") {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 1600);
      } else if (which === "invite") {
        setCopiedInvite(true);
        setTimeout(() => setCopiedInvite(false), 1600);
      } else {
        setCopiedId(true);
        setTimeout(() => setCopiedId(false), 1600);
      }
    } catch {
      setError("Could not copy to clipboard.");
    }
  };

  const handleLeave = async () => {
    await flushCodeSave();
    await fetch(`/api/spaces/${code}/leave`, { method: "POST" });
    router.push("/spaces");
  };

  const handleCloseSpace = async () => {
    if (!confirmClose) {
      setConfirmClose(true);
      setTimeout(() => setConfirmClose(false), 4000);
      return;
    }
    setClosingSpace(true);
    try {
      const res = await fetch(`/api/spaces/${code}/close`, { method: "POST" });
      if (res.ok) {
        router.push("/spaces");
      } else {
        setConfirmClose(false);
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || "Could not close space.");
      }
    } finally {
      setClosingSpace(false);
    }
  };

  const syncedNowMs = nowTick + clockOffsetMs;
  const liveSpace: SpaceView | null = space
    ? (() => {
        const startMs = space.startedAt ? Date.parse(space.startedAt) : null;
        const endMs = space.endsAt ? Date.parse(space.endsAt) : null;
        const elapsedSec =
          startMs && Number.isFinite(startMs) && startMs <= syncedNowMs
            ? Math.floor((syncedNowMs - startMs) / 1000)
            : 0;
        const remainingSec = endMs
          ? Math.max(0, Math.ceil((endMs - syncedNowMs) / 1000))
          : space.durationMinutes * 60;
        const timerEnded = Boolean(endMs && syncedNowMs >= endMs) || space.timerEnded;
        const timerRunning = Boolean(startMs && endMs && syncedNowMs < endMs);
        return {
          ...space,
          elapsedSeconds: elapsedSec,
          elapsedMinutes: elapsedSec / 60,
          remainingSeconds: remainingSec,
          timerRunning,
          timerEnded,
          codesRevealed: space.codesRevealed,
          hintsUnlocked: timerEnded || (Boolean(startMs) && elapsedSec >= 20 * 60),
          discussUnlocked: timerEnded || (Boolean(startMs) && elapsedSec >= 30 * 60),
          secondsToHints: timerEnded ? 0 : startMs ? Math.max(0, 20 * 60 - elapsedSec) : 20 * 60,
          secondsToDiscuss: timerEnded ? 0 : startMs ? Math.max(0, 30 * 60 - elapsedSec) : 30 * 60,
        };
      })()
    : null;

  useEffect(() => {
    if (liveSpace?.timerEnded && !space?.codesRevealed) {
      void flushCodeSave().then(() => fetchSpace(true));
    }
  }, [fetchSpace, flushCodeSave, liveSpace?.timerEnded, space?.codesRevealed]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] text-sm text-[var(--text-muted)]">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-[var(--accent)]" />
        Opening space {code}…
      </div>
    );
  }

  if (needsJoin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-5 text-[var(--text)]">
        <form onSubmit={handleJoinHere} className="ed-card w-full max-w-md rounded-2xl p-6">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs uppercase tracking-[0.16em] text-[var(--text-muted)]">
              Space ID · {code}
            </span>
            {joinMeta.memberCount !== undefined && (
              <span className="font-mono text-xs text-[var(--text-muted)]">
                {joinMeta.memberCount}/{joinMeta.maxMembers ?? 5}
              </span>
            )}
          </div>
          <h1 className="mt-2 text-2xl font-semibold">
            {joinMeta.spaceName ? `Join ${joinMeta.spaceName}` : "Join this space"}
          </h1>
          <p className="mt-1.5 text-sm text-[var(--text-muted)]">
            Pick a display name so friends can recognize your test scores and code after the timer ends.
          </p>
          <input
            type="text"
            value={joinNick}
            onChange={(e) => setJoinNick(e.target.value)}
            maxLength={24}
            placeholder="Your name (e.g. Rohan)"
            autoFocus
            className="mt-5 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-sm text-[var(--text)] outline-none focus:border-[var(--accent)]"
          />
          {error && (
            <p className="mt-3 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
              {error}
            </p>
          )}
          <div className="mt-5 flex gap-2.5">
            <button
              type="submit"
              disabled={joiningHere}
              className="ed-btn-accent flex-1 rounded-xl px-4 py-2.5 text-sm font-medium disabled:opacity-60"
            >
              {joiningHere ? "Joining…" : "Enter space"}
            </button>
            <Link
              href="/spaces"
              className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2.5 text-sm text-[var(--text)]"
            >
              Back
            </Link>
          </div>
        </form>
      </div>
    );
  }

  if (!liveSpace) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-5 text-[var(--text)]">
        <div className="ed-card max-w-md rounded-2xl p-6">
          <p className="text-sm font-medium">{error || "Space not found."}</p>
          <Link href="/spaces" className="mt-4 inline-flex items-center gap-1.5 text-sm text-[var(--accent)]">
            <ArrowLeft className="h-4 w-4" /> Back to spaces
          </Link>
        </div>
      </div>
    );
  }

  const viewedMember =
    liveSpace.members.find((m) => m.userId === viewingUserId) ??
    liveSpace.members.find((m) => !m.isSelf) ??
    liveSpace.members[0] ??
    null;

  return (
    <div className={`flex h-screen flex-col overflow-hidden bg-[var(--bg)] text-[var(--text)] ${dragging ? "select-none" : ""}`}>
      {dragging && (
        <div
          className={`fixed inset-0 z-50 ${dragging === "vertical" ? "cursor-col-resize" : "cursor-row-resize"}`}
        />
      )}

      {floatingReactions.length > 0 && (
        <div className="pointer-events-none fixed right-4 top-20 z-50 flex flex-col items-end gap-2">
          {floatingReactions.map((rx) => (
            <div
              key={rx.id}
              className="ed-card flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm shadow-sm"
            >
              <span className="text-xl leading-none">{rx.emoji}</span>
              <span className="font-mono text-xs text-[var(--text-muted)]">{rx.handle}</span>
            </div>
          ))}
        </div>
      )}

      <header className="shrink-0 border-b border-[var(--border)] bg-[var(--bg)]">
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/spaces"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]"
              aria-label="Back to spaces"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <Link href="/" className="hidden sm:inline-flex">
              <FcpIcon className="h-7 w-7" />
            </Link>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-sm font-semibold">{liveSpace.name}</h1>
                <button
                  type="button"
                  onClick={() => void handleCopyText(liveSpace.code, "id")}
                  className="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[11px] font-medium"
                  title="Copy space ID"
                >
                  {copiedId ? <Check className="h-3 w-3 text-[var(--success)]" /> : <Copy className="h-3 w-3" />}
                  {copiedId ? "ID copied" : liveSpace.code}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyText(`${window.location.origin}/spaces/${liveSpace.code}`, "invite")}
                  className="hidden rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--text)] sm:inline-flex"
                >
                  {copiedInvite ? "Link copied!" : "Copy link"}
                </button>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1 font-mono">
                  <Users className="h-3 w-3" />
                  {liveSpace.memberCount}/{liveSpace.maxMembers}
                </span>
                {liveSpace.members.map((m) => (
                  <button
                    key={m.userId}
                    type="button"
                    disabled={!liveSpace.codesRevealed}
                    onClick={() => {
                      if (!liveSpace.codesRevealed) return;
                      setViewingUserId(m.userId);
                      setDockTab("codes");
                      setMobileTab("dock");
                    }}
                    className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono transition ${
                      liveSpace.codesRevealed
                        ? "cursor-pointer bg-[var(--accent-soft)] text-[var(--accent)] hover:underline"
                        : "cursor-default bg-[var(--surface-subtle)] text-[var(--text-muted)]"
                    }`}
                    title={liveSpace.codesRevealed ? `View ${m.handle}'s code` : undefined}
                  >
                    {m.isOwner && <Crown className="h-2.5 w-2.5" />}
                    <span>{m.handle}</span>
                    {m.totalCases > 0 && (
                      <span className={m.passedCount === m.totalCases ? "text-[var(--success)]" : ""}>
                        {m.passedCount}/{m.totalCases}
                      </span>
                    )}
                    {liveSpace.codesRevealed && <Eye className="h-2.5 w-2.5" />}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {liveSpace.problem && (
              <div className="hidden items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5 text-[11px] xl:inline-flex">
                <button
                  type="button"
                  onClick={() => setSplitPct(65)}
                  className={`rounded px-2 py-1 ${splitPct >= 60 ? "bg-[var(--surface-subtle)] font-medium" : "text-[var(--text-muted)]"}`}
                >
                  Wide Q
                </button>
                <button
                  type="button"
                  onClick={() => setSplitPct(50)}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 ${splitPct > 40 && splitPct < 60 ? "bg-[var(--surface-subtle)] font-medium" : "text-[var(--text-muted)]"}`}
                >
                  <Columns2 className="h-3 w-3" /> 50/50
                </button>
                <button
                  type="button"
                  onClick={() => setSplitPct(35)}
                  className={`rounded px-2 py-1 ${splitPct <= 40 ? "bg-[var(--surface-subtle)] font-medium" : "text-[var(--text-muted)]"}`}
                >
                  Wide Code
                </button>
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

            <button
              type="button"
              onClick={() => void handleLeave()}
              className="rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              Leave
            </button>
            {liveSpace.isOwner && (
              <button
                type="button"
                disabled={closingSpace}
                onClick={() => void handleCloseSpace()}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
                  confirmClose
                    ? "border-[var(--danger)] bg-[var(--danger)] text-white"
                    : "border-[var(--danger)]/40 text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                }`}
                title="Close space and erase all room data"
              >
                {closingSpace ? "Closing…" : confirmClose ? "Erase?" : "Close"}
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {liveSpace.isOwner ? (
              <form onSubmit={handleLoadProblem} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={problemInput}
                  onChange={(e) => setProblemInput(e.target.value)}
                  placeholder="Problem ID (1750C)"
                  className="w-36 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-xs outline-none focus:border-[var(--accent)] sm:w-44"
                />
                <button
                  type="submit"
                  disabled={loadingProblem || !problemInput.trim()}
                  className="ed-btn-primary rounded-md px-2.5 py-1 text-xs font-medium disabled:opacity-50"
                >
                  {loadingProblem ? "Loading…" : "Load"}
                </button>
              </form>
            ) : (
              <span className="font-mono text-xs text-[var(--text-muted)]">
                {liveSpace.problem
                  ? `${liveSpace.problem.key} · ${liveSpace.problem.name}`
                  : "Waiting for host to pick a problem…"}
              </span>
            )}

            {liveSpace.isOwner && !liveSpace.startedAt && (
              <div className="flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                {DURATION_PRESETS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => void handleDurationChange(mins)}
                    className={`rounded border px-2 py-0.5 font-mono text-[11px] ${
                      durationDraft === mins
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] font-medium text-[var(--accent)]"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)]"
                    }`}
                  >
                    {mins}m
                  </button>
                ))}
                <input
                  type="number"
                  min={5}
                  max={180}
                  value={durationText}
                  onFocus={() => {
                    durationEditingRef.current = true;
                  }}
                  onChange={(e) => {
                    setDurationText(e.target.value);
                    const n = Number(e.target.value);
                    if (Number.isFinite(n) && n >= 5 && n <= 180) {
                      setDurationDraft(Math.round(n));
                    }
                  }}
                  onBlur={() => {
                    durationEditingRef.current = false;
                    const n = Number(durationText);
                    const nextMins = Number.isFinite(n) && n > 0 ? n : durationDraft;
                    void handleDurationChange(nextMins);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.currentTarget.blur();
                    }
                  }}
                  aria-label="Custom duration in minutes"
                  className="w-14 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[11px] outline-none"
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {liveSpace.timerRunning && (
              <div className="flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5">
                {FUNNY_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    disabled={sendingEmoji}
                    onClick={() => void handleSendEmoji(emoji)}
                    className="rounded px-1 py-0.5 text-sm leading-none transition hover:scale-125 hover:bg-[var(--surface-subtle)]"
                    title="Send funny emoji to room"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}

            {liveSpace.problem && !liveSpace.startedAt ? (
              liveSpace.isOwner ? (
                <button
                  type="button"
                  onClick={() => void handleStartTimer()}
                  disabled={startingTimer}
                  className="ed-btn-accent inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium"
                >
                  <Play className="h-3 w-3" />
                  Start ({durationDraft}m)
                </button>
              ) : (
                <span className="font-mono text-xs text-[var(--text-muted)]">
                  Waiting for host · {liveSpace.durationMinutes}m
                </span>
              )
            ) : liveSpace.timerRunning ? (
              <div className="inline-flex items-center gap-2 rounded-md border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-[var(--accent)]">
                <Clock className="h-3 w-3" />
                <span>{formatClock(liveSpace.remainingSeconds)} left</span>
                {liveSpace.isOwner && (
                  <button
                    type="button"
                    onClick={() => void handleResetTimer()}
                    title="Reset timer"
                    className="text-[var(--text-muted)] hover:text-[var(--text)]"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                )}
              </div>
            ) : liveSpace.timerEnded ? (
              <div className="inline-flex items-center gap-2 rounded-md border border-[var(--success)]/40 bg-[var(--success-soft)] px-2.5 py-1 font-mono text-xs font-medium text-[var(--success)]">
                <span>
                  {liveSpace.codesRevealed ? "Time's up · Codes unlocked" : "Time's up · Unlocking codes…"}
                </span>
                {liveSpace.isOwner && (
                  <button
                    type="button"
                    onClick={() => void handleResetTimer()}
                    title="Reset round"
                    className="text-[var(--text-muted)] hover:text-[var(--text)]"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                )}
              </div>
            ) : null}
          </div>
        </div>

        {error && (
          <div className="border-t border-[var(--danger)]/30 bg-[var(--danger-soft)] px-4 py-1.5 text-xs text-[var(--danger)]">
            {error}
          </div>
        )}

        {liveSpace.problem && (
          <div className="flex border-t border-[var(--border)] px-2 lg:hidden">
            {(["problem", "code", "dock"] as MobileTab[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setMobileTab(t)}
                className={`flex-1 py-2 text-xs font-medium ${
                  mobileTab === t ? "border-b-2 border-[var(--accent)] text-[var(--accent)]" : "text-[var(--text-muted)]"
                }`}
              >
                {t === "problem" ? "Problem" : t === "code" ? "Code" : "Tests & AI"}
              </button>
            ))}
          </div>
        )}
      </header>

      {!liveSpace.problem ? (
        <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-5 py-12">
          <div className="ed-card rounded-2xl p-7 text-center">
            <p className="font-mono text-xs uppercase tracking-[0.16em] text-[var(--text-muted)]">
              Space ID · {liveSpace.code}
            </p>
            <h2 className="mt-2 text-2xl font-semibold">
              {liveSpace.isOwner ? "Pick a Codeforces problem to start" : "Waiting for host to load a problem"}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
              Share <span className="font-mono font-medium text-[var(--text)]">{liveSpace.code}</span> with up to {liveSpace.maxMembers - 1} friends. Once the host loads a problem and starts the {liveSpace.durationMinutes}-minute clock, everyone solves on the same synced timer.
            </p>
            {liveSpace.isOwner && (
              <form onSubmit={handleLoadProblem} className="mt-5 flex gap-2">
                <input
                  type="text"
                  value={problemInput}
                  onChange={(e) => setProblemInput(e.target.value)}
                  placeholder="e.g. 1750C, 1900A, 112B"
                  autoFocus
                  className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2.5 font-mono text-sm outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="submit"
                  disabled={loadingProblem || !problemInput.trim()}
                  className="ed-btn-accent rounded-xl px-5 py-2.5 text-sm font-medium disabled:opacity-50"
                >
                  {loadingProblem ? "Loading…" : "Load"}
                </button>
              </form>
            )}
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
                  <h2 className="text-sm font-semibold">Paste statement for {liveSpace.problem.key}</h2>
                  <button
                    type="button"
                    onClick={() => setEditingStatement(false)}
                    className="rounded-md border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--text-muted)]"
                  >
                    Cancel
                  </button>
                </div>
                <textarea
                  value={statementDraft}
                  onChange={(e) => {
                    statementDirtyRef.current = true;
                    setStatementDraft(e.target.value);
                  }}
                  rows={10}
                  autoFocus
                  className="min-h-0 flex-1 resize-none rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4 font-mono text-xs outline-none focus:border-[var(--accent)]"
                />
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={savingStatement || !statementDraft.trim()}
                    onClick={() => void handleSaveStatement({ extractSamples: true, refreshEditorial: true })}
                    className="ed-btn-accent rounded-lg px-4 py-1.5 text-xs font-medium disabled:opacity-50"
                  >
                    {savingStatement ? "Saving…" : "Format & extract samples"}
                  </button>
                </div>
              </div>
            ) : (
              <CodeforcesStatement
                contestId={liveSpace.problem.contestId}
                problemIndex={liveSpace.problem.index}
                problemName={liveSpace.problem.name}
                rating={liveSpace.problem.rating}
                url={liveSpace.problem.url}
                tags={liveSpace.problem.tags}
                tagsVisible={liveSpace.problem.tagsVisible}
                pastedStatement={liveSpace.problem.pastedStatement}
                structuredStatement={liveSpace.problem.structuredStatement ?? null}
                editorialStatus={liveSpace.editorialStatus}
                editorialHasStatement={Boolean(
                  liveSpace.editorialHasStatement || liveSpace.problem.structuredStatement
                )}
                editorialSource={liveSpace.editorialSource}
                fontSize={fontSize}
                onFontSizeChange={setFontSize}
                onEditClick={() => setEditingStatement(true)}
                onRetryNotes={() => void handleSaveStatement({ extractSamples: false, refreshEditorial: true })}
                onRunExample={handleRunExample}
              />
            )}
          </section>

          <div
            role="separator"
            aria-orientation="vertical"
            onMouseDown={() => setDragging("vertical")}
            onDoubleClick={() => setSplitPct(50)}
            className="hidden w-2 shrink-0 cursor-col-resize items-center justify-center border-r border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--accent-soft)] lg:flex"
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
                    <AlignLeft className="h-3 w-3" /> Beautify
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
                    onClick={() => void handleCopyText(cppCode, "code")}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs font-medium"
                  >
                    {copiedCode ? <Check className="h-3 w-3 text-[var(--success)]" /> : <Copy className="h-3 w-3" />}
                    {copiedCode ? "Copied" : "Copy"}
                  </button>
                  <a
                    href={liveSpace.problem.url}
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
              onMouseDown={() => setDragging("horizontal")}
              onDoubleClick={() => setEditorPct(60)}
              className="hidden h-2 shrink-0 cursor-row-resize items-center justify-center border-y border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--accent-soft)] lg:flex"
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
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${
                      dockTab === "tests"
                        ? "border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                        : "text-[var(--text-muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    <FlaskConical className="h-3.5 w-3.5" />
                    Tests ({testCases.length})
                    {runResult && (
                      <span
                        className={`font-mono text-[10px] ${
                          runResult.allPassed ? "text-[var(--success)]" : runResult.compileError ? "text-[var(--danger)]" : "text-[var(--warn)]"
                        }`}
                      >
                        {runResult.compileError ? "CE" : runResult.gradedCount > 0 ? `${runResult.passedCount}/${runResult.gradedCount}` : "ran"}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDockTab("ai")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${
                      dockTab === "ai"
                        ? "border border-[var(--border)] bg-[var(--surface)] text-[var(--accent)]"
                        : "text-[var(--text-muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    <Lightbulb className="h-3.5 w-3.5" />
                    Sarvam AI
                  </button>
                  <button
                    type="button"
                    onClick={() => setDockTab("codes")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${
                      dockTab === "codes"
                        ? "border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                        : "text-[var(--text-muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    {liveSpace.codesRevealed ? <Code2 className="h-3.5 w-3.5 text-[var(--success)]" /> : <Lock className="h-3.5 w-3.5" />}
                    Codes
                  </button>
                </div>

                {dockTab === "tests" && (
                  <button
                    type="button"
                    disabled={testCases.length >= 10}
                    onClick={() =>
                      persistTestCases([
                        ...testCases,
                        { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, input: "", expected: "" },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px] font-medium disabled:opacity-50"
                  >
                    <Plus className="h-3 w-3" /> Add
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
                                    r.passed === true ? "text-[var(--success)]" : r.passed === false || !r.ok ? "text-[var(--danger)]" : "text-[var(--text-muted)]"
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
                                onClick={() => persistTestCases(testCases.filter((item) => item.id !== tc.id))}
                                className="text-[var(--text-muted)] hover:text-[var(--danger)]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                          <div className="grid gap-2 sm:grid-cols-2">
                            <textarea
                              value={tc.input}
                              onChange={(e) =>
                                persistTestCases(
                                  testCases.map((item) => (item.id === tc.id ? { ...item, input: e.target.value } : item))
                                )
                              }
                              placeholder="Input"
                              rows={2}
                              className="w-full rounded border border-[var(--border)] bg-[var(--surface)] p-2 font-mono text-xs outline-none focus:border-[var(--accent)]"
                            />
                            <textarea
                              value={tc.expected}
                              onChange={(e) =>
                                persistTestCases(
                                  testCases.map((item) => (item.id === tc.id ? { ...item, expected: e.target.value } : item))
                                )
                              }
                              placeholder="Expected output"
                              rows={2}
                              className="w-full rounded border border-[var(--border)] bg-[var(--surface)] p-2 font-mono text-xs outline-none focus:border-[var(--accent)]"
                            />
                          </div>
                          {r && (r.stdout || r.stderr) && (
                            <div className="mt-2 space-y-1 font-mono text-[11px]">
                              {r.stdout && (
                                <pre className="overflow-x-auto rounded border border-[var(--border)] bg-[var(--surface)] p-2">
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
              ) : dockTab === "ai" ? (
                <div className="relative min-h-0 flex-1 overflow-hidden">
                  <SpaceHelpDrawer
                    space={liveSpace}
                    currentCode={cppCode}
                    onSpaceRefresh={() => fetchSpace(true)}
                  />
                </div>
              ) : !liveSpace.codesRevealed ? (
                <div className="flex flex-1 items-center justify-center p-6 text-center">
                  <div className="max-w-sm rounded-xl border border-dashed border-[var(--border-strong)] p-5 text-sm">
                    <Lock className="mx-auto mb-2 h-5 w-5 text-[var(--text-muted)]" />
                    <p className="font-medium">Other members&apos; code is hidden</p>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      {liveSpace.timerRunning
                        ? `Unlocks automatically in ${formatClock(liveSpace.remainingSeconds)} (read-only view).`
                        : "Start the timer first. When time runs out, everyone can view each other's C++ code."}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex min-h-0 flex-1 flex-col">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-3 py-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {liveSpace.members.map((m) => (
                        <button
                          key={m.userId}
                          type="button"
                          onClick={() => setViewingUserId(m.userId)}
                          className={`rounded-md border px-2.5 py-1 font-mono text-[11px] ${
                            viewedMember?.userId === m.userId
                              ? "border-[var(--accent)] bg-[var(--accent-soft)] font-medium text-[var(--accent)]"
                              : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-muted)]"
                          }`}
                        >
                          {m.handle}
                          {m.isSelf ? " (you)" : ""}
                          {m.totalCases > 0 ? ` · ${m.passedCount}/${m.totalCases}` : ""}
                        </button>
                      ))}
                    </div>
                    {viewedMember?.code && (
                      <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                        Read-only
                      </span>
                    )}
                  </div>
                  <div className="relative min-h-0 flex-1 overflow-hidden">
                    <MonacoEditor
                      height="100%"
                      language="cpp"
                      theme={isLight ? "vs" : "vs-dark"}
                      value={viewedMember?.code ?? ""}
                      options={{
                        readOnly: true,
                        domReadOnly: true,
                        minimap: { enabled: false },
                        fontSize: 13,
                        fontFamily: "var(--font-jetbrains-mono), monospace",
                        scrollBeyondLastLine: false,
                        automaticLayout: true,
                        padding: { top: 10, bottom: 10 },
                      }}
                    />
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlignLeft,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  Columns2,
  Copy,
  Crown,
  ExternalLink,
  Flag,
  FlaskConical,
  GripHorizontal,
  GripVertical,
  Loader2,
  Moon,
  Play,
  Plus,
  Send,
  Sun,
  Trash2,
  Trophy,
  Users,
  X,
} from "lucide-react";
import {
  FCP_DARK_THEME,
  FCP_LIGHT_THEME,
  registerFcpMonacoThemes,
} from "@/components/Editor/fcpMonacoTheme";
import { FcpIcon, FcpLogo } from "@/components/Nav";
import { CodeforcesStatement, type ParsedCfExample } from "@/components/Solo/CodeforcesStatement";
import { useTheme } from "@/components/ThemeContext";
import { formatCppCode } from "@/lib/format-cpp";
import {
  CONTEST_DURATION_PRESETS,
  contestDraftStorageKey,
  DEFAULT_CPP_TEMPLATE,
  DISPLAY_NAME_STORAGE_KEY,
  formatClock,
  formatSolveTime,
  MAX_CONTEST_DURATION_MINUTES,
  MAX_CONTEST_PROBLEMS,
  MIN_CONTEST_DURATION_MINUTES,
  MIN_CONTEST_PROBLEMS,
  sortContestMembers,
  type ContestProblem,
  type ContestPublicMember,
  type ContestRunResponse,
  type ContestTestCase,
  type ContestView,
} from "./contestTypes";

const MonacoEditor = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center font-mono text-xs text-[var(--text-muted)]">
      Loading C++ editor…
    </div>
  ),
});

type MobileTab = "problem" | "code" | "tests";
type EndedView = "standings" | "problems";
type SaveState = "idle" | "saving" | "saved" | "error";

interface ViewerTarget {
  userId: string;
  handle: string;
  problemKey: string;
  problemLabel: string;
  problemName: string;
}

const LAYOUT_KEY = "fcp-contest-layout-v1";
const TEST_CASE_LIMIT = 10;

function makeCaseId(): string {
  return `tc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function readStoredDraft(contestCode: string, problemKey: string): string | null {
  try {
    return window.localStorage.getItem(contestDraftStorageKey(contestCode, problemKey));
  } catch {
    return null;
  }
}

function writeStoredDraft(contestCode: string, problemKey: string, value: string): void {
  try {
    window.localStorage.setItem(contestDraftStorageKey(contestCode, problemKey), value);
  } catch {
    return;
  }
}

function seedTestCases(problem: ContestProblem): ContestTestCase[] {
  if (Array.isArray(problem.testCases) && problem.testCases.length > 0) {
    return problem.testCases.map((tc) => ({
      id: tc.id || makeCaseId(),
      input: tc.input ?? "",
      expected: tc.expected ?? "",
    }));
  }
  const examples = problem.structuredStatement?.examples ?? [];
  if (examples.length > 0) {
    return examples.slice(0, TEST_CASE_LIMIT).map((ex, idx) => ({
      id: `ex-${problem.key}-${idx}`,
      input: ex.input ?? "",
      expected: ex.output ?? "",
    }));
  }
  return [{ id: `blank-${problem.key}`, input: "", expected: "" }];
}

export function ContestRoom({ code }: { code: string }) {
  const router = useRouter();
  const { isLight, toggleTheme } = useTheme();
  const [contest, setContest] = useState<ContestView | null>(null);
  const [loading, setLoading] = useState(true);
  const [erased, setErased] = useState(false);
  const [needsJoin, setNeedsJoin] = useState(false);
  const [joinMeta, setJoinMeta] = useState<{
    contestName?: string;
    memberCount?: number;
    maxMembers?: number;
  }>({});
  const [joinName, setJoinName] = useState("");
  const [joining, setJoining] = useState(false);
  const [activeKey, setActiveKey] = useState<string>("");
  const [currentCode, setCurrentCode] = useState(DEFAULT_CPP_TEMPLATE);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [actionError, setActionError] = useState<string | null>(null);
  const [connError, setConnError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [addProblemInput, setAddProblemInput] = useState("");
  const [addingProblem, setAddingProblem] = useState(false);
  const [removingKey, setRemovingKey] = useState<string | null>(null);
  const [durationDraft, setDurationDraft] = useState(120);
  const [durationText, setDurationText] = useState("120");
  const [savingDuration, setSavingDuration] = useState(false);
  const [starting, setStarting] = useState(false);
  const [ending, setEnding] = useState(false);
  const [closing, setClosing] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [standingsOpen, setStandingsOpen] = useState(false);
  const [endedView, setEndedView] = useState<EndedView>("standings");
  const [viewerTarget, setViewerTarget] = useState<ViewerTarget | null>(null);
  const [endedSelectedUserId, setEndedSelectedUserId] = useState<string>("");
  const [editingStatement, setEditingStatement] = useState(false);
  const [statementDraft, setStatementDraft] = useState("");
  const [savingStatement, setSavingStatement] = useState(false);
  const [testCasesByKey, setTestCasesByKey] = useState<Record<string, ContestTestCase[]>>({});
  const [runResultsByKey, setRunResultsByKey] = useState<Record<string, ContestRunResponse>>({});
  const [runErrorByKey, setRunErrorByKey] = useState<Record<string, string>>({});
  const [running, setRunning] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [dockOpen, setDockOpen] = useState(true);
  const [splitPct, setSplitPct] = useState(50);
  const [editorPct, setEditorPct] = useState(60);
  const [fontSize, setFontSize] = useState(15);
  const [mobileTab, setMobileTab] = useState<MobileTab>("problem");
  const [dragging, setDragging] = useState<"vertical" | "horizontal" | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedViewer, setCopiedViewer] = useState(false);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [nowTick, setNowTick] = useState(Date.now());

  const containerRef = useRef<HTMLDivElement | null>(null);
  const rightPaneRef = useRef<HTMLDivElement | null>(null);
  const revRef = useRef<number | null>(null);
  const erasedRef = useRef(false);
  const draftsRef = useRef<Record<string, string>>({});
  const dirtyKeysRef = useRef<Set<string>>(new Set());
  const activeKeyRef = useRef<string>("");
  const testInitKeysRef = useRef<Set<string>>(new Set());
  const durationEditingRef = useRef(false);
  const endRefreshSentRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const confirmEndTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const confirmCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const runTestsRef = useRef<() => void>(() => undefined);
  const beautifyRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    try {
      const savedName = window.localStorage.getItem(DISPLAY_NAME_STORAGE_KEY);
      if (savedName) setJoinName(savedName);
      const rawLayout = window.localStorage.getItem(LAYOUT_KEY);
      if (rawLayout) {
        const parsed = JSON.parse(rawLayout) as {
          splitPct?: number;
          editorPct?: number;
          fontSize?: number;
          dockOpen?: boolean;
        };
        if (typeof parsed.splitPct === "number") {
          setSplitPct(Math.min(75, Math.max(25, parsed.splitPct)));
        }
        if (typeof parsed.editorPct === "number") {
          setEditorPct(Math.min(78, Math.max(30, parsed.editorPct)));
        }
        if (typeof parsed.fontSize === "number") {
          setFontSize(Math.min(20, Math.max(12, parsed.fontSize)));
        }
        if (typeof parsed.dockOpen === "boolean") {
          setDockOpen(parsed.dockOpen);
        }
      }
    } catch {
      return;
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        LAYOUT_KEY,
        JSON.stringify({ splitPct, editorPct, fontSize, dockOpen })
      );
    } catch {
      return;
    }
  }, [dockOpen, editorPct, fontSize, splitPct]);

  useEffect(() => {
    const tick = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: PointerEvent) => {
      if (dragging === "vertical" && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        if (rect.width > 0) {
          const pct = ((e.clientX - rect.left) / rect.width) * 100;
          setSplitPct(Math.min(75, Math.max(25, Math.round(pct * 10) / 10)));
        }
      } else if (dragging === "horizontal" && rightPaneRef.current) {
        const rect = rightPaneRef.current.getBoundingClientRect();
        if (rect.height > 0) {
          const pct = ((e.clientY - rect.top) / rect.height) * 100;
          setEditorPct(Math.min(78, Math.max(30, Math.round(pct * 10) / 10)));
        }
      }
    };
    const onUp = () => setDragging(null);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [dragging]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        const target = e.target as HTMLElement | null;
        if (target?.tagName === "TEXTAREA" && target.dataset.fcpContestTest === "true") {
          e.preventDefault();
          runTestsRef.current();
        }
      } else if (e.key === "Escape") {
        setStandingsOpen(false);
        setViewerTarget(null);
        setEditingStatement(false);
        setConfirmEnd(false);
        setConfirmClose(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      if (confirmEndTimerRef.current) clearTimeout(confirmEndTimerRef.current);
      if (confirmCloseTimerRef.current) clearTimeout(confirmCloseTimerRef.current);
      for (const t of copyTimersRef.current) clearTimeout(t);
    };
  }, []);

  const flashCopied = (which: "id" | "invite" | "code" | "viewer") => {
    if (which === "id") {
      setCopiedId(true);
      copyTimersRef.current.push(setTimeout(() => setCopiedId(false), 1600));
    } else if (which === "invite") {
      setCopiedInvite(true);
      copyTimersRef.current.push(setTimeout(() => setCopiedInvite(false), 1600));
    } else if (which === "code") {
      setCopiedCode(true);
      copyTimersRef.current.push(setTimeout(() => setCopiedCode(false), 1600));
    } else {
      setCopiedViewer(true);
      copyTimersRef.current.push(setTimeout(() => setCopiedViewer(false), 1600));
    }
  };

  const copyText = async (text: string, which: "id" | "invite" | "code" | "viewer") => {
    try {
      await navigator.clipboard.writeText(text);
      flashCopied(which);
    } catch {
      setActionError("Could not copy to clipboard.");
    }
  };

  const flushDraftSave = useCallback(
    async (problemKey?: string) => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (erasedRef.current) return;
      const targetKey = problemKey || activeKeyRef.current;
      if (!targetKey || !dirtyKeysRef.current.has(targetKey)) return;
      dirtyKeysRef.current.delete(targetKey);
      const draft = draftsRef.current[targetKey] ?? DEFAULT_CPP_TEMPLATE;
      setSaveState("saving");
      try {
        const res = await fetch(`/api/contests/${code}/code`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ problemKey: targetKey, code: draft }),
        });
        if (!res.ok) {
          dirtyKeysRef.current.add(targetKey);
          setSaveState("error");
          return;
        }
        setSaveState("saved");
      } catch {
        dirtyKeysRef.current.add(targetKey);
        setSaveState("error");
      }
    },
    [code]
  );

  useEffect(() => {
    const flushKeepalive = () => {
      if (erasedRef.current) return;
      const keys = Array.from(dirtyKeysRef.current);
      if (keys.length === 0) return;
      dirtyKeysRef.current.clear();
      for (const k of keys) {
        const draft = draftsRef.current[k];
        if (typeof draft !== "string") continue;
        try {
          void fetch(`/api/contests/${code}/code`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            keepalive: true,
            body: JSON.stringify({ problemKey: k, code: draft }),
          });
        } catch {
          continue;
        }
      }
    };
    window.addEventListener("pagehide", flushKeepalive);
    window.addEventListener("beforeunload", flushKeepalive);
    return () => {
      window.removeEventListener("pagehide", flushKeepalive);
      window.removeEventListener("beforeunload", flushKeepalive);
    };
  }, [code]);

  const applyContestSnapshot = useCallback(
    (next: ContestView) => {
      revRef.current = next.revision;
      erasedRef.current = false;
      setErased(false);
      setNeedsJoin(false);
      setConnError(null);
      if (next.phase === "ended") {
        endRefreshSentRef.current = true;
      }

      const serverMs = Date.parse(next.serverNow);
      if (Number.isFinite(serverMs)) {
        setClockOffsetMs(serverMs - Date.now());
      }

      for (const problem of next.problems) {
        if (!(problem.key in draftsRef.current)) {
          const localDraft = readStoredDraft(next.code, problem.key);
          const serverDraft = next.myDrafts?.[problem.key];
          const submittedCode = next.mySubmissions?.[problem.key]?.code;
          const seeded =
            localDraft !== null && localDraft.length > 0
              ? localDraft
              : typeof serverDraft === "string" && serverDraft.length > 0
                ? serverDraft
                : typeof submittedCode === "string" && submittedCode.length > 0
                  ? submittedCode
                  : DEFAULT_CPP_TEMPLATE;
          draftsRef.current[problem.key] = seeded;
        }
      }

      setTestCasesByKey((prev) => {
        let changed = false;
        const copy: Record<string, ContestTestCase[]> = { ...prev };
        for (const problem of next.problems) {
          if (!testInitKeysRef.current.has(problem.key)) {
            testInitKeysRef.current.add(problem.key);
            copy[problem.key] = seedTestCases(problem);
            changed = true;
          }
        }
        return changed ? copy : prev;
      });

      const currentActiveValid = next.problems.some((p) => p.key === activeKeyRef.current);
      const nextActiveKey = currentActiveValid
        ? activeKeyRef.current
        : next.problems[0]?.key ?? "";
      if (nextActiveKey !== activeKeyRef.current) {
        activeKeyRef.current = nextActiveKey;
        setActiveKey(nextActiveKey);
        if (nextActiveKey) {
          setCurrentCode(draftsRef.current[nextActiveKey] ?? DEFAULT_CPP_TEMPLATE);
        }
      } else if (nextActiveKey && !dirtyKeysRef.current.has(nextActiveKey)) {
        setCurrentCode(draftsRef.current[nextActiveKey] ?? DEFAULT_CPP_TEMPLATE);
      }

      setDurationDraft(next.durationMinutes);
      if (!durationEditingRef.current) {
        setDurationText(String(next.durationMinutes));
      }
      setEndedSelectedUserId((prev) =>
        prev && next.members.some((m) => m.userId === prev) ? prev : next.myUserId
      );
      setContest(next);
    },
    []
  );

  const clearLocalContestDrafts = useCallback(() => {
    try {
      const prefix = `fcp-contest-draft-${code}-`;
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith(prefix)) keysToRemove.push(k);
      }
      for (const k of keysToRemove) {
        window.localStorage.removeItem(k);
      }
    } catch {
      return;
    }
  }, [code]);

  const fetchContest = useCallback(
    async (force: boolean = false) => {
      if (erasedRef.current) return;
      try {
        const params = new URLSearchParams();
        if (!force && revRef.current !== null) params.set("rev", String(revRef.current));
        if (typeof document !== "undefined" && document.hidden) params.set("bg", "1");
        const qs = params.toString();
        const query = qs ? `?${qs}` : "";
        const res = await fetch(`/api/contests/${code}${query}`, { cache: "no-store" });
        if (res.status === 404) {
          erasedRef.current = true;
          clearLocalContestDrafts();
          setErased(true);
          setNeedsJoin(false);
          setLoading(false);
          return;
        }
        const data = (await res.json().catch(() => ({}))) as {
          contest?: ContestView;
          unchanged?: boolean;
          revision?: number;
          needsJoin?: boolean;
          contestName?: string;
          name?: string;
          memberCount?: number;
          maxMembers?: number;
          error?: string;
        };
        if (res.status === 403 || data.needsJoin) {
          setNeedsJoin(true);
          setConnError(null);
          setJoinMeta({
            contestName: data.contestName || data.name,
            memberCount: data.memberCount,
            maxMembers: data.maxMembers,
          });
          setLoading(false);
          return;
        }
        if (!res.ok) {
          setConnError(data.error || "Could not refresh contest state.");
          return;
        }
        if (data.unchanged) {
          if (typeof data.revision === "number") {
            revRef.current = data.revision;
          }
          setConnError(null);
          return;
        }
        if (data.contest) {
          applyContestSnapshot(data.contest);
        }
      } catch {
        setConnError("Connection interrupted — retrying automatically.");
      } finally {
        setLoading(false);
      }
    },
    [applyContestSnapshot, clearLocalContestDrafts, code]
  );

  useEffect(() => {
    void fetchContest(true);
  }, [fetchContest]);

  const hasContest = Boolean(contest);
  const contestPhase = contest?.phase ?? null;
  useEffect(() => {
    if (!hasContest || needsJoin || erased) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (!active || erasedRef.current) return;
      const delay = document.hidden ? 30_000 : contestPhase === "ended" ? 15_000 : 3_000;
      timer = setTimeout(async () => {
        try {
          await fetchContest(false);
        } finally {
          schedule();
        }
      }, delay);
    };
    const onVisibility = () => {
      if (!document.hidden && active && !erasedRef.current) {
        if (timer) clearTimeout(timer);
        void fetchContest(false).finally(schedule);
      }
    };
    schedule();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [contestPhase, erased, fetchContest, hasContest, needsJoin]);

  const syncedNowMs = nowTick + clockOffsetMs;
  const liveRemainingSeconds = useMemo(() => {
    if (!contest) return 0;
    if (contest.phase === "ended") return 0;
    if (contest.phase === "lobby") return contest.durationMinutes * 60;
    if (contest.endsAt) {
      const endMs = Date.parse(contest.endsAt);
      if (Number.isFinite(endMs)) {
        return Math.max(0, Math.ceil((endMs - syncedNowMs) / 1000));
      }
    }
    return contest.remainingSeconds;
  }, [contest, syncedNowMs]);

  useEffect(() => {
    if (
      contest?.phase === "running" &&
      liveRemainingSeconds === 0 &&
      !endRefreshSentRef.current &&
      !erased
    ) {
      endRefreshSentRef.current = true;
      void flushDraftSave().then(() => fetchContest(true));
    }
  }, [contest?.phase, erased, fetchContest, flushDraftSave, liveRemainingSeconds]);

  const handleJoinInline = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = joinName.trim();
    if (!cleanName) {
      setActionError("Enter a temporary name to join this contest.");
      document.getElementById("contest-join-inline-name")?.focus();
      return;
    }
    setJoining(true);
    setActionError(null);
    try {
      window.localStorage.setItem(DISPLAY_NAME_STORAGE_KEY, cleanName);
    } catch {
      void 0;
    }
    try {
      const res = await fetch("/api/contests/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, displayName: cleanName }),
      });
      if (res.status === 404) {
        erasedRef.current = true;
        setErased(true);
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        contest?: ContestView;
        error?: string;
      };
      if (!res.ok || !data.contest) {
        setActionError(data.error || "Could not join contest.");
        return;
      }
      applyContestSnapshot(data.contest);
    } catch {
      setActionError("Network error while joining contest.");
    } finally {
      setJoining(false);
    }
  };

  const handleSelectProblem = (nextKey: string) => {
    if (nextKey === activeKeyRef.current) return;
    const prevKey = activeKeyRef.current;
    if (prevKey && dirtyKeysRef.current.has(prevKey)) {
      void flushDraftSave(prevKey);
    }
    activeKeyRef.current = nextKey;
    setActiveKey(nextKey);
    const nextDraft = draftsRef.current[nextKey] ?? readStoredDraft(code, nextKey) ?? DEFAULT_CPP_TEMPLATE;
    draftsRef.current[nextKey] = nextDraft;
    setCurrentCode(nextDraft);
    setSaveState("idle");
    setEditingStatement(false);
  };

  const handleCodeChange = (nextCode: string) => {
    const key = activeKeyRef.current;
    if (!key) return;
    setCurrentCode(nextCode);
    draftsRef.current[key] = nextCode;
    writeStoredDraft(code, key, nextCode);
    dirtyKeysRef.current.add(key);
    setSaveState("saving");
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      void flushDraftSave(key);
    }, 800);
  };

  const handleBeautify = () => {
    if (contest?.phase !== "running") return;
    handleCodeChange(formatCppCode(currentCode, 4));
  };

  beautifyRef.current = handleBeautify;

  const handleAddProblem = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = addProblemInput.trim();
    if (!cleaned || addingProblem) return;
    setAddingProblem(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/contests/${code}/problems`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: cleaned }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        contest?: ContestView;
        error?: string;
      };
      if (!res.ok || !data.contest) {
        setActionError(data.error || "Could not add problem.");
        return;
      }
      setAddProblemInput("");
      applyContestSnapshot(data.contest);
    } catch {
      setActionError("Network error while adding problem.");
    } finally {
      setAddingProblem(false);
    }
  };

  const handleRemoveProblem = async (problemKey: string) => {
    if (removingKey) return;
    setRemovingKey(problemKey);
    setActionError(null);
    try {
      const res = await fetch(`/api/contests/${code}/problems`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: problemKey }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        contest?: ContestView;
        error?: string;
      };
      if (!res.ok || !data.contest) {
        setActionError(data.error || "Could not remove problem.");
        return;
      }
      applyContestSnapshot(data.contest);
    } catch {
      setActionError("Network error while removing problem.");
    } finally {
      setRemovingKey(null);
    }
  };

  const handleDurationChange = async (mins: number) => {
    const clamped = Math.max(
      MIN_CONTEST_DURATION_MINUTES,
      Math.min(MAX_CONTEST_DURATION_MINUTES, Math.round(mins))
    );
    setDurationDraft(clamped);
    setDurationText(String(clamped));
    setSavingDuration(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/contests/${code}/duration`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ durationMinutes: clamped }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        contest?: ContestView;
        error?: string;
      };
      if (!res.ok || !data.contest) {
        setActionError(data.error || "Could not update duration.");
        return;
      }
      applyContestSnapshot(data.contest);
    } catch {
      setActionError("Network error while updating duration.");
    } finally {
      setSavingDuration(false);
    }
  };

  const handleStartContest = async () => {
    setStarting(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/contests/${code}/start`, { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as {
        contest?: ContestView;
        error?: string;
      };
      if (!res.ok || !data.contest) {
        setActionError(data.error || "Could not start contest.");
        return;
      }
      endRefreshSentRef.current = false;
      applyContestSnapshot(data.contest);
    } catch {
      setActionError("Network error while starting contest.");
    } finally {
      setStarting(false);
    }
  };

  const handleEndContest = async () => {
    if (!confirmEnd) {
      setConfirmEnd(true);
      if (confirmEndTimerRef.current) clearTimeout(confirmEndTimerRef.current);
      confirmEndTimerRef.current = setTimeout(() => setConfirmEnd(false), 5000);
      return;
    }
    setConfirmEnd(false);
    setEnding(true);
    setActionError(null);
    try {
      await flushDraftSave();
      const res = await fetch(`/api/contests/${code}/end`, { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as {
        contest?: ContestView;
        error?: string;
      };
      if (!res.ok || !data.contest) {
        setActionError(data.error || "Could not end contest.");
        return;
      }
      applyContestSnapshot(data.contest);
    } catch {
      setActionError("Network error while ending contest.");
    } finally {
      setEnding(false);
    }
  };

  const handleCloseErase = async () => {
    if (!confirmClose) {
      setConfirmClose(true);
      if (confirmCloseTimerRef.current) clearTimeout(confirmCloseTimerRef.current);
      confirmCloseTimerRef.current = setTimeout(() => setConfirmClose(false), 5000);
      return;
    }
    setConfirmClose(false);
    setClosing(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/contests/${code}/close`, { method: "POST" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setActionError(data.error || "Could not close contest.");
        return;
      }
      erasedRef.current = true;
      try {
        for (const problem of contest?.problems ?? []) {
          window.localStorage.removeItem(contestDraftStorageKey(code, problem.key));
        }
      } catch {
        void 0;
      }
      router.push("/contests");
    } catch {
      setActionError("Network error while closing contest.");
    } finally {
      setClosing(false);
    }
  };

  const handleLeaveContest = async () => {
    setLeaving(true);
    setActionError(null);
    try {
      await flushDraftSave();
      await fetch(`/api/contests/${code}/leave`, { method: "POST" }).catch(() => undefined);
      router.push("/contests");
    } finally {
      setLeaving(false);
    }
  };

  const handleSaveStatement = async (e: React.FormEvent) => {
    e.preventDefault();
    const key = activeKeyRef.current;
    if (!key || savingStatement) return;
    setSavingStatement(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/contests/${code}/statement`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ problemKey: key, pastedStatement: statementDraft }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        contest?: ContestView;
        error?: string;
      };
      if (!res.ok || !data.contest) {
        setActionError(data.error || "Could not save statement.");
        return;
      }
      setEditingStatement(false);
      testInitKeysRef.current.delete(key);
      applyContestSnapshot(data.contest);
      setNotice("Statement updated.");
    } catch {
      setActionError("Network error while saving statement.");
    } finally {
      setSavingStatement(false);
    }
  };

  const updateActiveTestCases = (key: string, nextCases: ContestTestCase[]) => {
    setTestCasesByKey((prev) => ({ ...prev, [key]: nextCases }));
  };

  const handleRunTests = async (overrideCases?: ContestTestCase[]) => {
    const key = activeKeyRef.current;
    if (!key || running || erasedRef.current) return;
    const casesToRun = overrideCases ?? testCasesByKey[key] ?? [];
    if (casesToRun.length === 0) return;
    setDockOpen(true);
    setMobileTab("tests");
    setRunning(true);
    setRunErrorByKey((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    try {
      await flushDraftSave(key);
      const res = await fetch(`/api/contests/${code}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          problemKey: key,
          code: draftsRef.current[key] ?? currentCode,
          testCases: casesToRun,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<ContestRunResponse> & {
        error?: string;
      };
      if (!res.ok || !Array.isArray(data.results)) {
        setRunErrorByKey((prev) => ({ ...prev, [key]: data.error || "Execution failed." }));
        return;
      }
      setRunResultsByKey((prev) => ({
        ...prev,
        [key]: {
          results: data.results ?? [],
          passedCount: data.passedCount ?? 0,
          gradedCount: data.gradedCount ?? 0,
          compileError: data.compileError ?? null,
          engine: data.engine ?? "GCC",
        },
      }));
      void fetchContest(true);
    } catch {
      setRunErrorByKey((prev) => ({ ...prev, [key]: "Network error while running tests." }));
    } finally {
      setRunning(false);
    }
  };

  runTestsRef.current = () => {
    void handleRunTests();
  };

  const handleRunExample = (example: ParsedCfExample) => {
    const key = activeKeyRef.current;
    if (!key) return;
    const existing = testCasesByKey[key] ?? [];
    const match = existing.find(
      (tc) =>
        tc.input.trim() === example.input.trim() && tc.expected.trim() === example.output.trim()
    );
    let nextCases: ContestTestCase[];
    if (match) {
      nextCases = existing;
    } else {
      const nonEmpty = existing.filter((tc) => tc.input.trim() || tc.expected.trim());
      nextCases = [
        { id: makeCaseId(), input: example.input, expected: example.output },
        ...nonEmpty,
      ].slice(0, TEST_CASE_LIMIT);
      updateActiveTestCases(key, nextCases);
    }
    setDockOpen(true);
    setMobileTab("tests");
    void handleRunTests(nextCases);
  };

  const handleCopyAndOpenCf = async (url: string) => {
    await copyText(currentCode, "code");
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleSubmitHere = async () => {
    const key = activeKeyRef.current;
    if (!key || submitting || erasedRef.current) return;
    setSubmitting(true);
    setActionError(null);
    setNotice(null);
    try {
      await flushDraftSave(key);
      const res = await fetch(`/api/contests/${code}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          problemKey: key,
          code: draftsRef.current[key] ?? currentCode,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        contest?: ContestView;
        error?: string;
      };
      if (!res.ok || !data.contest) {
        setActionError(data.error || "Could not record submission.");
        return;
      }
      applyContestSnapshot(data.contest);
      const label = data.contest.problems.find((p) => p.key === key)?.label ?? key;
      setNotice(`Saved submission snapshot for Problem ${label}.`);
    } catch {
      setActionError("Network error while submitting snapshot.");
    } finally {
      setSubmitting(false);
    }
  };

  const rankedMembers = useMemo(
    () => (contest ? sortContestMembers(contest.members) : []),
    [contest]
  );

  const activeProblem = useMemo(() => {
    if (!contest) return null;
    return contest.problems.find((p) => p.key === activeKey) ?? contest.problems[0] ?? null;
  }, [activeKey, contest]);

  const timerToneClass =
    liveRemainingSeconds < 120
      ? "border-[var(--danger)]/50 bg-[var(--danger-soft)] text-[var(--danger)]"
      : liveRemainingSeconds < 600
        ? "border-[var(--warn)]/50 bg-[var(--warn-soft)] text-[var(--warn)]"
        : "border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]";

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] text-sm text-[var(--text-muted)]">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-[var(--accent)]" />
        Opening contest {code}…
      </div>
    );
  }

  if (erased) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-5 text-[var(--text)]">
        <div className="ed-card w-full max-w-md rounded-2xl p-7 text-center">
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-[var(--text-muted)]">
            Contest · {code}
          </p>
          <h1 className="mt-3 font-serif text-2xl font-medium">Contest unavailable</h1>
          <p className="mt-3 text-sm leading-relaxed text-[var(--text-muted)]">
            This contest has been closed and erased by the host (or expired).
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            {currentCode !== DEFAULT_CPP_TEMPLATE && currentCode.trim().length > 0 && (
              <button
                type="button"
                onClick={() => void copyText(currentCode, "code")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2.5 text-sm font-medium text-[var(--text)]"
              >
                {copiedCode ? (
                  <Check className="h-4 w-4 text-[var(--success)]" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                {copiedCode ? "Draft copied" : "Copy last draft"}
              </button>
            )}
            <Link
              href="/contests"
              className="ed-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-medium"
            >
              <ArrowLeft className="h-4 w-4" /> Back to contests
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (needsJoin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-5 text-[var(--text)]">
        <form onSubmit={handleJoinInline} className="ed-card w-full max-w-md rounded-2xl p-6">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs uppercase tracking-[0.16em] text-[var(--text-muted)]">
              Contest ID · {code}
            </span>
            {joinMeta.memberCount !== undefined && (
              <span className="font-mono text-xs text-[var(--text-muted)]">
                {joinMeta.memberCount}/{joinMeta.maxMembers ?? 10}
              </span>
            )}
          </div>
          <h1 className="mt-2 font-serif text-2xl font-medium">
            {joinMeta.contestName ? `Join ${joinMeta.contestName}` : "Join this contest"}
          </h1>
          <p className="mt-1.5 text-sm text-[var(--text-muted)]">
            Choose a temporary name to join the standings and synced contest clock.
          </p>
          <label htmlFor="contest-join-inline-name" className="mt-4 flex items-center justify-between text-xs font-medium text-[var(--text-muted)]">
            <span>Temporary name</span>
            <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--accent)]">
              Required
            </span>
          </label>
          <input
            id="contest-join-inline-name"
            type="text"
            value={joinName}
            onChange={(e) => setJoinName(e.target.value)}
            maxLength={24}
            required
            placeholder="Your temporary name"
            autoFocus
            className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-sm text-[var(--text)] outline-none focus:border-[var(--accent)]"
          />
          {actionError && (
            <p
              role="alert"
              className="mt-3 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]"
            >
              {actionError}
            </p>
          )}
          <div className="mt-5 flex gap-2.5">
            <button
              type="submit"
              disabled={joining}
              className="ed-btn-accent flex-1 rounded-xl px-4 py-2.5 text-sm font-medium disabled:opacity-60"
            >
              {joining ? "Joining…" : "Enter contest"}
            </button>
            <Link
              href="/contests"
              className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2.5 text-sm text-[var(--text)]"
            >
              Back
            </Link>
          </div>
        </form>
      </div>
    );
  }

  if (!contest) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-5 text-[var(--text)]">
        <div className="ed-card max-w-md rounded-2xl p-6 text-center">
          <p className="text-sm font-medium">
            This contest has been closed and erased by the host (or expired).
          </p>
          <Link
            href="/contests"
            className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-[var(--accent)] hover:underline"
          >
            <ArrowLeft className="h-4 w-4" /> Back to contests
          </Link>
        </div>
      </div>
    );
  }

  const inviteUrl =
    typeof window !== "undefined" ? `${window.location.origin}/contests/${contest.code}` : "";

  const renderConfirmEraseButton = (label: string, compact: boolean = false) =>
    confirmClose ? (
      <div className="inline-flex items-center gap-1 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-2 py-1 text-xs">
        <button
          type="button"
          disabled={closing}
          onClick={() => void handleCloseErase()}
          className="ed-btn-danger rounded px-2 py-0.5 font-medium disabled:opacity-50"
        >
          {closing ? "Erasing…" : "Confirm erase?"}
        </button>
        <button
          type="button"
          onClick={() => setConfirmClose(false)}
          className="px-1 text-[var(--text-muted)] hover:text-[var(--text)]"
        >
          Cancel
        </button>
      </div>
    ) : (
      <button
        type="button"
        onClick={() => void handleCloseErase()}
        className={`inline-flex items-center gap-1.5 rounded-lg border border-[var(--danger)]/40 font-medium text-[var(--danger)] transition hover:bg-[var(--danger-soft)] ${
          compact ? "px-2 py-1 text-[11px]" : "px-3 py-2 text-xs"
        }`}
      >
        <Trash2 className="h-3.5 w-3.5" />
        {label}
      </button>
    );

  const renderConfirmEndButton = () =>
    confirmEnd ? (
      <div className="inline-flex items-center gap-1 rounded-lg border border-[var(--warn)]/40 bg-[var(--warn-soft)] px-2 py-1 text-xs">
        <button
          type="button"
          disabled={ending}
          onClick={() => void handleEndContest()}
          className="rounded bg-[var(--warn)] px-2 py-0.5 font-medium text-white disabled:opacity-50"
        >
          {ending ? "Ending…" : "End now?"}
        </button>
        <button
          type="button"
          onClick={() => setConfirmEnd(false)}
          className="px-1 text-[var(--text-muted)] hover:text-[var(--text)]"
        >
          Cancel
        </button>
      </div>
    ) : (
      <button
        type="button"
        onClick={() => void handleEndContest()}
        className="inline-flex items-center gap-1 rounded-lg border border-[var(--warn)]/45 bg-[var(--surface)] px-2 py-1 text-[11px] font-medium text-[var(--warn)] hover:bg-[var(--warn-soft)]"
      >
        <Flag className="h-3 w-3" /> End contest
      </button>
    );

  const renderStandingsTable = (allowCodeClick: boolean) => (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[600px] border-collapse text-left text-xs">
        <thead>
          <tr className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
            <th className="w-10 px-3 py-2.5 font-mono">#</th>
            <th className="px-3 py-2.5 font-medium">Contestant</th>
            <th className="w-16 px-3 py-2.5 text-center font-mono">Solved</th>
            <th className="w-24 px-3 py-2.5 text-center font-mono">Time</th>
            {contest.problems.map((p) => (
              <th key={p.key} className="min-w-[84px] px-2 py-2.5 text-center font-mono">
                <span className="font-semibold text-[var(--text)]">{p.label}</span>
                <span className="ml-1 text-[10px] font-normal text-[var(--text-soft)]">
                  {p.rating || ""}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border)]">
          {rankedMembers.map((m: ContestPublicMember, rankIdx: number) => (
            <tr
              key={m.userId}
              className={m.isMe ? "bg-[var(--accent-soft)]/35" : "hover:bg-[var(--surface-subtle)]/60"}
            >
              <td className="px-3 py-3 font-mono text-[var(--text-muted)]">{rankIdx + 1}</td>
              <td className="px-3 py-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium text-[var(--text)]">{m.handle}</span>
                  {m.isHost && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--accent)]">
                      <Crown className="h-2.5 w-2.5" /> Host
                    </span>
                  )}
                  {m.isMe && (
                    <span className="rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                      you
                    </span>
                  )}
                </div>
              </td>
              <td className="px-3 py-3 text-center font-mono font-semibold text-[var(--text)]">
                {m.solvedCount}
              </td>
              <td className="px-3 py-3 text-center font-mono text-[var(--text-muted)]">
                {formatSolveTime(m.totalSolveSeconds)}
              </td>
              {contest.problems.map((p) => {
                const st = m.problemStatus?.[p.key];
                const isSubmitted = Boolean(st?.submitted);
                const cellContent = isSubmitted ? (
                  <div className="flex flex-col items-center leading-tight">
                    <span className="font-mono font-semibold text-[var(--success)]">
                      {formatSolveTime(st?.solveSeconds ?? 0)}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--text-muted)]">
                      {st?.submitCount ?? 1} {st?.submitCount === 1 ? "try" : "tries"}
                    </span>
                  </div>
                ) : (
                  <span className="font-mono text-[var(--text-soft)]">
                    {allowCodeClick ? "Not submitted" : "—"}
                  </span>
                );
                if (!allowCodeClick) {
                  return (
                    <td key={p.key} className="px-2 py-2.5 text-center">
                      {cellContent}
                    </td>
                  );
                }
                return (
                  <td key={p.key} className="px-2 py-2 text-center">
                    <button
                      type="button"
                      onClick={() =>
                        setViewerTarget({
                          userId: m.userId,
                          handle: m.handle,
                          problemKey: p.key,
                          problemLabel: p.label,
                          problemName: p.name,
                        })
                      }
                      className={`w-full rounded-lg border px-2 py-1.5 transition ${
                        isSubmitted
                          ? "border-[var(--success)]/35 bg-[var(--success-soft)]/70 hover:border-[var(--success)]"
                          : "border-transparent hover:border-[var(--border)] hover:bg-[var(--surface-subtle)]"
                      }`}
                    >
                      {cellContent}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const renderStatementModal = () =>
    editingStatement && activeProblem ? (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Edit statement for ${activeProblem.key}`}
        onClick={() => setEditingStatement(false)}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      >
        <form
          onSubmit={handleSaveStatement}
          onClick={(e) => e.stopPropagation()}
          className="ed-card flex h-[78vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl p-5 shadow-xl"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold">
                Paste statement for {activeProblem.label}. {activeProblem.name}
              </h2>
              <p className="font-mono text-[11px] text-[var(--text-muted)]">{activeProblem.key}</p>
            </div>
            <button
              type="button"
              onClick={() => setEditingStatement(false)}
              aria-label="Close statement editor"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <label htmlFor="contest-statement-modal-input" className="sr-only">
            Problem statement text
          </label>
          <textarea
            id="contest-statement-modal-input"
            value={statementDraft}
            onChange={(e) => setStatementDraft(e.target.value)}
            placeholder="Paste the full Codeforces statement including Examples here…"
            autoFocus
            className="min-h-0 flex-1 resize-none rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4 font-mono text-xs outline-none focus:border-[var(--accent)]"
          />
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingStatement(false)}
              className="rounded-lg border border-[var(--border)] px-3.5 py-2 text-xs text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingStatement || !statementDraft.trim()}
              className="ed-btn-accent rounded-lg px-4 py-2 text-xs font-medium disabled:opacity-50"
            >
              {savingStatement ? "Saving…" : "Save statement"}
            </button>
          </div>
        </form>
      </div>
    ) : null;

  if (contest.phase === "lobby") {
    return (
      <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
        <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--bg)]">
          <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-5">
            <div className="flex items-center gap-4">
              <Link href="/" className="flex items-center gap-2" aria-label="F*cp home">
                <FcpLogo className="h-7 w-auto" />
              </Link>
              <Link
                href="/contests"
                className="inline-flex items-center gap-1 text-sm text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Contests
              </Link>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isLight ? "Switch to dark theme" : "Switch to light theme"}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              {isLight ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="mx-auto max-w-5xl px-5 py-10">
          {connError && (
            <div
              role="status"
              className="mb-4 rounded-xl border border-[var(--warn)]/40 bg-[var(--warn-soft)] px-4 py-2.5 text-xs text-[var(--warn)]"
            >
              {connError}
            </div>
          )}
          {actionError && (
            <div
              role="alert"
              className="mb-4 flex items-center justify-between rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-4 py-2.5 text-xs text-[var(--danger)]"
            >
              <span>{actionError}</span>
              <button
                type="button"
                onClick={() => setActionError(null)}
                aria-label="Dismiss error"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="flex flex-col gap-4 border-b border-[var(--border)] pb-6 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                Lobby · {contest.durationMinutes} min · No hints
              </span>
              <h1 className="mt-3 font-serif text-3xl font-medium tracking-tight sm:text-4xl">
                {contest.name}
              </h1>
              <p className="mt-1.5 text-sm text-[var(--text-muted)]">
                Hosted by <span className="font-medium text-[var(--text)]">{contest.hostHandle}</span>. Share the invite ID below so everyone enters before the clock starts.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void copyText(contest.code, "id")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2 font-mono text-sm font-semibold tracking-[0.16em]"
              >
                {copiedId ? (
                  <Check className="h-3.5 w-3.5 text-[var(--success)]" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                )}
                {copiedId ? "Copied" : contest.code}
              </button>
              <button
                type="button"
                onClick={() => void copyText(inviteUrl, "invite")}
                className="ed-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium"
              >
                {copiedInvite ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedInvite ? "Invite link copied" : "Copy invite link"}
              </button>
            </div>
          </div>

          <div className="mt-8 grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
            <section className="ed-card rounded-2xl p-6">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-semibold">
                  <Trophy className="h-4 w-4 text-[var(--accent)]" />
                  Problems ({contest.problems.length}/{MAX_CONTEST_PROBLEMS})
                </h2>
                <span className="font-mono text-xs text-[var(--text-muted)]">
                  A–{contest.problems[contest.problems.length - 1]?.label ?? "A"}
                </span>
              </div>

              <div className="mt-4 divide-y divide-[var(--border)] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)]">
                {contest.problems.map((p) => (
                  <div
                    key={p.key}
                    className="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] font-mono text-xs font-semibold">
                        {p.label}
                      </span>
                      <div className="min-w-0">
                        <a
                          href={p.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex max-w-full items-center gap-1.5 text-sm font-medium text-[var(--text)] hover:text-[var(--accent)]"
                        >
                          <span className="truncate">{p.name}</span>
                          <ExternalLink className="h-3 w-3 shrink-0 opacity-70" />
                        </a>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-[var(--text-muted)]">
                          <span>{p.key}</span>
                          {p.rating > 0 && <span>Rating {p.rating}</span>}
                        </div>
                      </div>
                    </div>

                    {contest.isHost && (
                      <button
                        type="button"
                        disabled={contest.problems.length <= MIN_CONTEST_PROBLEMS || removingKey === p.key}
                        onClick={() => void handleRemoveProblem(p.key)}
                        aria-label={`Remove problem ${p.label}`}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:border-[var(--danger)]/40 hover:text-[var(--danger)] disabled:opacity-40"
                      >
                        {removingKey === p.key ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {contest.isHost && (
                <form onSubmit={handleAddProblem} className="mt-4 flex flex-wrap gap-2">
                  <label htmlFor="lobby-add-problem" className="sr-only">
                    Add Codeforces problem ID or URL
                  </label>
                  <input
                    id="lobby-add-problem"
                    type="text"
                    value={addProblemInput}
                    disabled={contest.problems.length >= MAX_CONTEST_PROBLEMS}
                    onChange={(e) => setAddProblemInput(e.target.value)}
                    placeholder={
                      contest.problems.length >= MAX_CONTEST_PROBLEMS
                        ? "Maximum 6 problems reached"
                        : "Add CF ID or link (e.g. 1900A)"
                    }
                    className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--accent)] disabled:opacity-50"
                  />
                  <button
                    type="submit"
                    disabled={
                      addingProblem ||
                      !addProblemInput.trim() ||
                      contest.problems.length >= MAX_CONTEST_PROBLEMS
                    }
                    className="ed-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {addingProblem ? "Adding…" : "Add"}
                  </button>
                </form>
              )}
            </section>

            <div className="space-y-6">
              <section className="ed-card rounded-2xl p-6">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-base font-semibold">
                    <Users className="h-4 w-4 text-[var(--accent)]" />
                    Contestants ({contest.members.length}/{contest.maxMembers})
                  </h2>
                </div>
                <ul className="mt-4 space-y-2">
                  {contest.members.map((m) => (
                    <li
                      key={m.userId}
                      className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-sm"
                    >
                      <span className="flex items-center gap-2 font-medium">
                        {m.isHost && <Crown className="h-3.5 w-3.5 text-[var(--accent)]" />}
                        <span>{m.handle}</span>
                      </span>
                      <div className="flex items-center gap-1.5 font-mono text-[10px]">
                        {m.isHost && (
                          <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[var(--accent)]">
                            Host
                          </span>
                        )}
                        {m.isMe && (
                          <span className="rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 text-[var(--text-muted)]">
                            you
                          </span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="ed-card rounded-2xl p-6">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-base font-semibold">
                    <Clock className="h-4 w-4 text-[var(--accent)]" />
                    Duration
                  </h2>
                  <span className="font-mono text-xs text-[var(--text-muted)]">
                    {contest.durationMinutes} min
                  </span>
                </div>

                {contest.isHost ? (
                  <div className="mt-4 space-y-3">
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Contest duration presets">
                      {CONTEST_DURATION_PRESETS.map((mins) => (
                        <button
                          key={mins}
                          type="button"
                          disabled={savingDuration}
                          aria-pressed={durationDraft === mins}
                          onClick={() => void handleDurationChange(mins)}
                          className={`rounded-lg border px-2.5 py-1.5 font-mono text-xs transition disabled:opacity-50 ${
                            durationDraft === mins
                              ? "border-[var(--accent)] bg-[var(--accent-soft)] font-medium text-[var(--accent)]"
                              : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-muted)] hover:text-[var(--text)]"
                          }`}
                        >
                          {mins}m
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={MIN_CONTEST_DURATION_MINUTES}
                        max={MAX_CONTEST_DURATION_MINUTES}
                        value={durationText}
                        onFocus={() => {
                          durationEditingRef.current = true;
                        }}
                        onChange={(e) => {
                          setDurationText(e.target.value);
                          const n = Number(e.target.value);
                          if (
                            Number.isFinite(n) &&
                            n >= MIN_CONTEST_DURATION_MINUTES &&
                            n <= MAX_CONTEST_DURATION_MINUTES
                          ) {
                            setDurationDraft(Math.round(n));
                          }
                        }}
                        onBlur={() => {
                          durationEditingRef.current = false;
                          const n = Number(durationText);
                          void handleDurationChange(
                            Number.isFinite(n) && n > 0 ? n : durationDraft
                          );
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.currentTarget.blur();
                          }
                        }}
                        aria-label="Custom contest duration in minutes"
                        className="w-24 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1.5 font-mono text-xs outline-none focus:border-[var(--accent)]"
                      />
                      <span className="text-xs text-[var(--text-muted)]">
                        minutes ({MIN_CONTEST_DURATION_MINUTES}–{MAX_CONTEST_DURATION_MINUTES})
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-[var(--text-muted)]">
                    Set by host: <span className="font-mono font-medium text-[var(--text)]">{contest.durationMinutes} minutes</span>. Everyone starts simultaneously when the host clicks Start contest.
                  </p>
                )}
              </section>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-6 py-4">
            {contest.isHost ? (
              <>
                <p className="text-xs text-[var(--text-muted)]">
                  No hints during contest. You can end early or erase all contest data at any time.
                </p>
                <div className="flex flex-wrap items-center gap-2.5">
                  {renderConfirmEraseButton("Close & erase")}
                  <button
                    type="button"
                    disabled={starting || contest.problems.length < MIN_CONTEST_PROBLEMS}
                    onClick={() => void handleStartContest()}
                    className="ed-btn-accent inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium disabled:opacity-50"
                  >
                    <Play className="h-4 w-4" />
                    {starting ? "Starting…" : "Start contest"}
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-sm text-[var(--text-muted)]">
                  Waiting for <span className="font-medium text-[var(--text)]">{contest.hostHandle}</span> to start the contest…
                </p>
                <button
                  type="button"
                  disabled={leaving}
                  onClick={() => void handleLeaveContest()}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-50"
                >
                  {leaving ? "Leaving…" : "Leave contest"}
                </button>
              </>
            )}
          </div>
        </main>
      </div>
    );
  }

  if (contest.phase === "ended") {
    const viewerMember = viewerTarget
      ? contest.members.find((m) => m.userId === viewerTarget.userId) ?? null
      : null;
    const viewerStatus =
      viewerMember && viewerTarget ? viewerMember.problemStatus?.[viewerTarget.problemKey] ?? null : null;

    const endedProblemMember =
      contest.members.find((m) => m.userId === endedSelectedUserId) ??
      contest.members.find((m) => m.isMe) ??
      contest.members[0] ??
      null;
    const endedProblemStatus =
      endedProblemMember && activeProblem
        ? endedProblemMember.problemStatus?.[activeProblem.key] ?? null
        : null;

    return (
      <div className="flex min-h-screen flex-col bg-[var(--bg)] text-[var(--text)]">
        <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--bg)]">
          <div className="mx-auto flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
            <div className="flex min-w-0 items-center gap-3">
              <Link
                href="/contests"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]"
                aria-label="Back to contests"
              >
                <ArrowLeft className="h-4 w-4" />
              </Link>
              <Link href="/" className="hidden sm:inline-flex" aria-label="F*cp home">
                <FcpLogo className="h-6 w-auto" />
              </Link>
              <div className="flex min-w-0 items-center gap-2">
                <h1 className="truncate text-sm font-semibold">{contest.name}</h1>
                <span className="rounded border border-[var(--success)]/40 bg-[var(--success-soft)] px-2 py-0.5 font-mono text-[10px] font-medium text-[var(--success)]">
                  Ended
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setEndedView("standings")}
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    endedView === "standings"
                      ? "bg-[var(--surface-subtle)] text-[var(--text)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  Standings &amp; Code
                </button>
                <button
                  type="button"
                  onClick={() => setEndedView("problems")}
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    endedView === "problems"
                      ? "bg-[var(--surface-subtle)] text-[var(--text)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  Problems
                </button>
              </div>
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
        </header>

        <div className="border-b border-[var(--success)]/30 bg-[var(--success-soft)] px-4 py-2.5">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 text-xs text-[var(--success)]">
            <div className="flex flex-col gap-0.5">
              <span className="font-medium">
                Contest ended — submitted code is now visible read-only to all contestants.
              </span>
              <span className="text-xs opacity-80">
                Auto-erases 30m after host leaves or 2h after contest ends (even if kept open).
              </span>
            </div>
            {contest.isHost && renderConfirmEraseButton("Close & erase contest", true)}
          </div>
        </div>

        {actionError && (
          <div
            role="alert"
            className="border-b border-[var(--danger)]/40 bg-[var(--danger-soft)] px-4 py-2 text-xs text-[var(--danger)]"
          >
            {actionError}
          </div>
        )}

        {endedView === "standings" ? (
          <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-serif text-2xl font-medium">Standings &amp; Submissions</h2>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Click any cell under A–{contest.problems[contest.problems.length - 1]?.label ?? "A"} to inspect the submitted C++ snapshot read-only.
                </p>
              </div>
              <span className="font-mono text-xs text-[var(--text-muted)]">
                {contest.members.length} contestants · {contest.problems.length} problems
              </span>
            </div>

            <div className="ed-card overflow-hidden rounded-2xl">
              {renderStandingsTable(true)}
            </div>
          </main>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2">
              {contest.problems.map((p) => {
                const submitted = Boolean(contest.mySubmissions?.[p.key]);
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => handleSelectProblem(p.key)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-xs font-medium ${
                      activeProblem?.key === p.key
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    <span>{p.label}</span>
                    {submitted && <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" />}
                  </button>
                );
              })}
            </div>

            {activeProblem && (
              <div className="grid min-h-[calc(100vh-145px)] flex-1 lg:grid-cols-2">
                <section className="min-h-0 overflow-hidden border-b border-[var(--border)] bg-[var(--surface)] lg:border-b-0 lg:border-r">
                  <CodeforcesStatement
                    contestId={activeProblem.contestId}
                    problemIndex={activeProblem.index}
                    problemName={activeProblem.name}
                    rating={activeProblem.rating}
                    url={activeProblem.url}
                    tags={activeProblem.tags}
                    tagsVisible={true}
                    pastedStatement={activeProblem.pastedStatement}
                    structuredStatement={activeProblem.structuredStatement}
                    editorialStatus="idle"
                    editorialHasStatement={Boolean(
                      activeProblem.pastedStatement || activeProblem.structuredStatement
                    )}
                    fontSize={fontSize}
                    onFontSizeChange={setFontSize}
                    onEditClick={() => {
                      setStatementDraft(activeProblem.pastedStatement);
                      setEditingStatement(true);
                    }}
                    onRetryNotes={() => undefined}
                    onRunExample={() => undefined}
                  />
                </section>

                <section className="flex min-h-[400px] flex-col bg-[var(--surface)]">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {contest.members.map((m) => {
                        const sub = m.problemStatus?.[activeProblem.key];
                        return (
                          <button
                            key={m.userId}
                            type="button"
                            onClick={() => setEndedSelectedUserId(m.userId)}
                            className={`rounded-md border px-2 py-1 font-mono text-[11px] ${
                              endedProblemMember?.userId === m.userId
                                ? "border-[var(--accent)] bg-[var(--accent-soft)] font-medium text-[var(--accent)]"
                                : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)]"
                            }`}
                          >
                            {m.handle}
                            {sub?.submitted ? ` · ${formatSolveTime(sub.solveSeconds ?? 0)}` : ""}
                          </button>
                        );
                      })}
                    </div>
                    {endedProblemStatus?.submitted && endedProblemStatus.code && (
                      <button
                        type="button"
                        onClick={() => void copyText(endedProblemStatus.code ?? "", "viewer")}
                        className="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px] font-medium"
                      >
                        {copiedViewer ? (
                          <Check className="h-3 w-3 text-[var(--success)]" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        {copiedViewer ? "Copied" : "Copy"}
                      </button>
                    )}
                  </div>
                  {endedProblemStatus?.submitted && endedProblemStatus.code ? (
                    <div className="relative min-h-0 flex-1">
                      <MonacoEditor
                        height="100%"
                        language="cpp"
                        theme={isLight ? FCP_LIGHT_THEME : FCP_DARK_THEME}
                        beforeMount={registerFcpMonacoThemes}
                        value={endedProblemStatus.code}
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
                  ) : (
                    <div className="flex flex-1 items-center justify-center p-8 text-sm text-[var(--text-muted)]">
                      Not submitted
                    </div>
                  )}
                </section>
              </div>
            )}
          </div>
        )}

        {viewerTarget && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${viewerTarget.handle} submission for ${viewerTarget.problemLabel}`}
            onClick={() => setViewerTarget(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="ed-card flex h-[80vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl shadow-xl"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Code2 className="h-4 w-4 text-[var(--accent)]" />
                    <span className="font-semibold">{viewerTarget.handle}</span>
                    <span className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-xs">
                      {viewerTarget.problemLabel} · {viewerTarget.problemKey}
                    </span>
                    <span className="truncate text-xs text-[var(--text-muted)]">
                      {viewerTarget.problemName}
                    </span>
                  </div>
                  {viewerStatus?.submitted && (
                    <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                      Submitted at {formatSolveTime(viewerStatus.solveSeconds ?? 0)} · {viewerStatus.submitCount}{" "}
                      {viewerStatus.submitCount === 1 ? "try" : "tries"}
                      {viewerStatus.lastRunTotal > 0
                        ? ` · Last run ${viewerStatus.lastRunPassed}/${viewerStatus.lastRunTotal}`
                        : ""}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {viewerStatus?.submitted && viewerStatus.code && (
                    <button
                      type="button"
                      onClick={() => void copyText(viewerStatus.code ?? "", "viewer")}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium"
                    >
                      {copiedViewer ? (
                        <Check className="h-3.5 w-3.5 text-[var(--success)]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedViewer ? "Copied" : "Copy"}
                    </button>
                  )}
                  <span className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    Read-only
                  </span>
                  <button
                    type="button"
                    onClick={() => setViewerTarget(null)}
                    aria-label="Close code viewer"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {viewerStatus?.submitted && viewerStatus.code ? (
                <div className="relative min-h-0 flex-1 bg-[var(--surface)]">
                  <MonacoEditor
                    height="100%"
                    language="cpp"
                    theme={isLight ? FCP_LIGHT_THEME : FCP_DARK_THEME}
                    beforeMount={registerFcpMonacoThemes}
                    value={viewerStatus.code}
                    options={{
                      readOnly: true,
                      domReadOnly: true,
                      minimap: { enabled: false },
                      fontSize: 14,
                      fontFamily: "var(--font-jetbrains-mono), monospace",
                      scrollBeyondLastLine: false,
                      automaticLayout: true,
                      padding: { top: 12, bottom: 12 },
                    }}
                  />
                </div>
              ) : (
                <div className="flex flex-1 items-center justify-center bg-[var(--surface)] p-8 text-sm text-[var(--text-muted)]">
                  Not submitted
                </div>
              )}
            </div>
          </div>
        )}
        {renderStatementModal()}
      </div>
    );
  }

  const activeTests = activeProblem ? testCasesByKey[activeProblem.key] ?? [] : [];
  const activeRun = activeProblem ? runResultsByKey[activeProblem.key] ?? null : null;
  const activeRunError = activeProblem ? runErrorByKey[activeProblem.key] ?? null : null;
  const activeSubmission = activeProblem ? contest.mySubmissions?.[activeProblem.key] ?? null : null;

  const runBadge = activeRun
    ? activeRun.compileError
      ? "CE"
      : activeRun.gradedCount > 0
        ? `${activeRun.passedCount}/${activeRun.gradedCount}`
        : "Ran"
    : null;

  return (
    <div
      className={`flex h-screen flex-col overflow-hidden bg-[var(--bg)] text-[var(--text)] ${
        dragging ? "select-none" : ""
      }`}
    >
      {dragging && (
        <div
          className={`fixed inset-0 z-50 ${
            dragging === "vertical" ? "cursor-col-resize" : "cursor-row-resize"
          }`}
        />
      )}

      <header className="shrink-0 border-b border-[var(--border)] bg-[var(--bg)]">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-3 py-1.5">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Link href="/contests" aria-label="F*cp contests" className="inline-flex shrink-0 items-center">
              <span className="hidden sm:inline-flex">
                <FcpLogo className="h-6 w-auto" />
              </span>
              <FcpIcon className="h-6 w-6 sm:hidden" />
            </Link>
            <span className="max-w-[140px] truncate text-xs font-semibold sm:max-w-[180px]">
              {contest.name}
            </span>
            <button
              type="button"
              onClick={() => void copyText(contest.code, "id")}
              title="Copy contest code"
              className="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              {copiedId ? (
                <Check className="h-2.5 w-2.5 text-[var(--success)]" />
              ) : (
                <Copy className="h-2.5 w-2.5" />
              )}
              {copiedId ? "Copied" : contest.code}
            </button>

            <nav aria-label="Contest problems" className="flex items-center gap-1">
              {contest.problems.map((p) => {
                const isActive = activeProblem?.key === p.key;
                const isSubmitted = Boolean(contest.mySubmissions?.[p.key]);
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => handleSelectProblem(p.key)}
                    title={`${p.label}. ${p.name}`}
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[11px] font-semibold transition ${
                      isActive
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    <span>{p.label}</span>
                    {isSubmitted && (
                      <span
                        aria-label="Submitted"
                        className="h-1.5 w-1.5 rounded-full bg-[var(--success)]"
                      />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-xs font-semibold tabular-nums ${timerToneClass}`}
            >
              <Clock className="h-3 w-3" />
              <span>{formatClock(liveRemainingSeconds)}</span>
            </div>

            <button
              type="button"
              onClick={() => setStandingsOpen(true)}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent)]"
            >
              <Trophy className="h-3 w-3 text-[var(--accent)]" />
              <span>Standings</span>
            </button>

            <div
              className="hidden items-center rounded-md border border-[var(--border)] bg-[var(--surface)] p-0.5 text-[11px] xl:inline-flex"
              role="group"
              aria-label="Pane layout"
            >
              <button
                type="button"
                onClick={() => setSplitPct(66)}
                aria-pressed={splitPct >= 60}
                className={`rounded px-1.5 py-0.5 ${
                  splitPct >= 60
                    ? "bg-[var(--surface-subtle)] font-medium text-[var(--text)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text)]"
                }`}
              >
                Problem
              </button>
              <button
                type="button"
                onClick={() => setSplitPct(50)}
                aria-pressed={splitPct > 40 && splitPct < 60}
                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 ${
                  splitPct > 40 && splitPct < 60
                    ? "bg-[var(--surface-subtle)] font-medium text-[var(--text)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text)]"
                }`}
              >
                <Columns2 className="h-3 w-3" /> Split
              </button>
              <button
                type="button"
                onClick={() => setSplitPct(34)}
                aria-pressed={splitPct <= 40}
                className={`rounded px-1.5 py-0.5 ${
                  splitPct <= 40
                    ? "bg-[var(--surface-subtle)] font-medium text-[var(--text)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text)]"
                }`}
              >
                Code
              </button>
            </div>

            {contest.isHost ? (
              <>
                {renderConfirmEndButton()}
                {renderConfirmEraseButton("Close & erase", true)}
              </>
            ) : (
              <button
                type="button"
                disabled={leaving}
                onClick={() => void handleLeaveContest()}
                className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-50"
              >
                Leave
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isLight ? "Switch to dark theme" : "Switch to light theme"}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              {isLight ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        {connError && (
          <div
            role="status"
            className="flex items-center justify-between border-t border-[var(--warn)]/30 bg-[var(--warn-soft)] px-3 py-1 text-xs text-[var(--warn)]"
          >
            <span>{connError}</span>
            <button type="button" onClick={() => void fetchContest(true)} className="font-medium underline">
              Retry
            </button>
          </div>
        )}

        {actionError && (
          <div
            role="alert"
            className="flex items-center justify-between border-t border-[var(--danger)]/30 bg-[var(--danger-soft)] px-3 py-1 text-xs text-[var(--danger)]"
          >
            <span>{actionError}</span>
            <button type="button" onClick={() => setActionError(null)} aria-label="Dismiss error">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1 text-xs text-[var(--text-muted)]"
          >
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notice">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div
          role="tablist"
          aria-label="Mobile workspace tabs"
          className="flex border-t border-[var(--border)] px-2 lg:hidden"
        >
          {(["problem", "code", "tests"] as MobileTab[]).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={mobileTab === tab}
              onClick={() => setMobileTab(tab)}
              className={`flex flex-1 items-center justify-center gap-1.5 py-2 text-xs font-medium ${
                mobileTab === tab
                  ? "border-b-2 border-[var(--accent)] text-[var(--accent)]"
                  : "text-[var(--text-muted)]"
              }`}
            >
              <span>{tab === "problem" ? "Problem" : tab === "code" ? "Code" : "Tests"}</span>
              {tab === "tests" && runBadge && (
                <span className="rounded bg-[var(--surface-subtle)] px-1 font-mono text-[10px]">
                  {runBadge}
                </span>
              )}
            </button>
          ))}
        </div>
      </header>

      {activeProblem && (
        <div ref={containerRef} className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <section
            style={{ "--left-pane": `${splitPct}%` } as React.CSSProperties}
            className={`min-h-0 min-w-0 flex-1 flex-col border-[var(--border)] bg-[var(--surface)] lg:w-[var(--left-pane)] lg:flex-none lg:border-r ${
              mobileTab === "problem" ? "flex" : "hidden lg:flex"
            }`}
          >
            <CodeforcesStatement
              contestId={activeProblem.contestId}
              problemIndex={activeProblem.index}
              problemName={activeProblem.name}
              rating={activeProblem.rating}
              url={activeProblem.url}
              tags={activeProblem.tags}
              tagsVisible={false}
              hiddenTagsLabel="Tags hidden during contest"
              pastedStatement={activeProblem.pastedStatement}
              structuredStatement={activeProblem.structuredStatement}
              editorialStatus="idle"
              editorialHasStatement={Boolean(
                activeProblem.pastedStatement || activeProblem.structuredStatement
              )}
              fontSize={fontSize}
              running={running}
              onFontSizeChange={setFontSize}
              onEditClick={() => {
                setStatementDraft(activeProblem.pastedStatement);
                setEditingStatement(true);
              }}
              onRetryNotes={() => undefined}
              onRunExample={handleRunExample}
            />
          </section>

          <div
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-label="Resize problem and editor panes"
            aria-valuemin={25}
            aria-valuemax={75}
            aria-valuenow={Math.round(splitPct)}
            title="Drag to resize · double-click for 50/50"
            onPointerDown={(e) => {
              e.preventDefault();
              setDragging("vertical");
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") {
                e.preventDefault();
                setSplitPct((p) => Math.max(25, p - 2));
              } else if (e.key === "ArrowRight") {
                e.preventDefault();
                setSplitPct((p) => Math.min(75, p + 2));
              } else if (e.key === "Home") {
                e.preventDefault();
                setSplitPct(50);
              }
            }}
            onDoubleClick={() => setSplitPct(50)}
            className="hidden w-2 shrink-0 cursor-col-resize items-center justify-center border-r border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--accent-soft)] lg:flex"
          >
            <GripVertical className="h-4 w-3 text-[var(--text-soft)]" />
          </div>

          <div
            ref={rightPaneRef}
            className={`flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--bg)] ${
              mobileTab === "code" || mobileTab === "tests" ? "flex" : "hidden lg:flex"
            }`}
          >
            <section
              style={
                dockOpen
                  ? ({ "--editor-pane": `${editorPct}%` } as React.CSSProperties)
                  : undefined
              }
              className={`min-h-0 flex-1 flex-col overflow-hidden bg-[var(--surface)] ${
                dockOpen ? "lg:h-[var(--editor-pane)] lg:flex-none" : "lg:flex-1"
              } ${mobileTab === "tests" ? "hidden lg:flex" : "flex"}`}
            >
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5">
                <div className="flex items-center gap-2">
                  <span className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[11px] font-medium">
                    {activeProblem.label}.cpp
                  </span>
                  <span
                    role="status"
                    className={`font-mono text-[11px] ${
                      saveState === "error" ? "text-[var(--danger)]" : "text-[var(--text-soft)]"
                    }`}
                  >
                    {saveState === "saving"
                      ? "Saving…"
                      : saveState === "saved"
                        ? "Saved"
                        : saveState === "error"
                          ? "Save error"
                          : activeProblem.key}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={running}
                    onClick={() => void handleRunTests()}
                    className="ed-btn-accent inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium disabled:opacity-60"
                    title="Run tests (Ctrl/Cmd+Enter)"
                  >
                    {running ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Play className="h-3 w-3" />
                    )}
                    {running ? "Running…" : "Run"}
                  </button>

                  <button
                    type="button"
                    onClick={handleBeautify}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text)]"
                    title="Format C++ code (Shift+Alt+F)"
                  >
                    <AlignLeft className="h-3 w-3" /> Beautify
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopyAndOpenCf(activeProblem.url)}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs font-medium text-[var(--text)] hover:border-[var(--border-strong)]"
                  >
                    {copiedCode ? (
                      <Check className="h-3 w-3 text-[var(--success)]" />
                    ) : (
                      <ExternalLink className="h-3 w-3" />
                    )}
                    Copy &amp; open CF
                  </button>

                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleSubmitHere()}
                    className="ed-btn-primary inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium disabled:opacity-60"
                  >
                    {submitting ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Send className="h-3 w-3" />
                    )}
                    {activeSubmission ? "Re-submit" : "Submit here"}
                  </button>

                  {activeSubmission && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-[var(--success)]/40 bg-[var(--success-soft)] px-2 py-1 font-mono text-[11px] font-medium text-[var(--success)]">
                      <Check className="h-3 w-3" />
                      Submitted · {formatSolveTime(activeSubmission.solveSeconds)}
                    </span>
                  )}
                </div>
              </div>

              <div className="relative min-h-0 flex-1 overflow-hidden">
                <MonacoEditor
                  height="100%"
                  path={`contest-${code}-${activeProblem.key}.cpp`}
                  language="cpp"
                  theme={isLight ? FCP_LIGHT_THEME : FCP_DARK_THEME}
                  beforeMount={registerFcpMonacoThemes}
                  value={currentCode}
                  onChange={(val) => handleCodeChange(val ?? "")}
                  onMount={(editor, monaco) => {
                    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
                      runTestsRef.current();
                    });
                    editor.addCommand(
                      monaco.KeyMod.Shift | monaco.KeyMod.Alt | monaco.KeyCode.KeyF,
                      () => {
                        beautifyRef.current();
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

            {dockOpen && (
              <div
                role="separator"
                tabIndex={0}
                aria-orientation="horizontal"
                aria-label="Resize code editor and test cases panel"
                aria-valuemin={30}
                aria-valuemax={78}
                aria-valuenow={Math.round(editorPct)}
                title="Drag to resize · double-click to reset"
                onPointerDown={(e) => {
                  e.preventDefault();
                  setDragging("horizontal");
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setEditorPct((p) => Math.max(30, p - 2));
                  } else if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setEditorPct((p) => Math.min(78, p + 2));
                  } else if (e.key === "Home") {
                    e.preventDefault();
                    setEditorPct(60);
                  }
                }}
                onDoubleClick={() => setEditorPct(60)}
                className="hidden h-2 shrink-0 cursor-row-resize items-center justify-center border-y border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--accent-soft)] lg:flex"
              >
                <GripHorizontal className="h-3 w-4 text-[var(--text-soft)]" />
              </div>
            )}

            <section
              className={`${
                dockOpen ? "min-h-0 flex-1" : "shrink-0"
              } flex-col overflow-hidden bg-[var(--surface)] ${
                mobileTab === "code" ? "hidden lg:flex" : "flex"
              }`}
            >
              <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--surface-subtle)] px-3 lg:border-t-0">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDockOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text)]"
                  >
                    <FlaskConical className="h-3.5 w-3.5 text-[var(--accent)]" />
                    <span>Test cases &amp; Output ({activeTests.length})</span>
                    {runBadge && (
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-medium ${
                          activeRun?.compileError
                            ? "bg-[var(--danger-soft)] text-[var(--danger)]"
                            : activeRun &&
                                activeRun.gradedCount > 0 &&
                                activeRun.passedCount === activeRun.gradedCount
                              ? "bg-[var(--success-soft)] text-[var(--success)]"
                              : "bg-[var(--warn-soft)] text-[var(--warn)]"
                        }`}
                      >
                        {runBadge}
                      </span>
                    )}
                    {dockOpen ? (
                      <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                    ) : (
                      <ChevronUp className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                    )}
                  </button>
                  {activeRun?.engine && (
                    <span className="hidden font-mono text-[10px] text-[var(--text-soft)] sm:inline">
                      {activeRun.engine}
                    </span>
                  )}
                </div>

                {dockOpen && (
                  <button
                    type="button"
                    disabled={activeTests.length >= TEST_CASE_LIMIT}
                    onClick={() =>
                      updateActiveTestCases(activeProblem.key, [
                        ...activeTests,
                        { id: makeCaseId(), input: "", expected: "" },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px] font-medium disabled:opacity-50"
                  >
                    <Plus className="h-3 w-3" /> Add case
                  </button>
                )}
              </div>

              {dockOpen && (
                <div className="min-h-0 flex-1 overflow-y-auto p-3">
                  {activeRun?.compileError && (
                    <pre
                      role="alert"
                      className="mb-3 overflow-x-auto rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] p-3 font-mono text-xs text-[var(--danger)]"
                    >
                      {activeRun.compileError}
                    </pre>
                  )}

                  {activeRunError && (
                    <p
                      role="alert"
                      className="mb-3 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]"
                    >
                      {activeRunError}
                    </p>
                  )}

                  <div className="space-y-2.5">
                    {activeTests.map((tc, idx) => {
                      const resItem = activeRun?.results.find((r) => r.id === tc.id);
                      return (
                        <div key={tc.id} className="ed-subtle rounded-lg p-2.5">
                          <div className="mb-1.5 flex items-center justify-between text-xs">
                            <span className="font-mono font-medium">
                              Case {idx + 1}
                              {resItem && (
                                <span
                                  className={`ml-2 ${
                                    resItem.passed === true
                                      ? "text-[var(--success)]"
                                      : resItem.passed === false || !resItem.ok
                                        ? "text-[var(--danger)]"
                                        : "text-[var(--text-muted)]"
                                  }`}
                                >
                                  {resItem.passed === true
                                    ? "Passed"
                                    : resItem.passed === false
                                      ? "Wrong answer"
                                      : resItem.status}
                                  {resItem.time ? ` · ${resItem.time}s` : ""}
                                </span>
                              )}
                            </span>
                            {activeTests.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateActiveTestCases(
                                    activeProblem.key,
                                    activeTests.filter((item) => item.id !== tc.id)
                                  )
                                }
                                aria-label={`Remove case ${idx + 1}`}
                                className="text-[var(--text-muted)] hover:text-[var(--danger)]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>

                          <div className="grid gap-2 sm:grid-cols-2">
                            <textarea
                              data-fcp-contest-test="true"
                              aria-label={`Case ${idx + 1} input`}
                              value={tc.input}
                              onChange={(e) =>
                                updateActiveTestCases(
                                  activeProblem.key,
                                  activeTests.map((item) =>
                                    item.id === tc.id ? { ...item, input: e.target.value } : item
                                  )
                                )
                              }
                              placeholder="Input"
                              rows={2}
                              className="w-full rounded border border-[var(--border)] bg-[var(--surface)] p-2 font-mono text-xs outline-none focus:border-[var(--accent)]"
                            />
                            <textarea
                              data-fcp-contest-test="true"
                              aria-label={`Case ${idx + 1} expected output`}
                              value={tc.expected}
                              onChange={(e) =>
                                updateActiveTestCases(
                                  activeProblem.key,
                                  activeTests.map((item) =>
                                    item.id === tc.id
                                      ? { ...item, expected: e.target.value }
                                      : item
                                  )
                                )
                              }
                              placeholder="Expected output"
                              rows={2}
                              className="w-full rounded border border-[var(--border)] bg-[var(--surface)] p-2 font-mono text-xs outline-none focus:border-[var(--accent)]"
                            />
                          </div>

                          {resItem && (resItem.stdout || resItem.stderr) && (
                            <div className="mt-2 space-y-1 font-mono text-[11px]">
                              {resItem.stdout && (
                                <pre className="overflow-x-auto rounded border border-[var(--border)] bg-[var(--surface)] p-2">
                                  {resItem.stdout}
                                </pre>
                              )}
                              {resItem.stderr && (
                                <pre className="overflow-x-auto rounded border border-[var(--danger)]/40 bg-[var(--danger-soft)] p-2 text-[var(--danger)]">
                                  {resItem.stderr}
                                </pre>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {renderStatementModal()}

      {standingsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Contest standings"
          onClick={() => setStandingsOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="ed-card flex max-h-[82vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-subtle)] px-5 py-3.5">
              <div>
                <h2 className="font-serif text-xl font-medium">Standings</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Ranked by solved count, then total solve time. Code unlocks read-only after the contest ends.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStandingsOpen(false)}
                aria-label="Close standings"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="overflow-y-auto p-4">{renderStandingsTable(false)}</div>
          </div>
        </div>
      )}
    </div>
  );
}

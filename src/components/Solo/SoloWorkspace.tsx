"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  X,
} from "lucide-react";
import {
  FCP_DARK_THEME,
  FCP_LIGHT_THEME,
  registerFcpMonacoThemes,
} from "@/components/Editor/fcpMonacoTheme";
import { FcpLogo } from "@/components/Nav";
import { useTheme } from "@/components/ThemeContext";
import { formatCppCode } from "@/lib/format-cpp";
import { CodeforcesStatement, type ParsedCfExample } from "./CodeforcesStatement";
import { SoloAiPanel } from "./SoloAiPanel";
import {
  CPP_TEMPLATE,
  formatClock,
  type SoloContextPayload,
  type SoloEditorialBrief,
  type SoloHint,
  type SoloLiveReview,
  type SoloMessage,
  type SoloRunResponse,
  type SoloSolutionView,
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
type SaveState = "idle" | "saving" | "saved" | "error";

interface PersistedSoloState {
  solo: SoloView;
  code: string;
  testCases: SoloTestCase[];
  editorialBrief: SoloEditorialBrief | null;
  officialEditorial: string | null;
}

const QUICK_PROBLEMS = [
  { id: "1750C", label: "1750C · Complementary XOR" },
  { id: "112B", label: "112B · Petya and Square" },
  { id: "4A", label: "4A · Watermelon" },
];

const LAYOUT_KEY = "fcp-solo-layout-v1";
const SESSION_KEY = "fcp-solo-session-v1";
const WATCH_KEY = "fcp-watch-enabled";

function buildRunSummary(res: SoloRunResponse | null): string {
  if (!res) return "";
  if (res.compileError) {
    return `Compilation Error:\n${res.compileError.slice(0, 1400)}`;
  }
  const header = `Passed ${res.passedCount}/${res.gradedCount} graded cases (${res.engine}).`;
  const failed = res.results.find((r) => r.passed === false || !r.ok);
  if (!failed) return header;
  return [
    header,
    `First failure: Case ${failed.index} (${failed.status})`,
    failed.stdout ? `stdout: ${failed.stdout.slice(0, 400)}` : "",
    failed.expected ? `expected: ${failed.expected.slice(0, 400)}` : "",
    failed.stderr ? `stderr: ${failed.stderr.slice(0, 400)}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function buildSolutionView(
  brief: SoloEditorialBrief | null,
  officialEditorial: string | null
): SoloSolutionView | null {
  if (!brief && !officialEditorial) return null;
  return {
    summary: brief?.summary ?? "",
    observations: brief?.observations ?? [],
    algorithm: brief?.algorithm ?? "",
    complexity: brief?.complexity ?? "",
    pitfalls: brief?.pitfalls ?? [],
    officialEditorial: officialEditorial ?? null,
  };
}

function readPersistedSolo(): PersistedSoloState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedSoloState>;
    if (!parsed.solo || typeof parsed.solo !== "object") return null;
    if (!parsed.solo.problem?.key) return null;
    return {
      solo: parsed.solo,
      code: typeof parsed.code === "string" ? parsed.code : CPP_TEMPLATE,
      testCases:
        Array.isArray(parsed.testCases) && parsed.testCases.length > 0
          ? parsed.testCases
          : parsed.solo.testCases,
      editorialBrief: parsed.editorialBrief ?? null,
      officialEditorial: parsed.officialEditorial ?? null,
    };
  } catch {
    return null;
  }
}

function writePersistedSolo(state: PersistedSoloState | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!state || !state.solo.problem) {
      window.localStorage.removeItem(SESSION_KEY);
      return;
    }
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(state));
  } catch {
    return;
  }
}

function WorkspaceSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row" aria-label="Loading workspace">
      <div className="flex-1 border-b border-[var(--border)] bg-[var(--surface)] p-8 lg:w-1/2 lg:flex-none lg:border-b-0 lg:border-r">
        <div className="mx-auto max-w-xl animate-pulse space-y-4">
          <div className="mx-auto h-7 w-56 rounded bg-[var(--surface-subtle)]" />
          <div className="mx-auto h-4 w-40 rounded bg-[var(--surface-subtle)]" />
          <div className="mx-auto h-4 w-44 rounded bg-[var(--surface-subtle)]" />
          <div className="mt-8 space-y-2.5">
            <div className="h-4 w-full rounded bg-[var(--surface-subtle)]" />
            <div className="h-4 w-11/12 rounded bg-[var(--surface-subtle)]" />
            <div className="h-4 w-4/5 rounded bg-[var(--surface-subtle)]" />
          </div>
          <div className="mt-8 h-28 rounded-lg bg-[var(--surface-subtle)]" />
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col bg-[var(--bg)]">
        <div className="h-10 border-b border-[var(--border)] bg-[var(--surface-subtle)]" />
        <div className="flex-1 bg-[var(--surface)] p-6">
          <div className="animate-pulse space-y-2.5 font-mono">
            <div className="h-3.5 w-60 rounded bg-[var(--surface-subtle)]" />
            <div className="h-3.5 w-44 rounded bg-[var(--surface-subtle)]" />
            <div className="h-3.5 w-32 rounded bg-[var(--surface-subtle)]" />
            <div className="h-3.5 w-52 rounded bg-[var(--surface-subtle)]" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function SoloWorkspace() {
  const { isLight, toggleTheme } = useTheme();
  const [solo, setSolo] = useState<SoloView | null>(null);
  const [editorialBrief, setEditorialBrief] = useState<SoloEditorialBrief | null>(null);
  const [officialEditorial, setOfficialEditorial] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [problemInput, setProblemInput] = useState("");
  const [loadingProblem, setLoadingProblem] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cppCode, setCppCode] = useState(CPP_TEMPLATE);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [copiedCode, setCopiedCode] = useState(false);
  const [statementDraft, setStatementDraft] = useState("");
  const [editingStatement, setEditingStatement] = useState(false);
  const [savingStatement, setSavingStatement] = useState(false);
  const [statementNotice, setStatementNotice] = useState<string | null>(null);
  const [notesWarning, setNotesWarning] = useState<string | null>(null);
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
  const [confirmTimerReset, setConfirmTimerReset] = useState(false);
  const [confirmCodeReset, setConfirmCodeReset] = useState(false);
  const [watchEnabled, setWatchEnabled] = useState(true);
  const [liveReview, setLiveReview] = useState<SoloLiveReview | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [visionNotes, setVisionNotes] = useState("");
  const [visionScanning, setVisionScanning] = useState(false);
  const [statementScanning, setStatementScanning] = useState(false);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [nowTick, setNowTick] = useState(Date.now());
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rightPaneRef = useRef<HTMLDivElement | null>(null);
  const stmtScanInputRef = useRef<HTMLInputElement | null>(null);
  const reviewAbortRef = useRef<AbortController | null>(null);
  const reviewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastReviewedSigRef = useRef("");
  const runTestsRef = useRef<() => void>(() => undefined);
  const formatCodeRef = useRef<() => void>(() => undefined);
  const codeInitRef = useRef(false);
  const codeDirtyRef = useRef(false);
  const latestCodeRef = useRef(CPP_TEMPLATE);
  const stmtDirtyRef = useRef(false);
  const testsDirtyRef = useRef(false);
  const lastKeyRef = useRef<string | null>(null);
  const savedStmtRef = useRef("");
  const editorialAbortRef = useRef<AbortController | null>(null);
  const editorialBriefRef = useRef<SoloEditorialBrief | null>(null);
  const officialEditorialRef = useRef<string | null>(null);
  const hydratedRef = useRef(false);
  const codeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const testsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timerConfirmRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const codeConfirmRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  editorialBriefRef.current = editorialBrief;
  officialEditorialRef.current = officialEditorial;

  useEffect(() => {
    try {
      const watchRaw = window.localStorage.getItem(WATCH_KEY);
      if (watchRaw === "false") setWatchEnabled(false);
      const raw = window.localStorage.getItem(LAYOUT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          splitPct?: number;
          editorPct?: number;
          fontSize?: number;
        };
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
    if (!hydratedRef.current) return;
    if (!solo?.problem) {
      writePersistedSolo(null);
      return;
    }
    writePersistedSolo({
      solo: {
        ...solo,
        code: latestCodeRef.current,
        testCases,
      },
      code: latestCodeRef.current,
      testCases,
      editorialBrief,
      officialEditorial,
    });
  }, [cppCode, editorialBrief, officialEditorial, solo, testCases]);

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
          setEditorPct(Math.min(82, Math.max(28, Math.round(pct * 10) / 10)));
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
    return () => {
      if (editorialAbortRef.current) editorialAbortRef.current.abort();
      if (reviewAbortRef.current) reviewAbortRef.current.abort();
      if (reviewTimerRef.current) clearTimeout(reviewTimerRef.current);
      if (codeTimerRef.current) clearTimeout(codeTimerRef.current);
      if (testsTimerRef.current) clearTimeout(testsTimerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (timerConfirmRef.current) clearTimeout(timerConfirmRef.current);
      if (codeConfirmRef.current) clearTimeout(codeConfirmRef.current);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        const target = e.target as HTMLElement | null;
        if (target?.tagName === "TEXTAREA" && target.dataset.fcpTestInput === "true") {
          e.preventDefault();
          runTestsRef.current();
        }
      } else if (e.key === "Escape") {
        if (editingStatement) {
          stmtDirtyRef.current = false;
          setStatementDraft(savedStmtRef.current);
          setEditingStatement(false);
        }
        setConfirmGiveUp(false);
        setConfirmTimerReset(false);
        setConfirmCodeReset(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editingStatement]);

  useEffect(() => {
    const flushKeepalive = () => {
      if (!codeDirtyRef.current) return;
      codeDirtyRef.current = false;
      try {
        void fetch("/api/solo/code", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          keepalive: true,
          body: JSON.stringify({
            code: latestCodeRef.current,
            problemKey: lastKeyRef.current ?? undefined,
          }),
        });
      } catch {
        return;
      }
    };
    window.addEventListener("pagehide", flushKeepalive);
    window.addEventListener("beforeunload", flushKeepalive);
    return () => {
      window.removeEventListener("pagehide", flushKeepalive);
      window.removeEventListener("beforeunload", flushKeepalive);
    };
  }, []);

  const prepareEditorial = useCallback(
    async (
      problem: NonNullable<SoloView["problem"]>,
      opts: { officialEditorial?: string | null; force?: boolean } = {}
    ) => {
      if (editorialAbortRef.current) {
        editorialAbortRef.current.abort();
      }
      const controller = new AbortController();
      editorialAbortRef.current = controller;
      const targetKey = problem.key;

      setSolo((prev) => {
        if (!prev?.problem || prev.problem.key !== targetKey) return prev;
        return {
          ...prev,
          editorialStatus: "preparing",
          editorialError: null,
        };
      });

      try {
        const res = await fetch("/api/solo/editorial", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            problem: {
              contestId: problem.contestId,
              index: problem.index,
              key: problem.key,
              name: problem.name,
              rating: problem.rating,
              tags: problem.tags,
              pastedStatement: problem.pastedStatement,
              structuredStatement: problem.structuredStatement ?? null,
            },
            officialEditorial: opts.officialEditorial ?? officialEditorialRef.current,
            force: Boolean(opts.force),
          }),
        });
        if (controller.signal.aborted || lastKeyRef.current !== targetKey) return;
        const data = (await res.json().catch(() => ({}))) as {
          status?: "ready";
          editorial?: SoloEditorialBrief;
          officialEditorial?: string | null;
          editorialSource?: "dataset" | "web_search" | "llm";
          editorialHasStatement?: boolean;
          error?: string;
        };
        if (!res.ok || !data.editorial) {
          const message = data.error || "Could not prepare notes right now. Click retry to run again.";
          setSolo((prev) => {
            if (!prev?.problem || prev.problem.key !== targetKey) return prev;
            return {
              ...prev,
              editorialStatus: "error",
              editorialError: message,
            };
          });
          return;
        }

        const nextBrief = data.editorial;
        const nextOfficial = data.officialEditorial ?? officialEditorialRef.current;
        setEditorialBrief(nextBrief);
        setOfficialEditorial(nextOfficial);
        setSolo((prev) => {
          if (!prev?.problem || prev.problem.key !== targetKey) return prev;
          return {
            ...prev,
            editorialStatus: "ready",
            editorialError: null,
            editorialReady: true,
            editorialHasStatement: Boolean(data.editorialHasStatement ?? nextBrief.hasStatement),
            editorialSource: data.editorialSource ?? prev.editorialSource,
            solution: prev.gaveUp ? buildSolutionView(nextBrief, nextOfficial) : prev.solution,
          };
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (lastKeyRef.current !== targetKey) return;
        setSolo((prev) => {
          if (!prev?.problem || prev.problem.key !== targetKey) return prev;
          return {
            ...prev,
            editorialStatus: "error",
            editorialError: "Could not prepare notes right now. Click retry to run again.",
          };
        });
      } finally {
        if (editorialAbortRef.current === controller) {
          editorialAbortRef.current = null;
        }
      }
    },
    []
  );

  const applySolo = useCallback((next: SoloView, opts: { allowClear?: boolean } = {}) => {
    if (!next.problem && !opts.allowClear && lastKeyRef.current) {
      return;
    }
    const nextKey = next.problem?.key ?? null;
    const problemChanged = lastKeyRef.current !== null && lastKeyRef.current !== nextKey;
    if (problemChanged) {
      if (editorialAbortRef.current) {
        editorialAbortRef.current.abort();
        editorialAbortRef.current = null;
      }
      if (testsTimerRef.current) {
        clearTimeout(testsTimerRef.current);
        testsTimerRef.current = null;
      }
      if (codeTimerRef.current) {
        clearTimeout(codeTimerRef.current);
        codeTimerRef.current = null;
      }
      setRunResult(null);
      setRunError(null);
      stmtDirtyRef.current = false;
      testsDirtyRef.current = false;
      codeDirtyRef.current = false;
      setSaveState("idle");
      setStatementNotice(null);
      setNotesWarning(null);
      setConfirmGiveUp(false);
      setConfirmTimerReset(false);
      setConfirmCodeReset(false);
      setEditingStatement(false);
      setLiveReview(null);
      setVisionNotes("");
      lastReviewedSigRef.current = "";
      const resetCode = next.code || CPP_TEMPLATE;
      setCppCode(resetCode);
      latestCodeRef.current = resetCode;
    } else if (!codeInitRef.current) {
      const initialCode = next.code || CPP_TEMPLATE;
      setCppCode(initialCode);
      latestCodeRef.current = initialCode;
      codeInitRef.current = true;
    }
    lastKeyRef.current = nextKey;
    savedStmtRef.current = next.problem?.pastedStatement ?? "";
    if (typeof next.serverNowMs === "number" && Number.isFinite(next.serverNowMs)) {
      setClockOffsetMs(next.serverNowMs - Date.now());
    }
    setSolo(next);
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
      const data = (await res.json().catch(() => ({}))) as { solo?: SoloView };
      if (data.solo && (data.solo.problem || !lastKeyRef.current)) {
        applySolo(data.solo);
      }
    } catch {
      return;
    }
  }, [applySolo]);

  useEffect(() => {
    const persisted = readPersistedSolo();
    if (persisted?.solo.problem) {
      codeInitRef.current = true;
      lastKeyRef.current = persisted.solo.problem.key;
      savedStmtRef.current = persisted.solo.problem.pastedStatement ?? "";
      setCppCode(persisted.code);
      latestCodeRef.current = persisted.code;
      setTestCases(persisted.testCases);
      setStatementDraft(persisted.solo.problem.pastedStatement ?? "");
      setEditorialBrief(persisted.editorialBrief);
      setOfficialEditorial(persisted.officialEditorial);
      editorialBriefRef.current = persisted.editorialBrief;
      officialEditorialRef.current = persisted.officialEditorial;
      const restoredSolo: SoloView = {
        ...persisted.solo,
        solution: persisted.solo.gaveUp
          ? buildSolutionView(persisted.editorialBrief, persisted.officialEditorial) ??
            persisted.solo.solution
          : null,
      };
      setSolo(restoredSolo);
      hydratedRef.current = true;
      setLoading(false);
      if (restoredSolo.problem && restoredSolo.editorialStatus === "preparing" && !persisted.editorialBrief) {
        void prepareEditorial(restoredSolo.problem, {
          officialEditorial: persisted.officialEditorial,
        });
      }
      return;
    }
    void (async () => {
      try {
        const res = await fetch("/api/solo", { cache: "no-store" });
        if (res.ok) {
          const data = (await res.json().catch(() => ({}))) as { solo?: SoloView };
          if (data.solo) {
            applySolo(data.solo);
            if (data.solo.problem && data.solo.editorialStatus === "preparing") {
              void prepareEditorial(data.solo.problem);
            }
          }
        }
      } catch {
        return;
      } finally {
        hydratedRef.current = true;
        setLoading(false);
      }
    })();
  }, [applySolo, prepareEditorial]);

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
    setNotesWarning(null);
    try {
      const res = await fetch("/api/solo/problem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ problemInput: clean }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        solo?: SoloView;
        officialEditorial?: string | null;
        error?: string;
      };
      if (!res.ok || !data.solo || !data.solo.problem) {
        setError(data.error || "Could not load problem.");
        return;
      }
      if (testsTimerRef.current) {
        clearTimeout(testsTimerRef.current);
        testsTimerRef.current = null;
      }
      stmtDirtyRef.current = false;
      testsDirtyRef.current = false;
      setEditorialBrief(null);
      setOfficialEditorial(data.officialEditorial ?? null);
      editorialBriefRef.current = null;
      officialEditorialRef.current = data.officialEditorial ?? null;
      hydratedRef.current = true;
      applySolo(data.solo, { allowClear: true });
      setProblemInput("");
      setEditingStatement(false);
      setMobileTab("problem");
      void prepareEditorial(data.solo.problem, {
        officialEditorial: data.officialEditorial ?? null,
        force: true,
      });
    } catch {
      setError("Network error while loading problem. Please try again.");
    } finally {
      setLoadingProblem(false);
    }
  };

  const handleLoadSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void loadProblemById(problemInput);
  };

  const handleTimerReset = async () => {
    if (!confirmTimerReset) {
      setConfirmTimerReset(true);
      if (timerConfirmRef.current) clearTimeout(timerConfirmRef.current);
      timerConfirmRef.current = setTimeout(() => setConfirmTimerReset(false), 4000);
      return;
    }
    setConfirmTimerReset(false);
    setConfirmGiveUp(false);
    setError(null);
    const nowIso = new Date().toISOString();
    setSolo((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        startedAt: prev.problem ? nowIso : null,
        demoUnlocked: false,
        gaveUp: false,
        gaveUpAt: null,
        solution: null,
        hints: [],
        messages: [],
        updatedAt: nowIso,
      };
    });
    void fetch("/api/solo/reset", { method: "POST" }).catch(() => undefined);
  };

  const handleGiveUp = async () => {
    setError(null);
    setConfirmGiveUp(false);
    const nowIso = new Date().toISOString();
    setSolo((prev) => {
      if (!prev?.problem) return prev;
      const solution = buildSolutionView(editorialBriefRef.current, officialEditorialRef.current);
      return {
        ...prev,
        gaveUp: true,
        gaveUpAt: prev.gaveUpAt ?? nowIso,
        hintsUnlocked: true,
        discussUnlocked: true,
        secondsToHints: 0,
        secondsToDiscuss: 0,
        solution: solution ?? prev.solution,
        updatedAt: nowIso,
      };
    });
    setDockTab("ai");
    setMobileTab("dock");
    if (
      solo?.problem &&
      (solo.editorialStatus === "idle" || solo.editorialStatus === "error")
    ) {
      void prepareEditorial(solo.problem, { force: true });
    }
    try {
      const res = await fetch("/api/solo/giveup", { method: "POST" });
      if (res.ok) {
        const data = (await res.json().catch(() => ({}))) as { solo?: SoloView };
        if (data.solo?.solution) {
          setSolo((prev) =>
            prev?.problem && prev.problem.key === data.solo?.problem?.key
              ? { ...prev, solution: data.solo.solution }
              : prev
          );
        }
      }
    } catch {
      return;
    }
  };

  const handleToggleDemoUnlock = async (nextUnlocked: boolean) => {
    setSolo((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        demoUnlocked: nextUnlocked,
        hintsUnlocked: prev.gaveUp || nextUnlocked || prev.elapsedSeconds >= 20 * 60,
        discussUnlocked: prev.gaveUp || nextUnlocked || prev.elapsedSeconds >= 30 * 60,
        updatedAt: new Date().toISOString(),
      };
    });
    void fetch("/api/solo/unlock-mode", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ demoUnlocked: nextUnlocked }),
    }).catch(() => undefined);
  };

  const handleHintSaved = useCallback((hint: SoloHint) => {
    setSolo((prev) => {
      if (!prev) return prev;
      const nextHints = [...prev.hints.filter((h) => h.level !== hint.level), hint].sort(
        (a, b) => a.level - b.level
      );
      return {
        ...prev,
        hints: nextHints,
        updatedAt: new Date().toISOString(),
      };
    });
  }, []);

  const handleMessagesAppended = useCallback(
    (userMessage: SoloMessage, assistantMessage: SoloMessage) => {
      setSolo((prev) => {
        if (!prev) return prev;
        const existingIds = new Set(prev.messages.map((m) => m.id));
        const additions = [userMessage, assistantMessage].filter((m) => !existingIds.has(m.id));
        if (additions.length === 0) return prev;
        return {
          ...prev,
          messages: [...prev.messages, ...additions].slice(-120),
          updatedAt: new Date().toISOString(),
        };
      });
    },
    []
  );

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
        body: JSON.stringify({
          code: latestCodeRef.current,
          problemKey: lastKeyRef.current ?? undefined,
        }),
      });
      if (!res.ok) {
        setSaveState("saved");
        return;
      }
      setSaveState("saved");
    } catch {
      codeDirtyRef.current = true;
      setSaveState("error");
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

  const handleCodeReset = () => {
    if (!confirmCodeReset) {
      setConfirmCodeReset(true);
      if (codeConfirmRef.current) clearTimeout(codeConfirmRef.current);
      codeConfirmRef.current = setTimeout(() => setConfirmCodeReset(false), 4000);
      return;
    }
    setConfirmCodeReset(false);
    handleCodeChange(CPP_TEMPLATE);
  };

  const clearResultForCase = (caseId: string) => {
    setRunResult((prev) => {
      if (!prev) return null;
      const nextResults = prev.results.filter((r) => r.id !== caseId);
      if (nextResults.length === prev.results.length) return prev;
      return {
        ...prev,
        results: nextResults,
        allPassed: false,
      };
    });
  };

  const persistTests = (next: SoloTestCase[]) => {
    setTestCases(next);
    testsDirtyRef.current = true;
    const expectedKey = lastKeyRef.current ?? undefined;
    if (testsTimerRef.current) clearTimeout(testsTimerRef.current);
    testsTimerRef.current = setTimeout(async () => {
      try {
        const res = await fetch("/api/solo/testcases", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ testCases: next, problemKey: expectedKey }),
        });
        if (res.ok || res.status === 409) {
          testsDirtyRef.current = false;
        }
      } catch {
        return;
      }
    }, 500);
  };

  const handleSaveStatement = async (opts: {
    extractSamples: boolean;
    refreshEditorial: boolean;
    useSavedStatement?: boolean;
  }) => {
    if (!solo?.problem) return;
    setSavingStatement(true);
    setError(null);
    setStatementNotice(null);
    setNotesWarning(null);
    const payloadStatement = opts.useSavedStatement
      ? savedStmtRef.current
      : stmtDirtyRef.current
        ? statementDraft
        : savedStmtRef.current;

    const updatedProblem = {
      ...solo.problem,
      pastedStatement: payloadStatement,
    };

    try {
      const res = await fetch("/api/solo/statement", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pastedStatement: payloadStatement,
          extractSamples: opts.extractSamples,
          refreshEditorial: false,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        solo?: SoloView;
        extractedCount?: number;
        error?: string;
      };
      stmtDirtyRef.current = false;
      savedStmtRef.current = payloadStatement;

      if (res.ok && data.solo?.problem) {
        if (testsTimerRef.current && data.extractedCount && data.extractedCount > 0) {
          clearTimeout(testsTimerRef.current);
          testsTimerRef.current = null;
        }
        if (data.extractedCount && data.extractedCount > 0) {
          testsDirtyRef.current = false;
          setTestCases(data.solo.testCases);
          setStatementNotice(`Extracted ${data.extractedCount} sample case(s) into the test runner.`);
        } else if (opts.extractSamples) {
          setStatementNotice(
            payloadStatement.trim()
              ? "Statement saved."
              : "Cleared pasted text. Showing cached statement if available."
          );
        }
        setSolo((prev) =>
          prev ? { ...prev, problem: data.solo!.problem } : data.solo!
        );
      } else {
        setSolo((prev) => (prev ? { ...prev, problem: updatedProblem } : prev));
        if (opts.extractSamples) {
          setStatementNotice(
            payloadStatement.trim()
              ? "Statement saved locally."
              : "Cleared pasted text. Showing cached statement if available."
          );
        }
      }
      setEditingStatement(false);
      if (opts.refreshEditorial) {
        void prepareEditorial(updatedProblem, { force: true });
      }
    } catch {
      setSolo((prev) => (prev ? { ...prev, problem: updatedProblem } : prev));
      setEditingStatement(false);
      if (opts.refreshEditorial) {
        void prepareEditorial(updatedProblem, { force: true });
      }
    } finally {
      setSavingStatement(false);
    }
  };

  const handleRunTests = async (overrideCases?: SoloTestCase[]) => {
    const casesToRun = overrideCases ?? testCases;
    if (running || casesToRun.length === 0) return;
    setDockTab("tests");
    setMobileTab("dock");
    setRunning(true);
    setRunError(null);
    try {
      await flushCodeSave();
      const res = await fetch("/api/solo/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: latestCodeRef.current,
          problemKey: lastKeyRef.current ?? undefined,
          testCases: casesToRun,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<SoloRunResponse> & {
        error?: string;
      };
      if (!res.ok || !Array.isArray(data.results)) {
        setRunError(data.error || "Run failed.");
        return;
      }
      setRunResult(data as SoloRunResponse);
    } catch {
      setRunError("Network error while running tests. Please try again.");
    } finally {
      setRunning(false);
    }
  };

  runTestsRef.current = () => {
    void handleRunTests();
  };

  const handleRunExample = (example: ParsedCfExample) => {
    const exists = testCases.find(
      (tc) =>
        tc.input.trim() === example.input.trim() && tc.expected.trim() === example.output.trim()
    );
    const nonEmpty = testCases.filter((tc) => tc.input.trim() || tc.expected.trim());
    let nextCases: SoloTestCase[];
    if (exists) {
      nextCases = testCases;
    } else {
      if (nonEmpty.length >= 10) {
        setStatementNotice("Test runner holds up to 10 cases — replaced the oldest case.");
      }
      nextCases = [
        {
          id: `ex-${Date.now()}`,
          input: example.input,
          expected: example.output,
        },
        ...nonEmpty,
      ].slice(0, 10);
      persistTests(nextCases);
    }
    setDockTab("tests");
    setMobileTab("dock");
    void handleRunTests(nextCases);
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(cppCode);
      setCopiedCode(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      setError("Could not copy code.");
    }
  };

  const handleBeautifyCode = () => {
    const formatted = formatCppCode(cppCode, 4);
    handleCodeChange(formatted);
  };

  formatCodeRef.current = handleBeautifyCode;

  const syncedNowMs = nowTick + clockOffsetMs;
  const liveElapsed = (() => {
    if (!solo?.startedAt) return 0;
    const ms = Date.parse(solo.startedAt);
    if (!Number.isFinite(ms)) return solo.elapsedSeconds;
    return Math.max(0, Math.floor((syncedNowMs - ms) / 1000));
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
        solution: solo.gaveUp
          ? buildSolutionView(editorialBrief, officialEditorial) ?? solo.solution
          : null,
      }
    : null;

  const runSummary = useMemo(() => buildRunSummary(runResult), [runResult]);

  const toggleWatch = useCallback(() => {
    setWatchEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(WATCH_KEY, String(next));
      } catch {
        void 0;
      }
      if (!next) {
        if (reviewAbortRef.current) reviewAbortRef.current.abort();
        if (reviewTimerRef.current) clearTimeout(reviewTimerRef.current);
        setReviewLoading(false);
      }
      return next;
    });
  }, []);

  const triggerCodeReview = useCallback(
    async (force = false) => {
      const prob = solo?.problem;
      if (!prob || !watchEnabled) return;
      const trimmedCode = latestCodeRef.current.trim();
      if (!force && trimmedCode === CPP_TEMPLATE.trim()) return;
      if (trimmedCode.length < 20) return;

      const sig = `${prob.key}:${trimmedCode}:${runSummary}:${visionNotes.slice(0, 200)}`;
      if (!force && sig === lastReviewedSigRef.current) return;
      lastReviewedSigRef.current = sig;

      if (reviewAbortRef.current) reviewAbortRef.current.abort();
      const controller = new AbortController();
      reviewAbortRef.current = controller;
      setReviewLoading(true);
      try {
        let lang: "hinglish" | "hindi" | "english" = "english";
        try {
          const savedLang = window.localStorage.getItem("fcp-chat-lang-v2");
          if (savedLang === "hindi" || savedLang === "english" || savedLang === "hinglish") {
            lang = savedLang;
          }
        } catch {
          void 0;
        }
        const allowLogicHints =
          solo.gaveUp || solo.demoUnlocked || solo.hintsUnlocked;
        const stmt =
          prob.pastedStatement ||
          prob.structuredStatement?.description ||
          "";
        const res = await fetch("/api/ai/code-review", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            problemKey: prob.key,
            problemName: prob.name,
            problemRating: prob.rating,
            tags: prob.tags,
            pastedStatement: stmt,
            currentCode: latestCodeRef.current,
            runSummary: runSummary || undefined,
            visionNotes: visionNotes || undefined,
            editorial: allowLogicHints ? editorialBriefRef.current : null,
            allowLogicHints,
            chatLang: lang,
          }),
        });
        if (controller.signal.aborted) return;
        const data = (await res.json().catch(() => ({}))) as { review?: SoloLiveReview };
        if (res.ok && data.review) {
          setLiveReview(data.review);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      } finally {
        if (reviewAbortRef.current === controller) {
          reviewAbortRef.current = null;
          setReviewLoading(false);
        }
      }
    },
    [runSummary, solo, visionNotes, watchEnabled]
  );

  useEffect(() => {
    if (!watchEnabled || !solo?.problem) return;
    if (cppCode.trim() === CPP_TEMPLATE.trim() && !runSummary) return;
    if (reviewTimerRef.current) clearTimeout(reviewTimerRef.current);
    reviewTimerRef.current = setTimeout(() => {
      void triggerCodeReview(false);
    }, runSummary ? 1200 : 4500);
    return () => {
      if (reviewTimerRef.current) clearTimeout(reviewTimerRef.current);
    };
  }, [cppCode, runSummary, solo?.problem, triggerCodeReview, watchEnabled]);

  const handleScanStatementFile = async (file: File) => {
    if (!solo?.problem) return;
    setStatementScanning(true);
    setError(null);
    setStatementNotice(null);
    try {
      let lang = "english";
      try {
        lang = window.localStorage.getItem("fcp-chat-lang-v2") || "english";
      } catch {
        void 0;
      }
      const form = new FormData();
      form.append("file", file);
      form.append("chatLang", lang);
      form.append("extractSamples", "true");
      const res = await fetch("/api/ai/vision-parse", { method: "POST", body: form });
      const data = (await res.json().catch(() => ({}))) as {
        text?: string;
        pages?: number;
        samples?: Array<{ id: string; input: string; expected: string }>;
        error?: string;
      };
      if (!res.ok || !data.text) {
        setError(data.error || "Sarvam Vision could not read this file.");
        return;
      }
      setStatementDraft(data.text);
      stmtDirtyRef.current = true;
      savedStmtRef.current = data.text;
      const updatedProblem = { ...solo.problem, pastedStatement: data.text };
      setSolo((prev) => (prev ? { ...prev, problem: updatedProblem } : prev));
      if (Array.isArray(data.samples) && data.samples.length > 0) {
        setTestCases(data.samples);
        setStatementNotice(
          `Sarvam Vision parsed ${data.pages ?? 1} page(s) and extracted ${data.samples.length} sample case(s).`
        );
      } else {
        setStatementNotice(`Sarvam Vision parsed ${data.pages ?? 1} page(s) into the statement.`);
      }
      setEditingStatement(false);
      void prepareEditorial(updatedProblem, { force: true });
    } catch {
      setError("Network error while scanning with Sarvam Vision.");
    } finally {
      setStatementScanning(false);
    }
  };

  const handleScanNotesFile = async (file: File) => {
    setVisionScanning(true);
    setError(null);
    try {
      let lang = "english";
      try {
        lang = window.localStorage.getItem("fcp-chat-lang-v2") || "english";
      } catch {
        void 0;
      }
      const form = new FormData();
      form.append("file", file);
      form.append("chatLang", lang);
      const res = await fetch("/api/ai/vision-parse", { method: "POST", body: form });
      const data = (await res.json().catch(() => ({}))) as {
        text?: string;
        pages?: number;
        error?: string;
      };
      if (!res.ok || !data.text) {
        setError(data.error || "Sarvam Vision could not read this image.");
        return;
      }
      setVisionNotes(data.text.slice(0, 2800));
      setStatementNotice(
        `Sarvam Vision attached notes (${data.pages ?? 1} page). Ask Codi or start Live Voice to discuss them.`
      );
      if (watchEnabled) {
        lastReviewedSigRef.current = "";
        void triggerCodeReview(true);
      }
    } catch {
      setError("Network error while scanning notes.");
    } finally {
      setVisionScanning(false);
    }
  };

  const soloContext: SoloContextPayload | null = useMemo(() => {
    if (!solo?.problem) return null;
    return {
      problem: {
        contestId: solo.problem.contestId,
        index: solo.problem.index,
        key: solo.problem.key,
        name: solo.problem.name,
        rating: solo.problem.rating,
        tags: solo.problem.tags,
        pastedStatement: solo.problem.pastedStatement,
        structuredStatement: solo.problem.structuredStatement ?? null,
      },
      startedAt: solo.startedAt,
      demoUnlocked: solo.demoUnlocked,
      gaveUp: solo.gaveUp,
      editorial: editorialBrief,
      history: solo.messages.slice(-10).map((m) => ({
        role: m.role,
        content: m.content,
      })),
      runSummary: runSummary || undefined,
      visionNotes: visionNotes || undefined,
      liveReview: liveReview
        ? `${liveReview.lineHint ? liveReview.lineHint + ": " : ""}${liveReview.headline} — ${liveReview.detail}`
        : undefined,
    };
  }, [editorialBrief, liveReview, runSummary, solo, visionNotes]);

  const runBadge = runResult
    ? runResult.compileError
      ? "CE"
      : runResult.gradedCount > 0
        ? `${runResult.passedCount}/${runResult.gradedCount}`
        : "Ran"
    : null;

  const retryNotes = async () => {
    if (!solo?.problem) return;
    await prepareEditorial(solo.problem, { force: true });
  };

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
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-2" aria-label="F*cp home">
              <FcpLogo className="h-7 w-auto" />
            </Link>
            <span className="rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
              Solo
            </span>
            <Link
              href="/spaces"
              className="text-xs text-[var(--text-muted)] transition hover:text-[var(--text)]"
            >
              Spaces
            </Link>
            <Link
              href="/contests"
              className="text-xs text-[var(--text-muted)] transition hover:text-[var(--text)]"
            >
              Contests
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {liveSolo?.problem && (
              <div
                className="hidden items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5 text-[11px] lg:inline-flex"
                role="group"
                aria-label="Pane width presets"
              >
                <button
                  type="button"
                  onClick={() => setSplitPct(65)}
                  aria-pressed={splitPct >= 60}
                  className={`rounded px-2 py-1 transition ${
                    splitPct >= 60
                      ? "bg-[var(--surface-subtle)] font-medium text-[var(--text)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                  title="Wide problem view (65/35)"
                >
                  Problem
                </button>
                <button
                  type="button"
                  onClick={() => setSplitPct(50)}
                  aria-pressed={splitPct > 40 && splitPct < 60}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 transition ${
                    splitPct > 40 && splitPct < 60
                      ? "bg-[var(--surface-subtle)] font-medium text-[var(--text)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                  title="Equal split (50/50)"
                >
                  <Columns2 className="h-3 w-3" /> Split
                </button>
                <button
                  type="button"
                  onClick={() => setSplitPct(35)}
                  aria-pressed={splitPct <= 40}
                  className={`rounded px-2 py-1 transition ${
                    splitPct <= 40
                      ? "bg-[var(--surface-subtle)] font-medium text-[var(--text)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                  title="Wide code view (35/65)"
                >
                  Code
                </button>
              </div>
            )}

            <form onSubmit={handleLoadSubmit} className="flex items-center gap-1.5">
              <label htmlFor="solo-header-problem" className="sr-only">
                Codeforces problem ID or URL
              </label>
              <input
                id="solo-header-problem"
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
                    Solution open
                  </span>
                ) : confirmGiveUp ? (
                  <div className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-2 py-1 text-[11px]">
                    <span className="font-medium text-[var(--danger)]">Reveal solution?</span>
                    <button
                      type="button"
                      onClick={() => void handleGiveUp()}
                      className="ed-btn-danger rounded px-2 py-0.5 font-medium"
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

                <div className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 font-mono text-xs tabular-nums">
                  <span aria-label="Elapsed time">{formatClock(liveElapsed)}</span>
                  <button
                    type="button"
                    onClick={() => void handleTimerReset()}
                    title={confirmTimerReset ? "Click again to reset timer and hints" : "Reset timer & hints"}
                    aria-label={confirmTimerReset ? "Confirm reset timer and hints" : "Reset timer and hints"}
                    className={`rounded px-1 text-[11px] transition ${
                      confirmTimerReset
                        ? "ed-btn-danger font-sans font-medium"
                        : "text-[var(--text-muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    {confirmTimerReset ? "Reset?" : <RotateCcw className="h-3 w-3" />}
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
          <div
            role="alert"
            className="flex items-center justify-between gap-2 border-t border-[var(--danger)]/30 bg-[var(--danger-soft)] px-4 py-1.5 text-xs text-[var(--danger)]"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              aria-label="Dismiss error"
              className="shrink-0 opacity-80 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {(statementNotice || notesWarning) && (
          <div
            role="status"
            aria-live="polite"
            className={`flex items-center justify-between gap-2 border-t px-4 py-1.5 text-xs ${
              notesWarning
                ? "border-[var(--warn)]/30 bg-[var(--warn-soft)] text-[var(--warn)]"
                : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-muted)]"
            }`}
          >
            <span>{notesWarning || statementNotice}</span>
            <button
              type="button"
              onClick={() => {
                setStatementNotice(null);
                setNotesWarning(null);
              }}
              aria-label="Dismiss notice"
              className="shrink-0 opacity-80 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {liveSolo?.problem && (
          <div
            role="tablist"
            aria-label="Workspace view"
            className="flex border-t border-[var(--border)] px-2 lg:hidden"
          >
            {(["problem", "code", "dock"] as MobileTab[]).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={mobileTab === t}
                onClick={() => setMobileTab(t)}
                className={`flex flex-1 items-center justify-center gap-1.5 py-2 text-xs font-medium ${
                  mobileTab === t
                    ? "border-b-2 border-[var(--accent)] text-[var(--accent)]"
                    : "text-[var(--text-muted)]"
                }`}
              >
                <span>{t === "problem" ? "Problem" : t === "code" ? "Code" : "Tests & AI"}</span>
                {t === "dock" && runBadge && (
                  <span
                    className={`rounded px-1 font-mono text-[10px] ${
                      runResult?.allPassed
                        ? "bg-[var(--success-soft)] text-[var(--success)]"
                        : runResult?.compileError
                          ? "bg-[var(--danger-soft)] text-[var(--danger)]"
                          : "bg-[var(--warn-soft)] text-[var(--warn)]"
                    }`}
                  >
                    {runBadge}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </header>

      {loading ? (
        <WorkspaceSkeleton />
      ) : !liveSolo?.problem ? (
        <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center overflow-y-auto px-5 py-12">
          <div className="ed-card rounded-2xl p-8">
            <p className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--text-muted)]">
              Solo practice · No login
            </p>
            <h1 className="mt-3 font-serif text-3xl font-medium tracking-tight sm:text-4xl">
              Enter a Codeforces problem number.
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[var(--text-muted)]">
              Read the statement on the left, write and test C++20 on the right, and resize either pane freely. Hints unlock at 20 minutes and Sarvam voice discussion opens at 30 minutes—or give up anytime.
            </p>

            <form onSubmit={handleLoadSubmit} className="mt-6 flex flex-col gap-2.5 sm:flex-row">
              <label htmlFor="solo-main-problem" className="sr-only">
                Codeforces problem ID or URL
              </label>
              <input
                id="solo-main-problem"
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
                  className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 font-mono text-xs text-[var(--text)] transition hover:border-[var(--accent)] disabled:opacity-50"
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
                      Copy the problem from Codeforces and paste below. Leave blank and save to use the cached statement.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      stmtDirtyRef.current = false;
                      setStatementDraft(savedStmtRef.current);
                      setEditingStatement(false);
                    }}
                    className="rounded-md border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text)]"
                  >
                    Cancel
                  </button>
                </div>

                <label htmlFor="solo-stmt-editor" className="sr-only">
                  Problem statement text
                </label>
                <textarea
                  id="solo-stmt-editor"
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
                    Samples are parsed into the test runner automatically.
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
                      disabled={
                        savingStatement ||
                        (!statementDraft.trim() && !liveSolo.problem.structuredStatement)
                      }
                      onClick={() =>
                        void handleSaveStatement({ extractSamples: true, refreshEditorial: true })
                      }
                      className="ed-btn-accent rounded-lg px-4 py-1.5 text-xs font-medium disabled:opacity-50"
                    >
                      {savingStatement
                        ? "Saving…"
                        : statementDraft.trim()
                          ? "Format & extract samples"
                          : "Use cached statement"}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <>
                <input
                  ref={stmtScanInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/tiff,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void handleScanStatementFile(file);
                  }}
                />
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
                  running={running}
                  scanning={statementScanning}
                  onFontSizeChange={setFontSize}
                  onEditClick={() => {
                    setStatementDraft(savedStmtRef.current);
                    setEditingStatement(true);
                  }}
                  onScanClick={() => stmtScanInputRef.current?.click()}
                  onRetryNotes={() => void retryNotes()}
                  onRunExample={handleRunExample}
                />
              </>
            )}
          </section>

          <div
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-label="Resize problem and code panes"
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
            className="hidden w-2 shrink-0 cursor-col-resize items-center justify-center border-r border-[var(--border)] bg-[var(--bg)] transition hover:bg-[var(--accent-soft)] focus-visible:bg-[var(--accent-soft)] lg:flex"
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
              <div className="flex min-h-10 shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1">
                <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
                  <span className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 font-mono text-xs font-medium">
                    solution.cpp
                  </span>
                  <span className="hidden font-mono text-[11px] text-[var(--text-muted)] 2xl:inline">
                    C++20 · GCC 14.1
                  </span>
                  {saveState !== "idle" && (
                    <span
                      role="status"
                      className={`shrink-0 font-mono text-[11px] ${
                        saveState === "error" ? "text-[var(--danger)]" : "text-[var(--text-soft)]"
                      }`}
                    >
                      {saveState === "saving"
                        ? "Saving…"
                        : saveState === "saved"
                          ? "Saved"
                          : "Save failed"}
                    </span>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
                  <button
                    type="button"
                    disabled={running}
                    onClick={() => void handleRunTests()}
                    className="ed-btn-accent inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium disabled:opacity-60"
                    title="Run all tests (Ctrl/Cmd+Enter)"
                  >
                    {running ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Play className="h-3 w-3" />
                    )}
                    <span>{running ? "Running…" : "Run"}</span>
                    <kbd className="ed-kbd ml-0.5 hidden bg-black/15 text-current 2xl:inline">
                      ⌘/Ctrl+↵
                    </kbd>
                  </button>
                  <button
                    type="button"
                    onClick={handleBeautifyCode}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text)]"
                    title="Format C++ code (Shift+Alt+F)"
                  >
                    <AlignLeft className="h-3 w-3" />
                    Beautify
                  </button>
                  <button
                    type="button"
                    onClick={handleCodeReset}
                    title={confirmCodeReset ? "Click again to restore template" : "Reset to C++ template"}
                    className={`rounded-md border px-2 py-1 text-xs transition ${
                      confirmCodeReset
                        ? "ed-btn-danger border-[var(--danger)] font-medium"
                        : "border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    {confirmCodeReset ? "Reset?" : "Reset"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyCode()}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs font-medium"
                  >
                    {copiedCode ? (
                      <Check className="h-3 w-3 text-[var(--success)]" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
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
                  theme={isLight ? FCP_LIGHT_THEME : FCP_DARK_THEME}
                  beforeMount={registerFcpMonacoThemes}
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
              tabIndex={0}
              aria-orientation="horizontal"
              aria-label="Resize code editor and bottom panel"
              aria-valuemin={28}
              aria-valuemax={82}
              aria-valuenow={Math.round(editorPct)}
              title="Drag to resize · double-click to reset"
              onPointerDown={(e) => {
                e.preventDefault();
                setDragging("horizontal");
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setEditorPct((p) => Math.max(28, p - 2));
                } else if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setEditorPct((p) => Math.min(82, p + 2));
                } else if (e.key === "Home") {
                  e.preventDefault();
                  setEditorPct(60);
                }
              }}
              onDoubleClick={() => setEditorPct(60)}
              className="hidden h-2 shrink-0 cursor-row-resize items-center justify-center border-y border-[var(--border)] bg-[var(--bg)] transition hover:bg-[var(--accent-soft)] focus-visible:bg-[var(--accent-soft)] lg:flex"
            >
              <GripHorizontal className="h-3 w-4 text-[var(--text-soft)]" />
            </div>

            <section
              className={`min-h-0 flex-1 flex-col overflow-hidden bg-[var(--surface)] ${
                mobileTab === "code" ? "hidden lg:flex" : "flex"
              }`}
            >
              <div className="flex h-10 shrink-0 items-center justify-between gap-2 overflow-x-auto overflow-y-hidden border-b border-[var(--border)] bg-[var(--surface-subtle)] px-3 whitespace-nowrap">
                <div role="tablist" aria-label="Bottom panel" className="flex items-center gap-1">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={dockTab === "tests"}
                    onClick={() => setDockTab("tests")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      dockTab === "tests"
                        ? "border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                        : "text-[var(--text-muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    <FlaskConical className="h-3.5 w-3.5" />
                    Test cases ({testCases.length})
                    {runBadge && (
                      <span
                        className={`font-mono text-[10px] ${
                          runResult?.allPassed
                            ? "text-[var(--success)]"
                            : runResult?.compileError
                              ? "text-[var(--danger)]"
                              : "text-[var(--warn)]"
                        }`}
                      >
                        {runBadge}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={dockTab === "ai"}
                    onClick={() => setDockTab("ai")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      dockTab === "ai"
                        ? "border border-[var(--border)] bg-[var(--surface)] text-[var(--accent)]"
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
                        {
                          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                          input: "",
                          expected: "",
                        },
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
                    <pre
                      role="alert"
                      className="mb-3 overflow-x-auto rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] p-3 font-mono text-xs text-[var(--danger)]"
                    >
                      {runResult.compileError}
                    </pre>
                  )}
                  {runResult?.allPassed && (
                    <div
                      role="status"
                      className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--success)]/30 bg-[var(--success-soft)] px-3 py-2 text-xs text-[var(--success)]"
                    >
                      <span className="font-medium">
                        All {runResult.passedCount}/{runResult.gradedCount} tests passed (
                        {runResult.engine}).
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
                    <p
                      role="alert"
                      className="mb-3 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]"
                    >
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
                                  {r.passed === true
                                    ? "Passed"
                                    : r.passed === false
                                      ? "Wrong answer"
                                      : r.status}
                                  {r.time ? ` · ${r.time}s` : ""}
                                </span>
                              )}
                            </span>
                            {testCases.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  clearResultForCase(tc.id);
                                  persistTests(testCases.filter((item) => item.id !== tc.id));
                                }}
                                className="text-[var(--text-muted)] hover:text-[var(--danger)]"
                                aria-label={`Remove case ${idx + 1}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                          <div className="grid gap-2 sm:grid-cols-2">
                            <textarea
                              data-fcp-test-input="true"
                              aria-label={`Case ${idx + 1} input`}
                              value={tc.input}
                              onChange={(e) => {
                                clearResultForCase(tc.id);
                                persistTests(
                                  testCases.map((item) =>
                                    item.id === tc.id ? { ...item, input: e.target.value } : item
                                  )
                                );
                              }}
                              placeholder="Input"
                              rows={2}
                              className="w-full rounded border border-[var(--border)] bg-[var(--surface)] p-2 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--accent)]"
                            />
                            <textarea
                              data-fcp-test-input="true"
                              aria-label={`Case ${idx + 1} expected output`}
                              value={tc.expected}
                              onChange={(e) => {
                                clearResultForCase(tc.id);
                                persistTests(
                                  testCases.map((item) =>
                                    item.id === tc.id
                                      ? { ...item, expected: e.target.value }
                                      : item
                                  )
                                );
                              }}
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
                    soloContext={soloContext}
                    currentCode={cppCode}
                    getLatestCode={() => latestCodeRef.current}
                    watchEnabled={watchEnabled}
                    onToggleWatch={toggleWatch}
                    liveReview={liveReview}
                    reviewLoading={reviewLoading}
                    onRunReviewNow={() => void triggerCodeReview(true)}
                    visionNotes={visionNotes}
                    visionScanning={visionScanning}
                    onScanNotesFile={handleScanNotesFile}
                    onClearVisionNotes={() => setVisionNotes("")}
                    onRefresh={fetchSolo}
                    onApplySolo={applySolo}
                    onHintSaved={handleHintSaved}
                    onMessagesAppended={handleMessagesAppended}
                    onToggleDemoUnlock={handleToggleDemoUnlock}
                    onGiveUp={handleGiveUp}
                    onRetryNotes={retryNotes}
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

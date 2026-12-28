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
  SmilePlus,
  Sun,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  FCP_DARK_THEME,
  FCP_LIGHT_THEME,
  registerFcpMonacoThemes,
} from "@/components/Editor/fcpMonacoTheme";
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
type SaveState = "saved" | "saving" | "idle" | "error";

const DURATION_PRESETS = [15, 30, 45, 60, 90];
const QUICK_PROBLEMS = [
  { id: "1750C", label: "1750C" },
  { id: "1900A", label: "1900A" },
  { id: "112B", label: "112B" },
];
const QUICK_EMOJIS = FUNNY_EMOJIS.slice(0, 4);
const EMOJI_LABELS: Record<FunnyEmoji, string> = {
  "😂": "Laughing",
  "💀": "Skull",
  "😭": "Crying",
  "🤡": "Clown",
  "🤯": "Mind blown",
  "🥲": "Smiling through pain",
  "🫠": "Melting",
  "🔥": "Fire",
  "🫡": "Salute",
  "😤": "Determined",
};
const LAYOUT_KEY = "fcp-space-layout-v1";
const NICK_KEY = "fcp-nickname";

export function SpaceRoom({ code }: { code: string }) {
  const router = useRouter();
  const { isLight, toggleTheme } = useTheme();
  const [space, setSpace] = useState<SpaceView | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsJoin, setNeedsJoin] = useState(false);
  const [joinMeta, setJoinMeta] = useState<{
    spaceName?: string;
    memberCount?: number;
    maxMembers?: number;
  }>({});
  const [joinNick, setJoinNick] = useState("");
  const [joiningHere, setJoiningHere] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [connError, setConnError] = useState<string | null>(null);
  const [spaceClosed, setSpaceClosed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [problemInput, setProblemInput] = useState("");
  const [loadingProblem, setLoadingProblem] = useState(false);
  const [durationDraft, setDurationDraft] = useState(45);
  const [durationText, setDurationText] = useState("45");
  const [startingTimer, setStartingTimer] = useState(false);
  const [cppCode, setCppCode] = useState(CPP_TEMPLATE);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedPeerCode, setCopiedPeerCode] = useState(false);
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
  const [emojiMenuOpen, setEmojiMenuOpen] = useState(false);
  const [splitPct, setSplitPct] = useState(50);
  const [editorPct, setEditorPct] = useState(60);
  const [fontSize, setFontSize] = useState(15);
  const [dragging, setDragging] = useState<"vertical" | "horizontal" | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [nowTick, setNowTick] = useState(Date.now());
  const [confirmClose, setConfirmClose] = useState(false);
  const [closingSpace, setClosingSpace] = useState(false);
  const [confirmTimerReset, setConfirmTimerReset] = useState(false);
  const [confirmCodeReset, setConfirmCodeReset] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rightPaneRef = useRef<HTMLDivElement | null>(null);
  const emojiMenuRef = useRef<HTMLDivElement | null>(null);
  const runTestsRef = useRef<() => void>(() => undefined);
  const formatCodeRef = useRef<() => void>(() => undefined);
  const codeInitRef = useRef(false);
  const codeDirtyRef = useRef(false);
  const latestCodeRef = useRef(CPP_TEMPLATE);
  const statementDirtyRef = useRef(false);
  const savedStatementRef = useRef("");
  const testsDirtyRef = useRef(false);
  const lastProblemKeyRef = useRef<string | null>(null);
  const durationEditingRef = useRef(false);
  const etagRef = useRef<string | null>(null);
  const hadSpaceRef = useRef(false);
  const spaceClosedRef = useRef(false);
  const timerRunningRef = useRef(false);
  const seenReactionIdsRef = useRef<Set<string>>(new Set());
  const reactionsInitializedRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const testsSaveRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reactionTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const copyTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const codeConfirmRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      const nick = window.localStorage.getItem(NICK_KEY);
      if (nick) setJoinNick(nick);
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
    if (!emojiMenuOpen) return;
    const onClickOutside = (e: MouseEvent) => {
      if (emojiMenuRef.current && !emojiMenuRef.current.contains(e.target as Node)) {
        setEmojiMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onClickOutside);
    return () => window.removeEventListener("mousedown", onClickOutside);
  }, [emojiMenuOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        const target = e.target as HTMLElement | null;
        if (target?.tagName === "TEXTAREA" && target.dataset.fcpTestInput === "true") {
          e.preventDefault();
          runTestsRef.current();
        }
      } else if (e.key === "Escape") {
        setEmojiMenuOpen(false);
        setConfirmClose(false);
        setConfirmTimerReset(false);
        setConfirmCodeReset(false);
        if (editingStatement) {
          statementDirtyRef.current = false;
          setStatementDraft(savedStatementRef.current);
          setEditingStatement(false);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editingStatement]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      if (testsSaveRef.current) clearTimeout(testsSaveRef.current);
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
      if (codeConfirmRef.current) clearTimeout(codeConfirmRef.current);
      for (const t of reactionTimersRef.current) clearTimeout(t);
      for (const t of copyTimersRef.current) clearTimeout(t);
    };
  }, []);

  useEffect(() => {
    const flushKeepalive = () => {
      if (!codeDirtyRef.current || spaceClosedRef.current) return;
      codeDirtyRef.current = false;
      try {
        void fetch(`/api/spaces/${code}/code`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          keepalive: true,
          body: JSON.stringify({
            code: latestCodeRef.current,
            problemKey: lastProblemKeyRef.current ?? undefined,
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
  }, [code]);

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
      const t = setTimeout(() => {
        setFloatingReactions((prev) => prev.filter((p) => p.id !== item.id));
      }, 3600);
      reactionTimersRef.current.push(t);
    }
  }, []);

  const applySpaceSnapshot = useCallback(
    (next: SpaceView, preserveUnsavedCode = false) => {
      const nextKey = next.problem?.key ?? null;
      const problemChanged =
        lastProblemKeyRef.current !== null && lastProblemKeyRef.current !== nextKey;
      if (problemChanged) {
        if (testsSaveRef.current) {
          clearTimeout(testsSaveRef.current);
          testsSaveRef.current = null;
        }
        if (saveTimerRef.current) {
          clearTimeout(saveTimerRef.current);
          saveTimerRef.current = null;
        }
        setRunResult(null);
        setRunError(null);
        statementDirtyRef.current = false;
        testsDirtyRef.current = false;
        codeDirtyRef.current = false;
        setSaveState("idle");
        setEditingStatement(false);
        setConfirmTimerReset(false);
        setConfirmCodeReset(false);
        setViewingUserId(null);
        setNotice(null);
        seenReactionIdsRef.current.clear();
        reactionsInitializedRef.current = false;
        const resetCode = next.myCode || CPP_TEMPLATE;
        setCppCode(resetCode);
        latestCodeRef.current = resetCode;
      } else if (!codeInitRef.current) {
        const initialCode = next.myCode || CPP_TEMPLATE;
        setCppCode(initialCode);
        latestCodeRef.current = initialCode;
        codeInitRef.current = true;
      } else if (preserveUnsavedCode && latestCodeRef.current !== next.myCode) {
        codeDirtyRef.current = true;
      }
      lastProblemKeyRef.current = nextKey;
      savedStatementRef.current = next.problem?.pastedStatement ?? "";
      hadSpaceRef.current = true;
      spaceClosedRef.current = false;
      setSpaceClosed(false);
      timerRunningRef.current = next.timerRunning;
      setClockOffsetMs(next.serverNowMs - Date.now());
      setSpace(next);
      setDurationDraft(next.durationMinutes);
      if (!durationEditingRef.current) {
        setDurationText(String(next.durationMinutes));
      }
      queueReactionPopups(next.reactions || []);
      if (!statementDirtyRef.current) {
        setStatementDraft(next.problem?.pastedStatement ?? "");
      }
      if (!testsDirtyRef.current) {
        setTestCases(next.testCases);
      }
    },
    [queueReactionPopups]
  );

  const flushCodeSave = useCallback(async () => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (!codeDirtyRef.current || spaceClosedRef.current) return;
    codeDirtyRef.current = false;
    setSaveState("saving");
    try {
      const res = await fetch(`/api/spaces/${code}/code`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: latestCodeRef.current,
          problemKey: lastProblemKeyRef.current ?? undefined,
        }),
      });
      if (!res.ok) {
        codeDirtyRef.current = true;
        setSaveState("error");
        return;
      }
      setSaveState("saved");
    } catch {
      codeDirtyRef.current = true;
      setSaveState("error");
    }
  }, [code]);

  const fetchSpace = useCallback(
    async (force: boolean = false) => {
      try {
        const headers: Record<string, string> = {};
        if (!force && etagRef.current) {
          headers["If-None-Match"] = etagRef.current;
        }
        const res = await fetch(`/api/spaces/${code}`, { cache: "no-store", headers });
        if (res.status === 304) {
          setConnError(null);
          return;
        }
        if (res.status === 404) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          etagRef.current = null;
          if (hadSpaceRef.current) {
            spaceClosedRef.current = true;
            setSpaceClosed(true);
            setConnError(data.error || "This space was closed or expired.");
          } else {
            setActionError(data.error || "Space not found or expired.");
          }
          return;
        }
        if (res.status === 403) {
          const data = (await res.json().catch(() => ({}))) as {
            spaceName?: string;
            memberCount?: number;
            maxMembers?: number;
          };
          setConnError(null);
          setJoinMeta(data);
          setNeedsJoin(true);
          return;
        }
        const data = (await res.json().catch(() => ({}))) as {
          space?: SpaceView;
          error?: string;
        };
        if (!res.ok || !data.space) {
          setConnError(data.error || "Could not refresh room state.");
          return;
        }
        const nextEtag = res.headers.get("etag");
        if (nextEtag) {
          etagRef.current = nextEtag;
        }
        setNeedsJoin(false);
        setConnError(null);
        applySpaceSnapshot(data.space);
      } catch {
        setConnError("Connection interrupted — retrying automatically.");
      } finally {
        setLoading(false);
      }
    },
    [applySpaceSnapshot, code]
  );

  useEffect(() => {
    void fetchSpace(true);
  }, [fetchSpace]);

  const hasSpace = Boolean(space);
  useEffect(() => {
    if (needsJoin || !hasSpace || spaceClosed) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (!active) return;
      const delay = document.hidden ? 30_000 : timerRunningRef.current ? 2_500 : 6_000;
      timer = setTimeout(async () => {
        try {
          await fetchSpace(false);
        } finally {
          schedule();
        }
      }, delay);
    };
    const onVisibility = () => {
      if (!document.hidden && active) {
        if (timer) clearTimeout(timer);
        void fetchSpace(false).finally(schedule);
      }
    };
    schedule();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [fetchSpace, needsJoin, hasSpace, spaceClosed]);

  useEffect(() => {
    const tick = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  const handleJoinHere = async (e: React.FormEvent) => {
    e.preventDefault();
    const nick = joinNick.trim();
    if (!nick) {
      setActionError("Enter a temporary name to join this space.");
      document.getElementById("join-here-nick")?.focus();
      return;
    }
    setJoiningHere(true);
    setActionError(null);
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
      const data = (await res.json().catch(() => ({}))) as {
        space?: SpaceView;
        error?: string;
      };
      if (!res.ok || !data.space) {
        setActionError(data.error || "Could not join space.");
        return;
      }
      const hadUnsaved = codeInitRef.current && latestCodeRef.current.trim().length > 0;
      setNeedsJoin(false);
      applySpaceSnapshot(data.space, hadUnsaved);
      if (hadUnsaved && codeDirtyRef.current) {
        void flushCodeSave();
      }
    } catch {
      setActionError("Network error while joining space.");
    } finally {
      setJoiningHere(false);
    }
  };

  const loadProblemById = async (raw: string) => {
    const clean = raw.trim();
    if (!clean) return;
    setLoadingProblem(true);
    setActionError(null);
    setRunResult(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/spaces/${code}/problem`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ problemInput: clean }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        space?: SpaceView;
        error?: string;
      };
      if (!res.ok || !data.space) {
        setActionError(data.error || "Could not load problem.");
        return;
      }
      if (testsSaveRef.current) {
        clearTimeout(testsSaveRef.current);
        testsSaveRef.current = null;
      }
      statementDirtyRef.current = false;
      testsDirtyRef.current = false;
      applySpaceSnapshot(data.space);
      setProblemInput("");
      setEditingStatement(false);
    } catch {
      setActionError("Network error while loading problem.");
    } finally {
      setLoadingProblem(false);
    }
  };

  const handleLoadProblem = (e: React.FormEvent) => {
    e.preventDefault();
    void loadProblemById(problemInput);
  };

  const handleDurationChange = async (mins: number) => {
    const safe = Math.min(180, Math.max(5, Math.round(mins)));
    setDurationDraft(safe);
    setDurationText(String(safe));
    if (!space?.isOwner || space.startedAt) return;
    try {
      const res = await fetch(`/api/spaces/${code}/duration`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ durationMinutes: safe }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        space?: SpaceView;
        error?: string;
      };
      if (!res.ok || !data.space) {
        if (data.error) setActionError(data.error);
        return;
      }
      applySpaceSnapshot(data.space);
    } catch {
      setActionError("Could not update timer duration.");
    }
  };

  const handleStartTimer = async () => {
    const parsed = Number(durationText);
    const chosen =
      Number.isFinite(parsed) && parsed >= 5 && parsed <= 180
        ? Math.round(parsed)
        : durationDraft;
    setDurationDraft(chosen);
    setDurationText(String(chosen));
    durationEditingRef.current = false;
    setStartingTimer(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/spaces/${code}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ durationMinutes: chosen }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        space?: SpaceView;
        error?: string;
      };
      if (!res.ok || !data.space) {
        setActionError(data.error || "Could not start timer.");
        return;
      }
      applySpaceSnapshot(data.space);
    } catch {
      setActionError("Network error while starting timer.");
    } finally {
      setStartingTimer(false);
    }
  };

  const handleResetTimer = async () => {
    if (!confirmTimerReset) {
      setConfirmTimerReset(true);
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = setTimeout(() => setConfirmTimerReset(false), 4000);
      return;
    }
    setConfirmTimerReset(false);
    setActionError(null);
    try {
      const res = await fetch(`/api/spaces/${code}/reset`, { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as {
        space?: SpaceView;
        error?: string;
      };
      if (!res.ok || !data.space) {
        setActionError(data.error || "Could not reset timer.");
        return;
      }
      setViewingUserId(null);
      applySpaceSnapshot(data.space);
    } catch {
      setActionError("Network error while resetting timer.");
    }
  };

  const handleSendEmoji = async (emoji: FunnyEmoji) => {
    if (sendingEmoji || !timerRunningRef.current || spaceClosedRef.current) return;
    setSendingEmoji(true);
    setEmojiMenuOpen(false);
    try {
      const res = await fetch(`/api/spaces/${code}/emoji`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emoji }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        reaction?: SpaceReaction;
        error?: string;
      };
      if (res.ok) {
        if (data.reaction) queueReactionPopups([data.reaction]);
        void fetchSpace(true);
      } else if (data.error) {
        setActionError(data.error);
      }
    } catch {
      setActionError("Could not send reaction.");
    } finally {
      setSendingEmoji(false);
    }
  };

  const handleCodeChange = (next: string) => {
    if (spaceClosedRef.current) return;
    setCppCode(next);
    latestCodeRef.current = next;
    codeDirtyRef.current = true;
    setSaveState("saving");
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      void flushCodeSave();
    }, 1800);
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

  const handleBeautifyCode = () => {
    handleCodeChange(formatCppCode(cppCode, 4));
  };

  formatCodeRef.current = handleBeautifyCode;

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

  const persistTestCases = (next: SpaceTestCase[]) => {
    setTestCases(next);
    testsDirtyRef.current = true;
    const expectedKey = lastProblemKeyRef.current ?? undefined;
    if (testsSaveRef.current) clearTimeout(testsSaveRef.current);
    testsSaveRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/spaces/${code}/testcases`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ testCases: next, problemKey: expectedKey }),
        });
        if (res.ok || res.status === 409) {
          testsDirtyRef.current = false;
        } else {
          setRunError("Could not save test cases.");
        }
      } catch {
        setRunError("Could not save test cases.");
      }
    }, 500);
  };

  const handleSaveStatement = async (opts: {
    extractSamples: boolean;
    refreshEditorial: boolean;
    useSavedStatement?: boolean;
  }) => {
    setSavingStatement(true);
    setActionError(null);
    setNotice(null);
    const payloadStatement = opts.useSavedStatement
      ? savedStatementRef.current
      : statementDirtyRef.current
        ? statementDraft
        : savedStatementRef.current;
    try {
      const res = await fetch(`/api/spaces/${code}/statement`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pastedStatement: payloadStatement,
          extractSamples: opts.extractSamples,
          refreshEditorial: opts.refreshEditorial,
          problemKey: lastProblemKeyRef.current ?? undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        space?: SpaceView;
        extractedCount?: number;
        notesWarning?: string | null;
        error?: string;
      };
      if (!res.ok || !data.space) {
        setActionError(data.error || "Could not save statement.");
        return;
      }
      if (testsSaveRef.current && data.extractedCount && data.extractedCount > 0) {
        clearTimeout(testsSaveRef.current);
        testsSaveRef.current = null;
      }
      statementDirtyRef.current = false;
      if (data.extractedCount && data.extractedCount > 0) {
        testsDirtyRef.current = false;
        setNotice(`Extracted ${data.extractedCount} sample case(s) into the test runner.`);
      }
      if (data.notesWarning) {
        setNotice(data.notesWarning);
      }
      applySpaceSnapshot(data.space);
      setEditingStatement(false);
    } catch {
      setActionError("Network error while saving statement.");
    } finally {
      setSavingStatement(false);
    }
  };

  const handleRunTests = async (overrideCases?: SpaceTestCase[]) => {
    const casesToRun = overrideCases ?? testCases;
    if (running || casesToRun.length === 0 || spaceClosedRef.current) return;
    setDockTab("tests");
    setMobileTab("dock");
    setRunning(true);
    setRunError(null);
    try {
      await flushCodeSave();
      const res = await fetch(`/api/spaces/${code}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: latestCodeRef.current,
          problemKey: lastProblemKeyRef.current ?? undefined,
          testCases: casesToRun,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<RunSummaryResponse> & {
        error?: string;
      };
      if (!res.ok || !Array.isArray(data.results)) {
        setRunError(data.error || "Execution failed.");
        return;
      }
      setRunResult(data as RunSummaryResponse);
      etagRef.current = null;
      void fetchSpace(true);
    } catch {
      setRunError("Network error while running tests.");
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
    let nextCases: SpaceTestCase[];
    if (exists) {
      nextCases = testCases;
    } else {
      if (nonEmpty.length >= 10) {
        setNotice("Test runner holds up to 10 cases — replaced the oldest case.");
      }
      nextCases = [
        { id: `ex-${Date.now()}`, input: example.input, expected: example.output },
        ...nonEmpty,
      ].slice(0, 10);
      persistTestCases(nextCases);
    }
    setDockTab("tests");
    setMobileTab("dock");
    void handleRunTests(nextCases);
  };

  const handleCopyText = async (text: string, which: "code" | "peer" | "invite" | "id") => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === "code") {
        setCopiedCode(true);
        copyTimersRef.current.push(setTimeout(() => setCopiedCode(false), 1600));
      } else if (which === "peer") {
        setCopiedPeerCode(true);
        copyTimersRef.current.push(setTimeout(() => setCopiedPeerCode(false), 1600));
      } else if (which === "invite") {
        setCopiedInvite(true);
        copyTimersRef.current.push(setTimeout(() => setCopiedInvite(false), 1600));
      } else {
        setCopiedId(true);
        copyTimersRef.current.push(setTimeout(() => setCopiedId(false), 1600));
      }
    } catch {
      setActionError("Could not copy to clipboard.");
    }
  };

  const handleLeave = async () => {
    if (!spaceClosedRef.current) {
      await flushCodeSave();
      await fetch(`/api/spaces/${code}/leave`, { method: "POST" }).catch(() => undefined);
    }
    router.push("/spaces");
  };

  const handleCloseSpace = async () => {
    setClosingSpace(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/spaces/${code}/close`, { method: "POST" });
      if (res.ok) {
        spaceClosedRef.current = true;
        router.push("/spaces");
      } else {
        setConfirmClose(false);
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setActionError(data.error || "Could not close space.");
      }
    } catch {
      setConfirmClose(false);
      setActionError("Network error while closing space.");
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
        const timerRunning =
          !spaceClosed && Boolean(startMs && endMs && syncedNowMs < endMs);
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
          secondsToDiscuss: timerEnded
            ? 0
            : startMs
              ? Math.max(0, 30 * 60 - elapsedSec)
              : 30 * 60,
        };
      })()
    : null;

  useEffect(() => {
    if (liveSpace?.timerEnded && !space?.codesRevealed && !spaceClosed) {
      void flushCodeSave().then(() => fetchSpace(true));
    }
  }, [fetchSpace, flushCodeSave, liveSpace?.timerEnded, space?.codesRevealed, spaceClosed]);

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
          <h1 className="mt-2 font-serif text-2xl font-medium">
            {joinMeta.spaceName ? `Join ${joinMeta.spaceName}` : "Join this space"}
          </h1>
          <p className="mt-1.5 text-sm text-[var(--text-muted)]">
            Pick a temporary name so friends can recognize your test scores and code after the timer ends.
          </p>
          <label htmlFor="join-here-nick" className="mt-4 flex items-center justify-between text-xs font-medium text-[var(--text-muted)]">
            <span>Temporary name</span>
            <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--accent)]">
              Required
            </span>
          </label>
          <input
            id="join-here-nick"
            type="text"
            value={joinNick}
            onChange={(e) => setJoinNick(e.target.value)}
            maxLength={24}
            required
            placeholder="Your name (e.g. Rohan)"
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
          <p className="text-sm font-medium">{actionError || "Space not found."}</p>
          <Link
            href="/spaces"
            className="mt-4 inline-flex items-center gap-1.5 text-sm text-[var(--accent)]"
          >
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

  const runBadge = runResult
    ? runResult.compileError
      ? "CE"
      : runResult.gradedCount > 0
        ? `${runResult.passedCount}/${runResult.gradedCount}`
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

      {floatingReactions.length > 0 && (
        <div
          aria-live="polite"
          className="pointer-events-none fixed right-4 top-28 z-40 flex flex-col items-end gap-2"
        >
          {floatingReactions.map((rx) => (
            <div
              key={rx.id}
              className="fcp-fade-up ed-card flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm shadow-sm"
            >
              <span className="text-xl leading-none">{rx.emoji}</span>
              <span className="font-mono text-xs text-[var(--text-muted)]">{rx.handle}</span>
            </div>
          ))}
        </div>
      )}

      <header className="shrink-0 border-b border-[var(--border)] bg-[var(--bg)]">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/spaces"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]"
              aria-label="Back to spaces"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <Link href="/" className="hidden sm:inline-flex" aria-label="F*cp home">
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
                  {copiedId ? (
                    <Check className="h-3 w-3 text-[var(--success)]" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {copiedId ? "Copied" : liveSpace.code}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyText(`${window.location.origin}/spaces/${liveSpace.code}`, "invite")
                  }
                  className="hidden rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--text)] sm:inline-flex"
                >
                  {copiedInvite ? "Link copied" : "Copy link"}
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
              <div
                className="hidden items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5 text-[11px] xl:inline-flex"
                role="group"
                aria-label="Pane width presets"
              >
                <button
                  type="button"
                  onClick={() => setSplitPct(65)}
                  aria-pressed={splitPct >= 60}
                  className={`rounded px-2 py-1 ${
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
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 ${
                    splitPct > 40 && splitPct < 60
                      ? "bg-[var(--surface-subtle)] font-medium text-[var(--text)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  <Columns2 className="h-3 w-3" /> Split
                </button>
                <button
                  type="button"
                  onClick={() => setSplitPct(35)}
                  aria-pressed={splitPct <= 40}
                  className={`rounded px-2 py-1 ${
                    splitPct <= 40
                      ? "bg-[var(--surface-subtle)] font-medium text-[var(--text)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  Code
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

            {liveSpace.isOwner &&
              !spaceClosed &&
              (confirmClose ? (
                <div className="inline-flex items-center gap-1 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-2 py-1 text-xs">
                  <button
                    type="button"
                    disabled={closingSpace}
                    onClick={() => void handleCloseSpace()}
                    className="ed-btn-danger rounded px-2 py-0.5 font-medium disabled:opacity-50"
                  >
                    {closingSpace ? "Deleting…" : "Delete?"}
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
                  onClick={() => setConfirmClose(true)}
                  className="rounded-lg border border-[var(--danger)]/40 px-2.5 py-1.5 text-xs font-medium text-[var(--danger)] transition hover:bg-[var(--danger-soft)]"
                  title="Close space and erase all room data"
                >
                  Close
                </button>
              ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {liveSpace.isOwner && !spaceClosed ? (
              <form onSubmit={handleLoadProblem} className="flex items-center gap-1.5">
                <label htmlFor="space-header-problem" className="sr-only">
                  Codeforces problem ID
                </label>
                <input
                  id="space-header-problem"
                  type="text"
                  value={problemInput}
                  onChange={(e) => setProblemInput(e.target.value)}
                  placeholder="Problem ID (1750C)"
                  className="w-32 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-xs outline-none focus:border-[var(--accent)] sm:w-40"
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

            {liveSpace.isOwner && !liveSpace.startedAt && !spaceClosed && (
              <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Round duration">
                <Clock className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                {DURATION_PRESETS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    aria-pressed={durationDraft === mins}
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
              <div ref={emojiMenuRef} className="relative flex items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5">
                {QUICK_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    disabled={sendingEmoji}
                    onClick={() => void handleSendEmoji(emoji)}
                    aria-label={`Send ${EMOJI_LABELS[emoji]} reaction`}
                    title={`Send ${EMOJI_LABELS[emoji]}`}
                    className="rounded px-1 py-0.5 text-sm leading-none transition hover:scale-110 hover:bg-[var(--surface-subtle)]"
                  >
                    {emoji}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setEmojiMenuOpen((open) => !open)}
                  aria-expanded={emojiMenuOpen}
                  aria-label="More reactions"
                  className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--surface-subtle)] hover:text-[var(--text)]"
                >
                  <SmilePlus className="h-3.5 w-3.5" />
                </button>
                {emojiMenuOpen && (
                  <div
                    role="menu"
                    aria-label="All reactions"
                    className="ed-card absolute right-0 top-9 z-40 grid w-52 grid-cols-5 gap-1 rounded-xl p-2 shadow-md"
                  >
                    {FUNNY_EMOJIS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        role="menuitem"
                        disabled={sendingEmoji}
                        onClick={() => void handleSendEmoji(emoji)}
                        aria-label={`Send ${EMOJI_LABELS[emoji]} reaction`}
                        title={EMOJI_LABELS[emoji]}
                        className="rounded-lg p-1.5 text-base leading-none transition hover:bg-[var(--surface-subtle)]"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {liveSpace.problem && !liveSpace.startedAt && !spaceClosed ? (
              liveSpace.isOwner ? (
                <button
                  type="button"
                  onClick={() => void handleStartTimer()}
                  disabled={startingTimer}
                  className="ed-btn-accent inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium disabled:opacity-60"
                >
                  <Play className="h-3 w-3" />
                  {startingTimer ? "Starting…" : `Start (${durationDraft}m)`}
                </button>
              ) : (
                <span className="font-mono text-xs text-[var(--text-muted)]">
                  Waiting for host · {liveSpace.durationMinutes}m
                </span>
              )
            ) : liveSpace.timerRunning ? (
              <div className="inline-flex items-center gap-1.5 rounded-md border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-[var(--accent)]">
                <Clock className="h-3 w-3" />
                <span>{formatClock(liveSpace.remainingSeconds)} left</span>
                {liveSpace.isOwner && (
                  <button
                    type="button"
                    onClick={() => void handleResetTimer()}
                    aria-label={confirmTimerReset ? "Confirm reset round timer" : "Reset round timer"}
                    title={confirmTimerReset ? "Click again to reset round timer" : "Reset timer"}
                    className={`rounded px-1 text-[11px] transition ${
                      confirmTimerReset
                        ? "ed-btn-danger font-sans font-medium"
                        : "text-[var(--text-muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    {confirmTimerReset ? "Reset?" : <RotateCcw className="h-3 w-3" />}
                  </button>
                )}
              </div>
            ) : liveSpace.timerEnded ? (
              <div className="inline-flex items-center gap-1.5 rounded-md border border-[var(--success)]/40 bg-[var(--success-soft)] px-2.5 py-1 font-mono text-xs font-medium text-[var(--success)]">
                <span>
                  {liveSpace.codesRevealed
                    ? "Time's up · Codes unlocked"
                    : "Time's up · Unlocking codes…"}
                </span>
                {liveSpace.isOwner && !spaceClosed && (
                  <button
                    type="button"
                    onClick={() => void handleResetTimer()}
                    aria-label={confirmTimerReset ? "Confirm reset round" : "Reset round"}
                    title={confirmTimerReset ? "Click again to reset round" : "Reset round"}
                    className={`rounded px-1 text-[11px] transition ${
                      confirmTimerReset
                        ? "ed-btn-danger font-sans font-medium"
                        : "text-[var(--text-muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    {confirmTimerReset ? "Reset?" : <RotateCcw className="h-3 w-3" />}
                  </button>
                )}
              </div>
            ) : null}
          </div>
        </div>

        {spaceClosed && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--warn)]/40 bg-[var(--warn-soft)] px-4 py-2 text-xs text-[var(--warn)]"
          >
            <span className="font-medium">
              {connError || "This space was closed or expired."} Your editor is read-only so you can copy your code before leaving.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyText(cppCode, "code")}
                className="inline-flex items-center gap-1 rounded border border-[var(--warn)]/40 bg-[var(--surface)] px-2.5 py-1 font-medium text-[var(--text)]"
              >
                {copiedCode ? <Check className="h-3 w-3 text-[var(--success)]" /> : <Copy className="h-3 w-3" />}
                {copiedCode ? "Copied" : "Copy code"}
              </button>
              <Link
                href="/spaces"
                className="rounded border border-[var(--warn)]/40 px-2.5 py-1 font-medium hover:underline"
              >
                Back to spaces
              </Link>
            </div>
          </div>
        )}

        {!spaceClosed && connError && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 border-t border-[var(--warn)]/30 bg-[var(--warn-soft)] px-4 py-1.5 text-xs text-[var(--warn)]"
          >
            <span>{connError}</span>
            <button
              type="button"
              onClick={() => void fetchSpace(true)}
              className="font-medium underline"
            >
              Retry
            </button>
          </div>
        )}

        {actionError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 border-t border-[var(--danger)]/30 bg-[var(--danger-soft)] px-4 py-1.5 text-xs text-[var(--danger)]"
          >
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              aria-label="Dismiss error"
              className="shrink-0 opacity-80 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-1.5 text-xs text-[var(--text-muted)]"
          >
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss notice"
              className="shrink-0 opacity-80 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {liveSpace.problem && (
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
                <span>{t === "problem" ? "Problem" : t === "code" ? "Code" : "Tests & Codes"}</span>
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

      {!liveSpace.problem ? (
        <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-5 py-12">
          <div className="ed-card rounded-2xl p-7 text-center">
            <p className="font-mono text-xs uppercase tracking-[0.16em] text-[var(--text-muted)]">
              Space ID · {liveSpace.code}
            </p>
            <h2 className="mt-2 font-serif text-2xl font-medium">
              {liveSpace.isOwner
                ? "Pick a Codeforces problem to start"
                : "Waiting for host to load a problem"}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
              Share{" "}
              <span className="font-mono font-medium text-[var(--text)]">{liveSpace.code}</span>{" "}
              with up to {liveSpace.maxMembers - 1} friends. Everyone joins on the same{" "}
              {liveSpace.durationMinutes}-minute clock once the host clicks Start.
            </p>
            <div className="mt-4 flex justify-center">
              <button
                type="button"
                onClick={() =>
                  void handleCopyText(
                    `${window.location.origin}/spaces/${liveSpace.code}`,
                    "invite"
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
              >
                {copiedInvite ? (
                  <Check className="h-3.5 w-3.5 text-[var(--success)]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedInvite ? "Invite link copied" : "Copy invite link"}
              </button>
            </div>
            {liveSpace.isOwner && !spaceClosed && (
              <>
                <form onSubmit={handleLoadProblem} className="mt-5 flex gap-2">
                  <label htmlFor="space-lobby-problem" className="sr-only">
                    Codeforces problem ID
                  </label>
                  <input
                    id="space-lobby-problem"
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
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <span className="text-xs text-[var(--text-muted)]">Quick load:</span>
                  {QUICK_PROBLEMS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      disabled={loadingProblem}
                      onClick={() => void loadProblemById(p.id)}
                      className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 font-mono text-xs transition hover:border-[var(--accent)] disabled:opacity-50"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </>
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
                  <h2 className="text-sm font-semibold">
                    Paste statement for {liveSpace.problem.key}
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      statementDirtyRef.current = false;
                      setStatementDraft(savedStatementRef.current);
                      setEditingStatement(false);
                    }}
                    className="rounded-md border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--text-muted)]"
                  >
                    Cancel
                  </button>
                </div>
                <label htmlFor="space-stmt-editor" className="sr-only">
                  Problem statement text
                </label>
                <textarea
                  id="space-stmt-editor"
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
                    disabled={
                      savingStatement ||
                      (!statementDraft.trim() && !liveSpace.problem.structuredStatement)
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
                running={running}
                onFontSizeChange={setFontSize}
                onEditClick={() => {
                  setStatementDraft(savedStatementRef.current);
                  setEditingStatement(true);
                }}
                onRetryNotes={() =>
                  void handleSaveStatement({
                    extractSamples: false,
                    refreshEditorial: true,
                    useSavedStatement: true,
                  })
                }
                onRunExample={handleRunExample}
              />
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
            className="hidden w-2 shrink-0 cursor-col-resize items-center justify-center border-r border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--accent-soft)] focus-visible:bg-[var(--accent-soft)] lg:flex"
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
                  <span
                    role="status"
                    className={`inline-block w-20 shrink-0 font-mono text-[11px] ${
                      saveState === "error" ? "text-[var(--danger)]" : "text-[var(--text-soft)]"
                    }`}
                  >
                    {spaceClosed
                      ? "Read-only"
                      : saveState === "saving"
                        ? "Saving…"
                        : saveState === "saved"
                          ? "Saved"
                          : saveState === "error"
                            ? "Save failed"
                            : ""}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={running || spaceClosed}
                    onClick={() => void handleRunTests()}
                    className="ed-btn-accent inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium disabled:opacity-60"
                    title="Run all tests (Ctrl/Cmd+Enter)"
                  >
                    {running ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Play className="h-3 w-3" />
                    )}
                    <span>{running ? "Running…" : "Run"}</span>
                    <kbd className="ed-kbd ml-0.5 hidden bg-black/15 text-current sm:inline">
                      ⌘/Ctrl+↵
                    </kbd>
                  </button>
                  <button
                    type="button"
                    disabled={spaceClosed}
                    onClick={handleBeautifyCode}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-50"
                    title="Format C++ code (Shift+Alt+F)"
                  >
                    <AlignLeft className="h-3 w-3" /> Beautify
                  </button>
                  <button
                    type="button"
                    disabled={spaceClosed}
                    onClick={handleCodeReset}
                    title={confirmCodeReset ? "Click again to restore template" : "Reset to C++ template"}
                    className={`rounded-md border px-2 py-1 text-xs transition disabled:opacity-50 ${
                      confirmCodeReset
                        ? "ed-btn-danger border-[var(--danger)] font-medium"
                        : "border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    {confirmCodeReset ? "Reset?" : "Reset"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyText(cppCode, "code")}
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
                    readOnly: spaceClosed,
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
              className="hidden h-2 shrink-0 cursor-row-resize items-center justify-center border-y border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--accent-soft)] focus-visible:bg-[var(--accent-soft)] lg:flex"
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
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${
                      dockTab === "tests"
                        ? "border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                        : "text-[var(--text-muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    <FlaskConical className="h-3.5 w-3.5" />
                    Tests ({testCases.length})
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
                    role="tab"
                    aria-selected={dockTab === "codes"}
                    onClick={() => setDockTab("codes")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${
                      dockTab === "codes"
                        ? "border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                        : "text-[var(--text-muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    {liveSpace.codesRevealed ? (
                      <Code2 className="h-3.5 w-3.5 text-[var(--success)]" />
                    ) : (
                      <Lock className="h-3.5 w-3.5" />
                    )}
                    Codes
                  </button>
                </div>

                {dockTab === "tests" && !spaceClosed && (
                  <button
                    type="button"
                    disabled={testCases.length >= 10}
                    onClick={() =>
                      persistTestCases([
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
                        onClick={() => void handleCopyText(cppCode, "code")}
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
                            {testCases.length > 1 && !spaceClosed && (
                              <button
                                type="button"
                                onClick={() => {
                                  clearResultForCase(tc.id);
                                  persistTestCases(testCases.filter((item) => item.id !== tc.id));
                                }}
                                aria-label={`Remove case ${idx + 1}`}
                                className="text-[var(--text-muted)] hover:text-[var(--danger)]"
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
                              disabled={spaceClosed}
                              onChange={(e) => {
                                clearResultForCase(tc.id);
                                persistTestCases(
                                  testCases.map((item) =>
                                    item.id === tc.id ? { ...item, input: e.target.value } : item
                                  )
                                );
                              }}
                              placeholder="Input"
                              rows={2}
                              className="w-full rounded border border-[var(--border)] bg-[var(--surface)] p-2 font-mono text-xs outline-none focus:border-[var(--accent)] disabled:opacity-70"
                            />
                            <textarea
                              data-fcp-test-input="true"
                              aria-label={`Case ${idx + 1} expected output`}
                              value={tc.expected}
                              disabled={spaceClosed}
                              onChange={(e) => {
                                clearResultForCase(tc.id);
                                persistTestCases(
                                  testCases.map((item) =>
                                    item.id === tc.id
                                      ? { ...item, expected: e.target.value }
                                      : item
                                  )
                                );
                              }}
                              placeholder="Expected output"
                              rows={2}
                              className="w-full rounded border border-[var(--border)] bg-[var(--surface)] p-2 font-mono text-xs outline-none focus:border-[var(--accent)] disabled:opacity-70"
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
                    <div className="flex items-center gap-2">
                      {viewedMember?.code && (
                        <button
                          type="button"
                          onClick={() => void handleCopyText(viewedMember.code ?? "", "peer")}
                          className="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--text)]"
                        >
                          {copiedPeerCode ? (
                            <Check className="h-3 w-3 text-[var(--success)]" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          {copiedPeerCode ? "Copied" : "Copy code"}
                        </button>
                      )}
                      <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                        Read-only
                      </span>
                    </div>
                  </div>
                  {viewedMember?.code ? (
                    <div className="relative min-h-0 flex-1 overflow-hidden">
                      <MonacoEditor
                        height="100%"
                        language="cpp"
                        theme={isLight ? FCP_LIGHT_THEME : FCP_DARK_THEME}
                        beforeMount={registerFcpMonacoThemes}
                        value={viewedMember.code}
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
                    <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-[var(--text-muted)]">
                      {viewedMember
                        ? `${viewedMember.handle} hasn't written any code yet.`
                        : "No member selected."}
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}

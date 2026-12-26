"use client";

import { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  BookOpen,
  Check,
  Copy,
  Eye,
  EyeOff,
  Flag,
  Lightbulb,
  Loader2,
  Lock,
  MessageSquare,
  Mic,
  RefreshCw,
  ScanText,
  Send,
  Square,
  Unlock,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  base64AudioToBlobUrl,
  getSharedAudio,
  LiveVoiceOverlay,
  toSpeakableText,
  unlockVoiceAudio,
} from "@/components/Voice/LiveVoiceOverlay";
import type { ChatLang } from "@/lib/types";
import { CfRichBlock } from "./CfRichText";
import {
  formatClock,
  type SoloContextPayload,
  type SoloHint,
  type SoloLiveReview,
  type SoloMessage,
  type SoloView,
} from "./soloTypes";

interface SoloAiPanelProps {
  solo: SoloView;
  soloContext?: SoloContextPayload | null;
  currentCode: string;
  getLatestCode?: () => string;
  watchEnabled?: boolean;
  onToggleWatch?: () => void;
  liveReview?: SoloLiveReview | null;
  reviewLoading?: boolean;
  onRunReviewNow?: () => void;
  visionNotes?: string;
  visionScanning?: boolean;
  onScanNotesFile?: (file: File) => Promise<void>;
  onClearVisionNotes?: () => void;
  onRefresh: () => Promise<void>;
  onApplySolo: (next: SoloView) => void;
  onHintSaved?: (hint: SoloHint) => void;
  onMessagesAppended?: (userMessage: SoloMessage, assistantMessage: SoloMessage) => void;
  onToggleDemoUnlock?: (nextUnlocked: boolean) => Promise<void>;
  onGiveUp: () => Promise<void>;
  onRetryNotes: () => Promise<void>;
}

const HINT_META: Array<{ level: 1 | 2 | 3; title: string; subtitle: string }> = [
  { level: 1, title: "Hint 1 · Nudge", subtitle: "Subtle observation" },
  { level: 2, title: "Hint 2 · Key idea", subtitle: "Core invariant or pattern" },
  { level: 3, title: "Hint 3 · Outline", subtitle: "Approach & complexity, no code" },
];

const LANG_KEY = "fcp-chat-lang-v2";

export function SoloAiPanel({
  solo,
  soloContext,
  currentCode,
  getLatestCode,
  watchEnabled = false,
  onToggleWatch,
  liveReview,
  reviewLoading = false,
  onRunReviewNow,
  visionNotes,
  visionScanning = false,
  onScanNotesFile,
  onClearVisionNotes,
  onRefresh,
  onApplySolo,
  onHintSaved,
  onMessagesAppended,
  onToggleDemoUnlock,
  onGiveUp,
  onRetryNotes,
}: SoloAiPanelProps) {
  const [tab, setTab] = useState<"hints" | "discuss" | "solution">("hints");
  const [givingUp, setGivingUp] = useState(false);
  const [chatLang, setChatLang] = useState<ChatLang>("english");
  const [hintLoading, setHintLoading] = useState<number | null>(null);
  const [hintError, setHintError] = useState<string | null>(null);
  const [localHints, setLocalHints] = useState<SoloHint[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [togglingDemo, setTogglingDemo] = useState(false);
  const [liveVoiceOpen, setLiveVoiceOpen] = useState(false);
  const [copiedSolution, setCopiedSolution] = useState(false);
  const audioUrlRef = useRef<string | null>(null);
  const speakAbortRef = useRef<AbortController | null>(null);
  const speakSeqRef = useRef(0);
  const listRef = useRef<HTMLDivElement | null>(null);
  const visionInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(LANG_KEY);
      if (saved === "hinglish" || saved === "hindi" || saved === "english") {
        setChatLang(saved);
      }
    } catch {
      return;
    }
  }, []);

  const changeLang = (next: ChatLang) => {
    setChatLang(next);
    try {
      window.localStorage.setItem(LANG_KEY, next);
    } catch {
      return;
    }
  };

  const stopAudio = () => {
    speakSeqRef.current += 1;
    if (speakAbortRef.current) {
      speakAbortRef.current.abort();
      speakAbortRef.current = null;
    }
    const el = typeof window !== "undefined" ? getSharedAudio() : null;
    if (el) {
      el.onended = null;
      el.onerror = null;
      el.pause();
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setSpeakingId(null);
  };

  useEffect(() => {
    stopAudio();
    setLocalHints([]);
    setHintError(null);
    setChatError(null);
    setDraft("");
    if (!solo.gaveUp) {
      setTab((prev) => (prev === "solution" ? "hints" : prev));
    }
  }, [solo.gaveUp, solo.problem?.key, solo.startedAt]);

  useEffect(() => {
    setLiveVoiceOpen(false);
  }, [solo.problem?.key, solo.startedAt]);

  useEffect(() => {
    if (solo.gaveUp) {
      setTab("solution");
    }
  }, [solo.gaveUp]);

  useEffect(() => {
    if (tab === "discuss" && !liveVoiceOpen && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [liveVoiceOpen, solo.messages.length, tab, sending]);

  useEffect(() => {
    return () => {
      stopAudio();
    };
  }, []);

  const hintMap = new Map<number, SoloHint>();
  for (const h of solo.hints) hintMap.set(h.level, h);
  for (const h of localHints) hintMap.set(h.level, h);

  const handleGiveUpClick = async () => {
    setGivingUp(true);
    try {
      await onGiveUp();
      setTab("solution");
    } finally {
      setGivingUp(false);
    }
  };

  const toggleDemoUnlock = async (nextUnlocked: boolean) => {
    setTogglingDemo(true);
    try {
      if (onToggleDemoUnlock) {
        await onToggleDemoUnlock(nextUnlocked);
        return;
      }
      const res = await fetch("/api/solo/unlock-mode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ demoUnlocked: nextUnlocked }),
      });
      const data = (await res.json().catch(() => ({}))) as { solo?: SoloView; error?: string };
      if (!res.ok || !data.solo) {
        setHintError(data.error || "Could not update unlock state.");
        return;
      }
      onApplySolo(data.solo);
    } catch {
      setHintError("Network error while unlocking.");
    } finally {
      setTogglingDemo(false);
    }
  };

  const requestHint = async (level: 1 | 2 | 3) => {
    setHintLoading(level);
    setHintError(null);
    try {
      const res = await fetch("/api/solo/hint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          level,
          chatLang,
          currentCode,
          problemKey: solo.problem?.key,
          soloContext: soloContext ?? undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { hint?: SoloHint; error?: string };
      if (!res.ok || !data.hint) {
        setHintError(data.error || "Could not load hint.");
        return;
      }
      setLocalHints((prev) => [...prev.filter((h) => h.level !== level), data.hint!]);
      if (onHintSaved) {
        onHintSaved(data.hint);
      } else {
        await onRefresh();
      }
    } catch {
      setHintError("Network error while fetching hint.");
    } finally {
      setHintLoading(null);
    }
  };

  const speakText = async (msgId: string, text: string) => {
    if (speakingId === msgId) {
      stopAudio();
      return;
    }
    unlockVoiceAudio();
    stopAudio();
    const mySeq = speakSeqRef.current;
    const controller = new AbortController();
    speakAbortRef.current = controller;
    setSpeakingId(msgId);
    setChatError(null);
    try {
      const spoken = toSpeakableText(text);
      if (!spoken) {
        stopAudio();
        return;
      }
      const res = await fetch("/api/ai/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: spoken, chatLang }),
        signal: controller.signal,
      });
      if (mySeq !== speakSeqRef.current) return;
      const data = (await res.json().catch(() => ({}))) as {
        audioBase64?: string;
        mimeType?: string;
        error?: string;
      };
      if (!res.ok || !data.audioBase64) {
        setChatError(data.error || "Could not play audio reply.");
        stopAudio();
        return;
      }
      const url = base64AudioToBlobUrl(data.audioBase64, data.mimeType || "audio/mpeg");
      audioUrlRef.current = url;
      const audio = getSharedAudio();
      audio.muted = false;
      audio.src = url;
      audio.onended = () => {
        if (mySeq === speakSeqRef.current) stopAudio();
      };
      audio.onerror = () => {
        if (mySeq === speakSeqRef.current) stopAudio();
      };
      await audio.play();
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (mySeq === speakSeqRef.current) {
        setChatError("Audio playback blocked. Tap Play again.");
        stopAudio();
      }
    }
  };

  const sendMessage = async (text: string) => {
    const clean = text.trim();
    if (!clean || sending) return;
    setSending(true);
    setChatError(null);
    try {
      const res = await fetch("/api/solo/discuss", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: clean,
          chatLang,
          currentCode,
          problemKey: solo.problem?.key,
          isVoice: false,
          soloContext: soloContext ?? undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        userMessage?: SoloMessage;
        assistantMessage?: SoloMessage;
        error?: string;
      };
      if (!res.ok) {
        setChatError(data.error || "Could not send message.");
        return;
      }
      setDraft("");
      if (onMessagesAppended && data.userMessage && data.assistantMessage) {
        onMessagesAppended(data.userMessage, data.assistantMessage);
      } else {
        await onRefresh();
      }
      if (autoSpeak && data.assistantMessage) {
        void speakText(data.assistantMessage.id, data.assistantMessage.content);
      }
    } catch {
      setChatError("Network error. Please try sending again.");
    } finally {
      setSending(false);
    }
  };

  const openLiveVoice = () => {
    unlockVoiceAudio();
    stopAudio();
    setTab("discuss");
    setLiveVoiceOpen(true);
  };

  const handleCopySolution = async () => {
    if (!solo.solution) return;
    const text = [
      solo.solution.summary,
      solo.solution.observations.map((o) => `- ${o}`).join("\n"),
      solo.solution.algorithm,
      solo.solution.complexity,
      solo.solution.pitfalls.map((p) => `- ${p}`).join("\n"),
      solo.solution.officialEditorial ?? "",
    ]
      .filter(Boolean)
      .join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSolution(true);
      setTimeout(() => setCopiedSolution(false), 1500);
    } catch {
      return;
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[var(--surface)]">
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 overflow-x-auto overflow-y-hidden border-b border-[var(--border)] px-3 whitespace-nowrap">
        <div role="tablist" aria-label="Tutor panel" className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "hints"}
            onClick={() => setTab("hints")}
            className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium transition ${
              tab === "hints"
                ? "bg-[var(--surface-subtle)] text-[var(--accent)]"
                : "text-[var(--text-muted)] hover:text-[var(--text)]"
            }`}
          >
            {solo.hintsUnlocked ? <Lightbulb className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
            Hints
            {!solo.hintsUnlocked && (
              <span className="font-mono text-[10px] tabular-nums">
                {formatClock(solo.secondsToHints)}
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "discuss"}
            onClick={() => setTab("discuss")}
            className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium transition ${
              tab === "discuss"
                ? "bg-[var(--surface-subtle)] text-[var(--accent)]"
                : "text-[var(--text-muted)] hover:text-[var(--text)]"
            }`}
          >
            {solo.discussUnlocked ? (
              <MessageSquare className="h-3.5 w-3.5" />
            ) : (
              <Lock className="h-3.5 w-3.5" />
            )}
            Discuss
            {!solo.discussUnlocked && (
              <span className="font-mono text-[10px] tabular-nums">
                {formatClock(solo.secondsToDiscuss)}
              </span>
            )}
          </button>
          {solo.gaveUp && (
            <button
              type="button"
              role="tab"
              aria-selected={tab === "solution"}
              onClick={() => setTab("solution")}
              className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium transition ${
                tab === "solution"
                  ? "bg-[var(--surface-subtle)] text-[var(--success)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              Solution
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {tab === "discuss" && solo.discussUnlocked && !liveVoiceOpen && (
            <>
              <button
                type="button"
                onClick={openLiveVoice}
                className="ed-btn-accent inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition"
              >
                <AudioLines className="h-3 w-3" />
                Voice
              </button>
              <button
                type="button"
                onClick={() => setAutoSpeak((v) => !v)}
                aria-label={autoSpeak ? "Mute auto-speak" : "Enable auto-speak"}
                title={autoSpeak ? "Auto-speak on" : "Auto-speak off"}
                className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                {autoSpeak ? (
                  <Volume2 className="h-3.5 w-3.5 text-[var(--accent)]" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5" />
                )}
              </button>
            </>
          )}

          {onToggleWatch && solo.problem && (
            <button
              type="button"
              onClick={onToggleWatch}
              aria-pressed={watchEnabled}
              title={
                watchEnabled
                  ? "Live code watch on — Simran reviews your code as you pause"
                  : "Turn on live code watch"
              }
              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium transition ${
                watchEnabled
                  ? "border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              {watchEnabled ? <Eye className="h-2.5 w-2.5" /> : <EyeOff className="h-2.5 w-2.5" />}
              Watch
            </button>
          )}

          {!solo.gaveUp && !solo.demoUnlocked && solo.problem && (
            <button
              type="button"
              onClick={() => void toggleDemoUnlock(true)}
              disabled={togglingDemo}
              className="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-muted)] transition hover:text-[var(--text)] disabled:opacity-50"
              title="Skip the practice timer and open hints & voice immediately"
            >
              <Unlock className="h-2.5 w-2.5" />
              Unlock early
            </button>
          )}

          <div
            role="group"
            aria-label="Tutor language"
            className="inline-flex rounded border border-[var(--border)] bg-[var(--surface-subtle)] p-0.5 text-[10px]"
          >
            {(
              [
                ["english", "EN"],
                ["hinglish", "Hin+En"],
                ["hindi", "HI"],
              ] as Array<[ChatLang, string]>
            ).map(([code, label]) => (
              <button
                key={code}
                type="button"
                onClick={() => changeLang(code)}
                className={`rounded px-1.5 py-0.5 font-medium transition ${
                  chatLang === code
                    ? "bg-[var(--surface)] text-[var(--text)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {!liveVoiceOpen && watchEnabled && (reviewLoading || liveReview) && (
        <div
          className={`flex shrink-0 items-start justify-between gap-2 border-b border-[var(--border)] px-3 py-1.5 text-[11px] ${
            liveReview?.status === "bug"
              ? "bg-[var(--danger-soft)] text-[var(--danger)]"
              : liveReview?.status === "edge_case"
                ? "bg-[var(--warn-soft)] text-[var(--warn)]"
                : liveReview?.status === "ok"
                  ? "bg-[var(--success-soft)] text-[var(--success)]"
                  : "bg-[var(--surface-subtle)] text-[var(--text-muted)]"
          }`}
        >
          <div className="min-w-0 flex-1">
            {reviewLoading ? (
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="h-3 w-3 animate-spin" /> Checking your C++ code…
              </span>
            ) : liveReview ? (
              <>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wide">
                    {liveReview.lineHint ? `${liveReview.lineHint}` : "Code watch"}
                  </span>
                  <span className="font-medium">{liveReview.headline}</span>
                </div>
                <p className="mt-0.5 text-[11px] opacity-90">{liveReview.detail}</p>
              </>
            ) : null}
          </div>
          {onRunReviewNow && !reviewLoading && (
            <button
              type="button"
              onClick={onRunReviewNow}
              aria-label="Re-check code now"
              title="Re-check code now"
              className="shrink-0 rounded p-0.5 opacity-80 hover:opacity-100"
            >
              <RefreshCw className="h-3 w-3" />
            </button>
          )}
        </div>
      )}

      {tab === "solution" && solo.gaveUp ? (
        <div className="flex-1 overflow-y-auto p-3.5">
          {!solo.solution ? (
            <div className="ed-subtle space-y-3 rounded-xl p-3.5 text-xs text-[var(--text-muted)]">
              <div className="flex items-center justify-between gap-3">
                <span>
                  {solo.editorialStatus === "preparing"
                    ? "Preparing editorial breakdown…"
                    : "Editorial notes unavailable right now. You can still discuss the problem with Simran."}
                </span>
                {solo.editorialStatus === "error" && (
                  <button
                    type="button"
                    onClick={() => void onRetryNotes()}
                    className="shrink-0 font-medium text-[var(--accent)] hover:underline"
                  >
                    Retry
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={openLiveVoice}
                className="ed-btn-accent inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition"
              >
                <AudioLines className="h-3.5 w-3.5" />
                Discuss solution (Voice)
              </button>
            </div>
          ) : (
            <div className="space-y-3 font-serif text-[14.5px] leading-[1.62] text-[var(--text)]">
              <div className="flex flex-wrap items-center justify-between gap-2 font-sans">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={openLiveVoice}
                    className="ed-btn-accent inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition"
                  >
                    <AudioLines className="h-3.5 w-3.5" />
                    Discuss solution (Voice)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab("discuss")}
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
                  >
                    <MessageSquare className="h-3 w-3" />
                    Ask in chat
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopySolution()}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
                >
                  {copiedSolution ? (
                    <Check className="h-3 w-3 text-[var(--success)]" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {copiedSolution ? "Copied" : "Copy notes"}
                </button>
              </div>
              {solo.solution.summary && (
                <div className="ed-subtle rounded-xl p-3">
                  <p className="font-sans text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    Summary
                  </p>
                  <div className="mt-1.5">
                    <CfRichBlock text={solo.solution.summary} blockKey="sol-sum" />
                  </div>
                </div>
              )}
              {solo.solution.observations.length > 0 && (
                <div className="ed-subtle rounded-xl p-3">
                  <p className="font-sans text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    Key observations
                  </p>
                  <ul className="mt-1.5 list-disc space-y-1.5 pl-5">
                    {solo.solution.observations.map((obs, idx) => (
                      <li key={idx}>
                        <CfRichBlock text={obs} blockKey={`sol-obs-${idx}`} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {solo.solution.algorithm && (
                <div className="ed-subtle rounded-xl p-3">
                  <p className="font-sans text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    Approach
                  </p>
                  <div className="mt-1.5">
                    <CfRichBlock text={solo.solution.algorithm} blockKey="sol-alg" />
                  </div>
                </div>
              )}
              {solo.solution.complexity && (
                <div className="ed-subtle rounded-xl p-3">
                  <p className="font-sans text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    Complexity
                  </p>
                  <div className="mt-1.5">
                    <CfRichBlock text={solo.solution.complexity} blockKey="sol-cplx" />
                  </div>
                </div>
              )}
              {solo.solution.pitfalls.length > 0 && (
                <div className="ed-subtle rounded-xl p-3">
                  <p className="font-sans text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    Edge cases
                  </p>
                  <ul className="mt-1.5 list-disc space-y-1.5 pl-5">
                    {solo.solution.pitfalls.map((p, idx) => (
                      <li key={idx}>
                        <CfRichBlock text={p} blockKey={`sol-pit-${idx}`} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {solo.solution.officialEditorial && (
                <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)]/60 p-3.5">
                  <p className="mb-2 font-sans text-[10px] font-semibold uppercase tracking-wide text-[var(--accent)]">
                    {solo.editorialSource === "web_search"
                      ? "Editorial reference (web search)"
                      : "Official editorial"}
                  </p>
                  <CfRichBlock text={solo.solution.officialEditorial} blockKey="sol-off" />
                </div>
              )}
            </div>
          )}
        </div>
      ) : tab === "hints" ? (
        <div className="flex-1 overflow-y-auto p-3">
          {!solo.hintsUnlocked ? (
            <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-4 text-sm">
              <p className="font-medium text-[var(--text)]">Hints unlock at 20:00</p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Time left:{" "}
                <span className="font-mono tabular-nums text-[var(--text)]">
                  {formatClock(solo.secondsToHints)}
                </span>
                .
                {solo.editorialReady
                  ? " Tutor notes are ready."
                  : " Preparing notes in background."}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={givingUp}
                  onClick={() => void handleGiveUpClick()}
                  className="ed-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition disabled:opacity-50"
                >
                  <Flag className="h-3 w-3" />
                  {givingUp ? "Unlocking…" : "Give up & see solution"}
                </button>
                <button
                  type="button"
                  onClick={() => void toggleDemoUnlock(true)}
                  className="ed-btn-accent inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition"
                >
                  <Unlock className="h-3 w-3" />
                  Reveal hints now
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {hintError && (
                <p
                  role="alert"
                  className="rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]"
                >
                  {hintError}
                </p>
              )}
              {HINT_META.map((item) => {
                const existing = hintMap.get(item.level);
                return (
                  <div key={item.level} className="ed-subtle rounded-xl p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold text-[var(--text)]">{item.title}</p>
                        <p className="text-[11px] text-[var(--text-muted)]">{item.subtitle}</p>
                      </div>
                      {!existing && (
                        <button
                          type="button"
                          onClick={() => void requestHint(item.level)}
                          disabled={hintLoading !== null}
                          className="ed-btn-accent shrink-0 rounded-lg px-3 py-1 text-xs font-medium transition disabled:opacity-50"
                        >
                          {hintLoading === item.level ? "Thinking…" : "Reveal"}
                        </button>
                      )}
                    </div>
                    {existing && (
                      <div className="mt-2 font-serif text-[14.5px] leading-[1.6] text-[var(--text)]">
                        <CfRichBlock text={existing.content} blockKey={`hint-${item.level}`} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : !solo.discussUnlocked ? (
        <div className="flex-1 p-3">
          <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-4 text-sm">
            <p className="font-medium text-[var(--text)]">Discuss &amp; voice unlock at 30:00</p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Time left:{" "}
              <span className="font-mono tabular-nums text-[var(--text)]">
                {formatClock(solo.secondsToDiscuss)}
              </span>
              . Talk through your approach in Hinglish, Hindi, or English.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={givingUp}
                onClick={() => void handleGiveUpClick()}
                className="ed-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition disabled:opacity-50"
              >
                <Flag className="h-3 w-3" />
                {givingUp ? "Unlocking…" : "Give up & see solution"}
              </button>
              <button
                type="button"
                onClick={() => void toggleDemoUnlock(true)}
                className="ed-btn-accent inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition"
              >
                <Unlock className="h-3 w-3" />
                Open voice now
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div ref={listRef} className="flex-1 divide-y divide-[var(--border)] overflow-y-auto px-3">
            {solo.messages.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                Click <span className="font-medium text-[var(--text)]">Voice</span> to talk live, or type a question below.
              </p>
            ) : (
              solo.messages.map((msg) => (
                <div key={msg.id} className="py-2.5 text-sm">
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <span
                      className={
                        msg.role === "assistant"
                          ? "font-semibold text-[var(--accent)]"
                          : "font-medium text-[var(--text-muted)]"
                      }
                    >
                      {msg.role === "assistant"
                        ? "Sarvam Tutor"
                        : `You${msg.source === "voice" ? " · voice" : ""}`}
                    </span>
                    {msg.role === "assistant" && (
                      <button
                        type="button"
                        onClick={() => void speakText(msg.id, msg.content)}
                        className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text)]"
                      >
                        {speakingId === msg.id ? (
                          <Square className="h-3 w-3" />
                        ) : (
                          <Volume2 className="h-3 w-3" />
                        )}
                        <span>{speakingId === msg.id ? "Stop" : "Play"}</span>
                      </button>
                    )}
                  </div>
                  {msg.role === "assistant" ? (
                    <div className="font-serif text-[14.5px] leading-[1.6] text-[var(--text)]">
                      <CfRichBlock text={msg.content} blockKey={`msg-${msg.id}`} />
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap leading-relaxed text-[var(--text)]">
                      {msg.content}
                    </p>
                  )}
                </div>
              ))
            )}
            {sending && (
              <div className="flex items-center gap-2 py-2.5 text-xs text-[var(--text-muted)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
                Sarvam Tutor is thinking…
              </div>
            )}
          </div>

          {chatError && (
            <p
              role="alert"
              className="mx-3 mb-2 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3 py-1.5 text-xs text-[var(--danger)]"
            >
              {chatError}
            </p>
          )}

          {visionNotes && (
            <div className="mx-2 mb-1.5 flex items-center justify-between gap-2 rounded-lg border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] text-[var(--accent)]">
              <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                <ScanText className="h-3 w-3 shrink-0" />
                <span className="truncate">Vision scan attached ({visionNotes.length} chars)</span>
              </span>
              {onClearVisionNotes && (
                <button
                  type="button"
                  onClick={onClearVisionNotes}
                  aria-label="Remove Vision scan"
                  className="shrink-0 opacity-80 hover:opacity-100"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(draft);
            }}
            className="flex items-center gap-2 border-t border-[var(--border)] p-2"
          >
            <button
              type="button"
              onClick={openLiveVoice}
              aria-label="Start live duplex voice chat"
              title="Start live voice chat"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent)] transition hover:bg-[var(--accent)] hover:text-[var(--accent-ink)]"
            >
              <Mic className="h-4 w-4" />
            </button>
            {onScanNotesFile && (
              <>
                <input
                  ref={visionInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/tiff,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void onScanNotesFile(file);
                  }}
                />
                <button
                  type="button"
                  disabled={visionScanning}
                  onClick={() => visionInputRef.current?.click()}
                  aria-label="Scan handwritten notes or screenshot with Sarvam Vision"
                  title="Scan rough work, whiteboard, or code screenshot (Sarvam Vision)"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-muted)] transition hover:border-[var(--accent)]/50 hover:text-[var(--accent)] disabled:opacity-50"
                >
                  {visionScanning ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ScanText className="h-4 w-4" />
                  )}
                </button>
              </>
            )}
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              aria-label="Message Sarvam Tutor"
              placeholder="Explain your approach or ask where it fails…"
              className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5 text-sm text-[var(--text)] placeholder:text-[var(--text-soft)]"
            />
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              aria-label="Send message"
              className="ed-btn-accent inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition disabled:opacity-50"
            >
              {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            </button>
          </form>
        </div>
      )}

      {liveVoiceOpen && solo.discussUnlocked && (
        <div className="fixed bottom-4 right-4 z-40 h-60 w-[320px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)] shadow-xl">
          <LiveVoiceOverlay
            open={liveVoiceOpen}
            onClose={() => setLiveVoiceOpen(false)}
            discussUrl="/api/solo/discuss"
            problemLabel={solo.problem?.key ?? "Solo"}
            problemKey={solo.problem?.key}
            chatLang={chatLang}
            currentCode={currentCode}
            getLatestCode={getLatestCode}
            liveReview={watchEnabled ? liveReview : null}
            extraDiscussBody={soloContext ? { soloContext } : undefined}
            onTurnStart={watchEnabled && onRunReviewNow ? onRunReviewNow : undefined}
            onTurnComplete={(turn) => {
              if (onMessagesAppended && turn?.userMessage && turn?.assistantMessage) {
                onMessagesAppended(turn.userMessage, turn.assistantMessage);
                return;
              }
              return onRefresh();
            }}
          />
        </div>
      )}
    </div>
  );
}

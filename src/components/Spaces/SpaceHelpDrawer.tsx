"use client";

import { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  Lightbulb,
  Loader2,
  Lock,
  MessageSquare,
  Mic,
  Send,
  Square,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import { CfRichBlock } from "@/components/Solo/CfRichText";
import { FloatingVoiceWindow } from "@/components/Voice/FloatingVoiceWindow";
import {
  base64AudioToBlobUrl,
  getSharedAudio,
  LiveVoiceOverlay,
  toSpeakableText,
  unlockVoiceAudio,
} from "@/components/Voice/LiveVoiceOverlay";
import type { ChatLang } from "@/lib/types";
import { formatClock, type SpaceHint, type SpaceMessage, type SpaceView } from "./spaceTypes";

interface SpaceHelpDrawerProps {
  space: SpaceView;
  currentCode: string;
  onSpaceRefresh: () => Promise<void>;
}

const HINT_LABELS: Array<{ level: 1 | 2 | 3; title: string; subtitle: string }> = [
  { level: 1, title: "Hint 1 · Nudge", subtitle: "Subtle observation" },
  { level: 2, title: "Hint 2 · Key idea", subtitle: "Core invariant or pattern" },
  { level: 3, title: "Hint 3 · Outline", subtitle: "Approach & complexity, no code" },
];

const LANG_KEY = "fcp-chat-lang-v2";

export function SpaceHelpDrawer({ space, currentCode, onSpaceRefresh }: SpaceHelpDrawerProps) {
  const [tab, setTab] = useState<"hints" | "discuss">("hints");
  const [discussMode, setDiscussMode] = useState<"ai" | "peer">("ai");
  const [chatLang, setChatLang] = useState<ChatLang>("english");
  const [hintLoading, setHintLoading] = useState<number | null>(null);
  const [hintError, setHintError] = useState<string | null>(null);
  const [localHints, setLocalHints] = useState<SpaceHint[]>([]);
  const [draftMsg, setDraftMsg] = useState("");
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [liveVoiceOpen, setLiveVoiceOpen] = useState(false);
  const audioUrlRef = useRef<string | null>(null);
  const speakAbortRef = useRef<AbortController | null>(null);
  const speakSeqRef = useRef(0);
  const listRef = useRef<HTMLDivElement | null>(null);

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
    setLiveVoiceOpen(false);
    setLocalHints([]);
    setHintError(null);
    setChatError(null);
    setDraftMsg("");
  }, [space.problem?.key, space.startedAt]);

  useEffect(() => {
    if (discussMode === "peer") {
      stopAudio();
    }
  }, [discussMode]);

  useEffect(() => {
    if (tab === "discuss" && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [space.aiMessages.length, space.peerMessages.length, discussMode, tab, sending]);

  useEffect(() => {
    return () => {
      stopAudio();
    };
  }, []);

  const hintMap = new Map<number, SpaceHint>();
  for (const h of space.hints) hintMap.set(h.level, h);
  for (const h of localHints) hintMap.set(h.level, h);

  const requestHint = async (level: 1 | 2 | 3) => {
    setHintLoading(level);
    setHintError(null);
    try {
      const res = await fetch(`/api/spaces/${space.code}/hint`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          level,
          chatLang,
          currentCode,
          problemKey: space.problem?.key,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { hint?: SpaceHint; error?: string };
      if (!res.ok || !data.hint) {
        setHintError(data.error || "Could not load hint.");
        return;
      }
      setLocalHints((prev) => [...prev.filter((h) => h.level !== level), data.hint!]);
      await onSpaceRefresh();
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
      const res = await fetch(`/api/spaces/${space.code}/discuss`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: discussMode,
          content: clean,
          chatLang,
          currentCode,
          problemKey: space.problem?.key,
          isVoice: false,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        assistantMessage?: SpaceMessage;
        error?: string;
      };
      if (!res.ok) {
        setChatError(data.error || "Could not send message.");
        return;
      }
      setDraftMsg("");
      await onSpaceRefresh();
      if (discussMode === "ai" && autoSpeak && data.assistantMessage) {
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
    setDiscussMode("ai");
    setLiveVoiceOpen(true);
  };

  const activeMessages = discussMode === "ai" ? space.aiMessages : space.peerMessages;

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[var(--surface)]">
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 overflow-x-auto overflow-y-hidden border-b border-[var(--border)] px-3 whitespace-nowrap">
        <div role="tablist" aria-label="Room tutor tabs" className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "hints"}
            onClick={() => {
              setLiveVoiceOpen(false);
              setTab("hints");
            }}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition ${
              tab === "hints"
                ? "bg-[var(--surface-subtle)] text-[var(--accent)]"
                : "text-[var(--text-muted)] hover:text-[var(--text)]"
            }`}
          >
            {space.hintsUnlocked ? (
              <Lightbulb className="h-3.5 w-3.5" />
            ) : (
              <Lock className="h-3.5 w-3.5" />
            )}
            Hints
            {!space.hintsUnlocked && (
              <span className="font-mono text-[10px] tabular-nums">
                {formatClock(space.secondsToHints)}
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "discuss" && discussMode === "ai"}
            onClick={() => {
              setTab("discuss");
              setDiscussMode("ai");
            }}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition ${
              tab === "discuss" && discussMode === "ai"
                ? "bg-[var(--surface-subtle)] text-[var(--accent)]"
                : "text-[var(--text-muted)] hover:text-[var(--text)]"
            }`}
          >
            {space.discussUnlocked ? (
              <MessageSquare className="h-3.5 w-3.5" />
            ) : (
              <Lock className="h-3.5 w-3.5" />
            )}
            Tutor
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "discuss" && discussMode === "peer"}
            onClick={() => {
              setTab("discuss");
              setDiscussMode("peer");
            }}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition ${
              tab === "discuss" && discussMode === "peer"
                ? "bg-[var(--surface-subtle)] text-[var(--accent)]"
                : "text-[var(--text-muted)] hover:text-[var(--text)]"
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Room ({space.peerMessages.length})
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {tab === "discuss" && discussMode === "ai" && space.discussUnlocked && !liveVoiceOpen && (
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
                title={autoSpeak ? "Voice on" : "Muted"}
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

          <div
            role="group"
            aria-label="Language"
            className="inline-flex rounded border border-[var(--border)] bg-[var(--surface-subtle)] p-0.5 text-[10px]"
          >
            {(
              [
                ["hinglish", "Hin+En"],
                ["hindi", "HI"],
                ["english", "EN"],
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

      {tab === "hints" ? (
        <div className="flex-1 overflow-y-auto p-3">
          {!space.problem ? (
            <p className="text-sm text-[var(--text-muted)]">
              Waiting for the host to load a Codeforces problem.
            </p>
          ) : !space.startedAt ? (
            <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-4 text-sm text-[var(--text-muted)]">
              Hints unlock after{" "}
              <span className="font-mono text-[var(--text)]">
                {formatClock(space.secondsToHints)}
              </span>{" "}
              once the round starts (no early reveal during a round).
            </div>
          ) : !space.hintsUnlocked ? (
            <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-4 text-sm">
              <p className="font-medium text-[var(--text)]">Hints are locked during focus time</p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Unlocks in{" "}
                <span className="font-mono tabular-nums text-[var(--text)]">
                  {formatClock(space.secondsToHints)}
                </span>
                . Quick emoji reactions stay available in the header.
              </p>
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
              {HINT_LABELS.map((item) => {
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
                          className="ed-btn-accent shrink-0 rounded-lg px-3 py-1 text-xs font-medium disabled:opacity-50"
                        >
                          {hintLoading === item.level ? "Thinking…" : "Reveal"}
                        </button>
                      )}
                    </div>
                    {existing && (
                      <div className="mt-2 font-serif text-[14.5px] leading-[1.6] text-[var(--text)]">
                        <CfRichBlock text={existing.content} blockKey={`sp-hint-${item.level}`} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : !space.discussUnlocked ? (
        <div className="flex-1 p-3">
          <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-4 text-sm">
            <p className="font-medium text-[var(--text)]">
              Discussion opens when the timer ends or hits 30:00
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {space.startedAt
                ? `Unlocks in ${formatClock(space.secondsToDiscuss)}.`
                : "Host hasn't started the timer yet."}
            </p>
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div ref={listRef} className="flex-1 divide-y divide-[var(--border)] overflow-y-auto px-3">
            {activeMessages.length === 0 ? (
              <p className="py-5 text-center text-xs text-[var(--text-muted)]">
                {discussMode === "ai"
                  ? "Click Voice to talk live with Codi, or type below."
                  : "Share your approach with everyone in this space."}
              </p>
            ) : (
              activeMessages.map((msg) => (
                <div key={msg.id} className="py-2.5 text-sm">
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <span
                      className={
                        msg.role === "assistant"
                          ? "font-semibold text-[var(--accent)]"
                          : "font-medium text-[var(--text-muted)]"
                      }
                    >
                      {msg.authorHandle}
                      {msg.source === "voice" ? " · voice" : ""}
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
                      <CfRichBlock text={msg.content} blockKey={`sp-msg-${msg.id}`} />
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap leading-relaxed text-[var(--text)]">
                      {msg.content}
                    </p>
                  )}
                </div>
              ))
            )}
            {sending && discussMode === "ai" && (
              <div className="flex items-center gap-2 py-2.5 text-xs text-[var(--text-muted)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
                Codi is thinking…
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

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(draftMsg);
            }}
            className="flex items-center gap-2 border-t border-[var(--border)] p-2"
          >
            {discussMode === "ai" && (
              <button
                type="button"
                onClick={openLiveVoice}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent)] transition hover:bg-[var(--accent)] hover:text-[var(--accent-ink)]"
                title="Start live voice chat"
                aria-label="Start live duplex voice chat"
              >
                <Mic className="h-4 w-4" />
              </button>
            )}
            <input
              type="text"
              value={draftMsg}
              onChange={(e) => setDraftMsg(e.target.value)}
              aria-label={discussMode === "ai" ? "Message Codi" : "Message room"}
              placeholder={
                discussMode === "ai" ? "Talk through your approach…" : "Message your space…"
              }
              className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5 text-sm text-[var(--text)]"
            />
            <button
              type="submit"
              disabled={sending || !draftMsg.trim()}
              className="ed-btn-accent inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg disabled:opacity-50"
              aria-label="Send"
            >
              {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            </button>
          </form>
        </div>
      )}

      {liveVoiceOpen && space.discussUnlocked && (
        <FloatingVoiceWindow title="Codi · Live Voice">
          <LiveVoiceOverlay
            open={liveVoiceOpen}
            onClose={() => setLiveVoiceOpen(false)}
            discussUrl={`/api/spaces/${space.code}/discuss`}
            spaceCode={space.code}
            problemLabel={space.problem?.key ?? space.name}
            problemKey={space.problem?.key}
            chatLang={chatLang}
            currentCode={currentCode}
            extraDiscussBody={{ mode: "ai" }}
            onTurnComplete={onSpaceRefresh}
          />
        </FloatingVoiceWindow>
      )}
    </div>
  );
}

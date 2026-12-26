"use client";

import { useEffect, useRef, useState } from "react";
import { AudioLines, Lightbulb, Lock, MessageSquare, Mic, Send, Square, Users, Volume2, VolumeX } from "lucide-react";
import { CfRichBlock } from "@/components/Solo/CfRichText";
import { LiveVoiceOverlay, toSpeakableText } from "@/components/Voice/LiveVoiceOverlay";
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

export function SpaceHelpDrawer({ space, currentCode, onSpaceRefresh }: SpaceHelpDrawerProps) {
  const [tab, setTab] = useState<"hints" | "discuss">("hints");
  const [discussMode, setDiscussMode] = useState<"ai" | "peer">("ai");
  const [chatLang, setChatLang] = useState<ChatLang>("hinglish");
  const [hintLoading, setHintLoading] = useState<number | null>(null);
  const [hintError, setHintError] = useState<string | null>(null);
  const [localHints, setLocalHints] = useState<SpaceHint[]>([]);
  const [draftMsg, setDraftMsg] = useState("");
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [liveVoiceOpen, setLiveVoiceOpen] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setLocalHints([]);
    setHintError(null);
    setChatError(null);
  }, [space.problem?.key, space.startedAt]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [space.aiMessages.length, space.peerMessages.length, discussMode]);

  useEffect(() => {
    return () => {
      if (audioRef.current) audioRef.current.pause();
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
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
        body: JSON.stringify({ level, chatLang, currentCode }),
      });
      const data = (await res.json()) as { hint?: SpaceHint; error?: string };
      if (!res.ok || !data.hint) {
        setHintError(data.error || "Could not load hint.");
        return;
      }
      setLocalHints((prev) => [...prev.filter((h) => h.level !== level), data.hint!]);
      await onSpaceRefresh();
    } finally {
      setHintLoading(null);
    }
  };

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setSpeakingId(null);
  };

  const speakText = async (msgId: string, text: string) => {
    if (speakingId === msgId) {
      stopAudio();
      return;
    }
    stopAudio();
    setSpeakingId(msgId);
    try {
      const spoken = toSpeakableText(text);
      const res = await fetch("/api/ai/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: spoken, chatLang }),
      });
      if (!res.ok) {
        setSpeakingId(null);
        return;
      }
      const data = (await res.json()) as { audioBase64?: string };
      if (!data.audioBase64) {
        setSpeakingId(null);
        return;
      }
      const audio = new Audio(`data:audio/wav;base64,${data.audioBase64}`);
      audioRef.current = audio;
      audio.onended = () => setSpeakingId(null);
      audio.onerror = () => setSpeakingId(null);
      await audio.play();
    } catch {
      setSpeakingId(null);
    }
  };

  const sendMessage = async (text: string, isVoice: boolean = false) => {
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
          isVoice,
        }),
      });
      const data = (await res.json()) as { assistantMessage?: SpaceMessage; error?: string };
      if (!res.ok) {
        setChatError(data.error || "Could not send message.");
        return;
      }
      setDraftMsg("");
      await onSpaceRefresh();
      if (discussMode === "ai" && autoSpeak && data.assistantMessage) {
        void speakText(data.assistantMessage.id, data.assistantMessage.content);
      }
    } finally {
      setSending(false);
    }
  };

  const startVoice = async () => {
    setChatError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferred = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
      const mime = preferred.find(
        (t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t)
      );
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const recMime = recorder.mimeType || "audio/webm";
        const ext = recMime.includes("mp4") ? "mp4" : "webm";
        const blob = new Blob(chunksRef.current, { type: recMime });
        if (blob.size < 200) {
          setChatError("Audio clip was too short.");
          return;
        }
        setTranscribing(true);
        try {
          const form = new FormData();
          form.append("audio", blob, `voice.${ext}`);
          form.append("chatLang", chatLang);
          const res = await fetch("/api/ai/stt", { method: "POST", body: form });
          const data = (await res.json()) as { transcript?: string; error?: string };
          if (!res.ok || !data.transcript) {
            setChatError(data.error || "Could not transcribe voice.");
            return;
          }
          setDraftMsg(data.transcript);
          await sendMessage(data.transcript, true);
        } finally {
          setTranscribing(false);
        }
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setChatError("Microphone permission denied. Type your message instead.");
    }
  };

  const stopVoice = () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
    setRecording(false);
  };

  const activeMessages = discussMode === "ai" ? space.aiMessages : space.peerMessages;

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[var(--surface)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-3 py-1.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setTab("hints")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
              tab === "hints"
                ? "bg-[var(--surface-subtle)] text-[var(--accent)]"
                : "text-[var(--text-muted)] hover:text-[var(--text)]"
            }`}
          >
            {space.hintsUnlocked ? <Lightbulb className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
            Hints
            {!space.hintsUnlocked && (
              <span className="font-mono text-[11px]">{formatClock(space.secondsToHints)}</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab("discuss")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
              tab === "discuss"
                ? "bg-[var(--surface-subtle)] text-[var(--accent)]"
                : "text-[var(--text-muted)] hover:text-[var(--text)]"
            }`}
          >
            {space.discussUnlocked ? <MessageSquare className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
            Discuss
            {!space.discussUnlocked && (
              <span className="font-mono text-[11px]">{formatClock(space.secondsToDiscuss)}</span>
            )}
          </button>
        </div>

        <select
          value={chatLang}
          onChange={(e) => setChatLang(e.target.value as ChatLang)}
          aria-label="Language"
          className="rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-1 text-xs text-[var(--text)] outline-none"
        >
          <option value="hinglish">Hinglish</option>
          <option value="hindi">Hindi</option>
          <option value="english">English</option>
        </select>
      </div>

      {tab === "hints" ? (
        <div className="flex-1 overflow-y-auto p-3.5">
          {!space.problem ? (
            <p className="text-sm text-[var(--text-muted)]">Waiting for host to load a Codeforces problem.</p>
          ) : !space.startedAt ? (
            <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-4 text-sm text-[var(--text-muted)]">
              Hints unlock 20 minutes after the host starts the timer (or once the timer ends).
            </div>
          ) : !space.hintsUnlocked ? (
            <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-4 text-sm">
              <p className="font-medium text-[var(--text)]">Hints are locked during focus time</p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Unlocks in <span className="font-mono text-[var(--text)]">{formatClock(space.secondsToHints)}</span>. Send a funny emoji if you&apos;re stuck.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {hintError && (
                <p className="rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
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
                          className="ed-btn-accent shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                        >
                          {hintLoading === item.level ? "Thinking…" : "Reveal"}
                        </button>
                      )}
                    </div>
                    {existing && (
                      <div
                        className="mt-2.5 text-[14.5px] leading-[1.6] text-[var(--text)]"
                        style={{ fontFamily: 'Georgia, "Times New Roman", Cambria, serif' }}
                      >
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
        <div className="flex-1 p-3.5">
          <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-4 text-sm">
            <p className="font-medium text-[var(--text)]">Discussion opens at 30:00 (or when time is up)</p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {space.startedAt
                ? `Unlocks in ${formatClock(space.secondsToDiscuss)}. Until then, only funny emojis are enabled in the room.`
                : "Host hasn't started the timer yet."}
            </p>
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-1.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setDiscussMode("ai")}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  discussMode === "ai"
                    ? "bg-[var(--surface-subtle)] text-[var(--accent)]"
                    : "text-[var(--text-muted)]"
                }`}
              >
                Sarvam Dost
              </button>
              <button
                type="button"
                onClick={() => setDiscussMode("peer")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                  discussMode === "peer"
                    ? "bg-[var(--surface-subtle)] text-[var(--accent)]"
                    : "text-[var(--text-muted)]"
                }`}
              >
                <Users className="h-3 w-3" />
                Room ({space.peerMessages.length})
              </button>
            </div>
            {discussMode === "ai" && (
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    stopAudio();
                    stopVoice();
                    setLiveVoiceOpen(true);
                  }}
                  className="ed-btn-accent inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition"
                >
                  <AudioLines className="h-3.5 w-3.5" />
                  Live Voice
                </button>
                <button
                  type="button"
                  onClick={() => setAutoSpeak((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text)]"
                >
                  {autoSpeak ? <Volume2 className="h-3.5 w-3.5 text-[var(--accent)]" /> : <VolumeX className="h-3.5 w-3.5" />}
                  <span>{autoSpeak ? "Voice on" : "Muted"}</span>
                </button>
              </div>
            )}
          </div>

          {liveVoiceOpen && discussMode === "ai" ? (
            <LiveVoiceOverlay
              open={liveVoiceOpen}
              onClose={() => setLiveVoiceOpen(false)}
              discussUrl={`/api/spaces/${space.code}/discuss`}
              problemLabel={space.problem?.key ?? space.name}
              chatLang={chatLang}
              onChatLangChange={setChatLang}
              currentCode={currentCode}
              extraDiscussBody={{ mode: "ai" }}
              onTurnComplete={onSpaceRefresh}
            />
          ) : (
            <>
              <div ref={listRef} className="flex-1 space-y-2.5 overflow-y-auto p-3">
            {activeMessages.length === 0 ? (
              <p className="py-5 text-center text-xs text-[var(--text-muted)]">
                {discussMode === "ai"
                  ? "Use the mic or type below to discuss with Sarvam Dost."
                  : "Discuss approaches with everyone in this space."}
              </p>
            ) : (
              activeMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm ${
                    msg.role === "assistant" ? "bg-[var(--surface-subtle)]" : "bg-[var(--surface)]"
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <span className={msg.role === "assistant" ? "font-medium text-[var(--accent)]" : "font-medium text-[var(--text-muted)]"}>
                      {msg.authorHandle}
                      {msg.source === "voice" ? " · voice" : ""}
                    </span>
                    {msg.role === "assistant" && (
                      <button
                        type="button"
                        onClick={() => void speakText(msg.id, msg.content)}
                        className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text)]"
                      >
                        {speakingId === msg.id ? <Square className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
                        <span>{speakingId === msg.id ? "Stop" : "Play"}</span>
                      </button>
                    )}
                  </div>
                  {msg.role === "assistant" ? (
                    <div
                      className="text-[14.5px] leading-[1.6] text-[var(--text)]"
                      style={{ fontFamily: 'Georgia, "Times New Roman", Cambria, serif' }}
                    >
                      <CfRichBlock text={msg.content} blockKey={`sp-msg-${msg.id}`} />
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap leading-relaxed text-[var(--text)]">{msg.content}</p>
                  )}
                </div>
              ))
            )}
          </div>

          {chatError && (
            <p className="mx-3 mb-2 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3 py-1.5 text-xs text-[var(--danger)]">
              {chatError}
            </p>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(draftMsg, false);
            }}
            className="flex items-center gap-2 border-t border-[var(--border)] p-2.5"
          >
            {discussMode === "ai" && (
              <button
                type="button"
                onClick={() => {
                  stopAudio();
                  stopVoice();
                  setLiveVoiceOpen(true);
                }}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent)] transition hover:bg-[var(--accent)] hover:text-[var(--accent-ink)]"
                title="Start live duplex voice chat"
                aria-label="Start live duplex voice chat"
              >
                <Mic className="h-4 w-4" />
              </button>
            )}
            <input
              type="text"
              value={draftMsg}
              onChange={(e) => setDraftMsg(e.target.value)}
              disabled={transcribing}
              placeholder={
                transcribing
                  ? "Transcribing…"
                  : discussMode === "ai"
                    ? "Talk through your approach…"
                    : "Message your space…"
              }
              className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--accent)]"
            />
            <button
              type="submit"
              disabled={sending || transcribing || !draftMsg.trim()}
              className="ed-btn-accent inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg disabled:opacity-50"
              aria-label="Send"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
            </>
          )}
        </div>
      )}
    </div>
  );
}

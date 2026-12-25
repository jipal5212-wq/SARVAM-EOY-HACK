"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Bot,
  Loader2,
  Lock,
  Mic,
  Send,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { ChatLang, HintRecord, MessageRecord, QuestView } from "@/lib/types";
import { HINTS_UNLOCK_MINUTES, VOICE_UNLOCK_MINUTES } from "@/lib/timer";
import { formatClock, getMimeExtension } from "./workspaceUtils";

interface AiDostPanelProps {
  quest: QuestView;
  elapsedSeconds: number;
  chatLang: ChatLang;
  currentCode: string;
  hints: HintRecord[];
  messages: MessageRecord[];
  onChatLangChange: (lang: ChatLang) => void;
  onHintUnlocked: (hint: HintRecord) => void;
  onMessagesAdded: (userMsg: MessageRecord, assistantMsg: MessageRecord) => void;
}

const CHAT_LANGS: { value: ChatLang; label: string }[] = [
  { value: "hinglish", label: "Hinglish" },
  { value: "hindi", label: "Hindi" },
  { value: "english", label: "English" },
];

const HINT_LEVELS: { level: 1 | 2 | 3; title: string; desc: string }[] = [
  { level: 1, title: "Level 1: Nudge", desc: "Gentle direction without spoilers" },
  { level: 2, title: "Level 2: Key Idea", desc: "Core observation or data structure" },
  { level: 3, title: "Level 3: Approach Outline", desc: "Step-by-step mental model" },
];

export default function AiDostPanel({
  quest,
  elapsedSeconds,
  chatLang,
  currentCode,
  hints,
  messages,
  onChatLangChange,
  onHintUnlocked,
  onMessagesAdded,
}: AiDostPanelProps) {
  const [subTab, setSubTab] = useState<"hints" | "voice">("hints");
  const [loadingLevel, setLoadingLevel] = useState<1 | 2 | 3 | null>(null);
  const [hintError, setHintError] = useState<string | null>(null);

  const [inputText, setInputText] = useState("");
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [langSaving, setLangSaving] = useState(false);

  const [autoSpeak, setAutoSpeak] = useState(true);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [transcriptPreview, setTranscriptPreview] = useState<string | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [playingAudio, setPlayingAudio] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const isSolved = quest.status === "solved";
  const isAbandoned = quest.status === "abandoned";
  const hintsUnlocked = isSolved || elapsedSeconds >= HINTS_UNLOCK_MINUTES * 60;
  const voiceUnlocked = isSolved || isAbandoned || elapsedSeconds >= VOICE_UNLOCK_MINUTES * 60;
  const secondsToHints = Math.max(0, HINTS_UNLOCK_MINUTES * 60 - elapsedSeconds);
  const secondsToVoice = Math.max(0, VOICE_UNLOCK_MINUTES * 60 - elapsedSeconds);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, sending, transcribing]);

  useEffect(() => {
    return () => {
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  async function handleSelectLang(nextLang: ChatLang) {
    onChatLangChange(nextLang);
    setLangSaving(true);
    try {
      await fetch("/api/user/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chatLang: nextLang }),
      });
    } catch {
      return;
    } finally {
      setLangSaving(false);
    }
  }

  async function handleRequestHint(level: 1 | 2 | 3) {
    setHintError(null);
    setLoadingLevel(level);
    try {
      const res = await fetch("/api/ai/hint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questId: quest.id,
          level,
          chatLang,
          currentCode,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 429) {
        setHintError(data.error ?? "Too many hint requests — wait a moment and try again.");
        return;
      }
      if (!res.ok) {
        setHintError(data.error ?? "Could not fetch hint right now.");
        return;
      }
      if (data.hint) {
        onHintUnlocked(data.hint as HintRecord);
      }
    } catch {
      setHintError("Network error while asking AI Dost for a hint.");
    } finally {
      setLoadingLevel(null);
    }
  }

  async function playTts(text: string, msgId: string) {
    if (!text.trim()) return;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setSpeakingMsgId(msgId);
    setPlayingAudio(true);
    setChatError(null);
    try {
      const res = await fetch("/api/ai/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: text.trim().slice(0, 2400), chatLang }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 429) {
        setChatError(data.error ?? "Voice rate limit reached — read the text reply for now.");
        setSpeakingMsgId(null);
        setPlayingAudio(false);
        return;
      }
      if (!res.ok || !data.audioBase64) {
        setSpeakingMsgId(null);
        setPlayingAudio(false);
        return;
      }
      const format = typeof data.format === "string" ? data.format : "wav";
      const mime = format === "mp3" ? "audio/mpeg" : `audio/${format}`;
      const audio = new Audio(`data:${mime};base64,${data.audioBase64}`);
      audioRef.current = audio;
      audio.onended = () => {
        setSpeakingMsgId(null);
        setPlayingAudio(false);
      };
      audio.onerror = () => {
        setSpeakingMsgId(null);
        setPlayingAudio(false);
      };
      await audio.play().catch(() => {
        setSpeakingMsgId(null);
        setPlayingAudio(false);
      });
    } catch {
      setSpeakingMsgId(null);
      setPlayingAudio(false);
    }
  }

  function stopPlayback() {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setSpeakingMsgId(null);
    setPlayingAudio(false);
  }

  async function sendChatMessage(content: string, isVoice: boolean) {
    const trimmed = content.trim();
    if (!trimmed) return;
    setSending(true);
    setChatError(null);
    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questId: quest.id,
          content: trimmed,
          chatLang,
          currentCode,
          isVoice,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 429) {
        setChatError(data.error ?? "Rate limit reached — give AI Dost a moment and retry.");
        return;
      }
      if (!res.ok) {
        setChatError(data.error ?? "Failed to send message to AI Dost.");
        return;
      }
      if (data.userMessage && data.assistantMessage) {
        onMessagesAdded(data.userMessage as MessageRecord, data.assistantMessage as MessageRecord);
        if (autoSpeak) {
          void playTts(data.assistantMessage.content, data.assistantMessage.id);
        }
      }
      if (!isVoice) {
        setInputText("");
      }
    } catch {
      setChatError("Network error while talking to AI Dost.");
    } finally {
      setSending(false);
      setTranscriptPreview(null);
    }
  }

  async function startRecording() {
    setMicError(null);
    setChatError(null);
    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setMicError("Mic not supported in this browser — use text chat below.");
      return;
    }
    if (typeof MediaRecorder === "undefined") {
      setMicError("Voice recording unavailable here — use text chat below.");
      return;
    }

    try {
      stopPlayback();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = async () => {
        const mimeType = recorder.mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: mimeType });
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        if (blob.size < 256) return;

        setTranscribing(true);
        setTranscriptPreview("Listening & transcribing...");
        try {
          const ext = getMimeExtension(mimeType);
          const formData = new FormData();
          formData.append("audio", blob, `voice.${ext}`);
          formData.append("chatLang", chatLang);

          const res = await fetch("/api/ai/stt", {
            method: "POST",
            body: formData,
          });
          const data = await res.json().catch(() => ({}));
          if (res.status === 429) {
            setMicError(data.error ?? "Voice rate limit hit — type your question instead.");
            setTranscriptPreview(null);
            return;
          }
          if (!res.ok) {
            setMicError(data.error ?? "Could not transcribe audio — try text chat.");
            setTranscriptPreview(null);
            return;
          }
          const transcript = typeof data.transcript === "string" ? data.transcript.trim() : "";
          if (!transcript) {
            setMicError("Didn't catch that — try speaking closer to the mic.");
            setTranscriptPreview(null);
            return;
          }
          setTranscriptPreview(transcript);
          await sendChatMessage(transcript, true);
        } catch {
          setMicError("Transcription failed — use text chat below.");
          setTranscriptPreview(null);
        } finally {
          setTranscribing(false);
        }
      };

      recorder.start();
      setRecording(true);
    } catch {
      setMicError("Mic permission denied — allow microphone access or type your message.");
      setRecording(false);
    }
  }

  function stopRecording() {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
    setRecording(false);
  }

  function toggleRecording() {
    if (transcribing || sending) return;
    if (recording) {
      stopRecording();
    } else {
      void startRecording();
    }
  }

  const hintByLevel = new Map<number, HintRecord>();
  hints.forEach((h) => hintByLevel.set(h.level, h));

  return (
    <div className="ed-card flex h-full min-h-[540px] flex-col overflow-hidden rounded-2xl">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2.5">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--accent-soft)] text-[var(--accent)]">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <div className="text-xs font-semibold text-[var(--text)]">AI Dost</div>
            <div className="text-[10px] text-[var(--text-muted)]">Hints &amp; voice mentor</div>
          </div>
        </div>

        <div className="flex items-center gap-0.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5">
          {CHAT_LANGS.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => handleSelectLang(item.value)}
              disabled={langSaving}
              className={`rounded-md px-2 py-1 text-[10px] font-medium transition ${
                chatLang === item.value
                  ? "ed-btn-primary"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 border-b border-[var(--border)] bg-[var(--surface-subtle)] p-1">
        <button
          type="button"
          onClick={() => setSubTab("hints")}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-1.5 text-xs font-medium transition ${
            subTab === "hints"
              ? "border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              : "text-[var(--text-muted)] hover:text-[var(--text)]"
          }`}
        >
          {hintsUnlocked ? (
            <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
          ) : (
            <Lock className="h-3.5 w-3.5" />
          )}
          Hints
          {hints.length > 0 && (
            <span className="rounded-full bg-[var(--success-soft)] px-1.5 text-[10px] text-[var(--success)]">
              {hints.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setSubTab("voice")}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-1.5 text-xs font-medium transition ${
            subTab === "voice"
              ? "border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              : "text-[var(--text-muted)] hover:text-[var(--text)]"
          }`}
        >
          {voiceUnlocked ? (
            <Mic className="h-3.5 w-3.5 text-[var(--accent)]" />
          ) : (
            <Lock className="h-3.5 w-3.5" />
          )}
          Discuss / Voice
        </button>
      </div>

      {subTab === "hints" ? (
        <div className="flex-1 overflow-y-auto p-3">
          {!hintsUnlocked ? (
            <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-subtle)] p-6 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--accent-soft)] text-[var(--accent)]">
                <Lock className="h-5 w-5" />
              </div>
              <h4 className="mt-3 text-sm font-semibold text-[var(--text)]">Focus Mode Active</h4>
              <p className="mt-1 max-w-[240px] text-xs text-[var(--text-muted)]">
                Work through the problem for 20 minutes first. Hints unlock automatically.
              </p>
              <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 font-mono text-lg font-semibold text-[var(--text)]">
                {formatClock(secondsToHints)}
              </div>
              <span className="mt-2 text-[11px] text-[var(--text-soft)]">
                Solve before 20m for the Early Bonus badge
              </span>
            </div>
          ) : (
            <div className="space-y-3">
              {hintError && (
                <div className="flex items-start gap-2 rounded-xl border border-[var(--danger)] bg-[var(--danger-soft)] p-2.5 text-xs text-[var(--danger)]">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{hintError}</span>
                </div>
              )}

              {HINT_LEVELS.map(({ level, title, desc }) => {
                const existing = hintByLevel.get(level);
                const isLoading = loadingLevel === level;
                return (
                  <div
                    key={level}
                    className={`rounded-2xl border p-3 transition ${
                      existing
                        ? "border-[var(--border-strong)] bg-[var(--surface)]"
                        : "border-[var(--border)] bg-[var(--surface-subtle)]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-[var(--text)]">{title}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">{desc}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRequestHint(level)}
                        disabled={isLoading || Boolean(existing)}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition ${
                          existing
                            ? "border border-[var(--border)] bg-[var(--success-soft)] text-[var(--success)]"
                            : "ed-btn-primary disabled:opacity-50"
                        }`}
                      >
                        {isLoading ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : existing ? (
                          "Unlocked"
                        ) : (
                          "Reveal"
                        )}
                      </button>
                    </div>

                    {existing && (
                      <div className="mt-2.5 whitespace-pre-wrap rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs leading-relaxed text-[var(--text)]">
                        {existing.content}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          {!voiceUnlocked ? (
            <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--accent-soft)] text-[var(--accent)]">
                <Lock className="h-5 w-5" />
              </div>
              <h4 className="mt-3 text-sm font-semibold text-[var(--text)]">Voice Dost Locked</h4>
              <p className="mt-1 max-w-[240px] text-xs text-[var(--text-muted)]">
                Unlocks at 30 min, or right after you get AC on Codeforces.
              </p>
              <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2 font-mono text-lg font-semibold text-[var(--text)]">
                {formatClock(secondsToVoice)}
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5">
                <span className="text-[11px] text-[var(--text-muted)]">
                  {playingAudio ? "Speaking reply..." : "No full code spoilers before AC"}
                </span>
                <div className="flex items-center gap-1.5">
                  {playingAudio && (
                    <button
                      type="button"
                      onClick={stopPlayback}
                      className="rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--danger)]"
                    >
                      Stop Audio
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setAutoSpeak((prev) => !prev)}
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium transition ${
                      autoSpeak
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)]"
                    }`}
                  >
                    {autoSpeak ? <Volume2 className="h-3 w-3" /> : <VolumeX className="h-3 w-3" />}
                    {autoSpeak ? "Auto-speak" : "Muted"}
                  </button>
                </div>
              </div>

              <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
                {messages.length === 0 && (
                  <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-subtle)] p-4 text-center text-xs text-[var(--text-muted)]">
                    Walk through your idea using the mic or type a question below.
                  </div>
                )}

                {messages.map((msg) => {
                  const isUser = msg.role === "user";
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                    >
                      <div
                        className={`max-w-[90%] rounded-2xl border px-3 py-2 text-xs leading-relaxed ${
                          isUser
                            ? "border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--text)]"
                            : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text)]"
                        }`}
                      >
                        <div className="mb-1 flex items-center justify-between gap-2 text-[10px] font-medium uppercase tracking-wider text-[var(--text-soft)]">
                          <span className="inline-flex items-center gap-1">
                            {isUser ? "You" : "AI Dost"}
                            {msg.source === "voice" && (
                              <Mic className="h-2.5 w-2.5 text-[var(--accent)]" />
                            )}
                          </span>
                          {!isUser && (
                            <button
                              type="button"
                              onClick={() => playTts(msg.content, msg.id)}
                              className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline"
                            >
                              <Volume2 className="h-3 w-3" />
                              {speakingMsgId === msg.id ? "Playing" : "Replay"}
                            </button>
                          )}
                        </div>
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                      </div>
                    </div>
                  );
                })}

                {transcriptPreview && (
                  <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--accent-soft)] px-3 py-2 text-xs text-[var(--text)]">
                    <span className="font-medium text-[var(--accent)]">Transcript: </span>
                    {transcriptPreview}
                  </div>
                )}

                {sending && (
                  <div className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-xs text-[var(--text-muted)]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
                    AI Dost is thinking...
                  </div>
                )}

                <div ref={scrollEndRef} />
              </div>

              {(micError || chatError) && (
                <div className="mx-3 mb-2 flex items-start gap-2 rounded-xl border border-[var(--danger)] bg-[var(--danger-soft)] px-2.5 py-2 text-[11px] text-[var(--danger)]">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{micError || chatError}</span>
                </div>
              )}

              <div className="border-t border-[var(--border)] bg-[var(--surface-subtle)] p-2.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleRecording}
                    disabled={transcribing || sending}
                    title={recording ? "Stop & send voice" : "Tap to speak to AI Dost"}
                    className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
                      recording
                        ? "animate-pulse border-[var(--danger)] bg-[var(--danger)] text-white"
                        : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--accent)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] disabled:opacity-50"
                    }`}
                  >
                    {transcribing ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : recording ? (
                      <Square className="h-4 w-4 fill-current" />
                    ) : (
                      <Mic className="h-4 w-4" />
                    )}
                  </button>

                  <form
                    className="flex flex-1 items-center gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void sendChatMessage(inputText, false);
                    }}
                  >
                    <input
                      type="text"
                      value={inputText}
                      onChange={(e) => setInputText(e.target.value)}
                      placeholder={recording ? "Recording... tap stop to send" : "Ask or explain your logic..."}
                      disabled={recording || sending}
                      className="h-10 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs text-[var(--text)] placeholder:text-[var(--text-soft)] focus:border-[var(--accent)] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={sending || recording || !inputText.trim()}
                      className="ed-btn-accent flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {sending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )}
                    </button>
                  </form>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

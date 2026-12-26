"use client";

import { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  BookOpen,
  Flag,
  Lightbulb,
  Lock,
  MessageSquare,
  Mic,
  Send,
  Square,
  Unlock,
  Volume2,
  VolumeX,
} from "lucide-react";
import { LiveVoiceOverlay, toSpeakableText } from "@/components/Voice/LiveVoiceOverlay";
import type { ChatLang } from "@/lib/types";
import { CfRichBlock } from "./CfRichText";
import { formatClock, type SoloHint, type SoloMessage, type SoloView } from "./soloTypes";

interface SoloAiPanelProps {
  solo: SoloView;
  currentCode: string;
  onRefresh: () => Promise<void>;
  onApplySolo: (next: SoloView) => void;
  onGiveUp: () => Promise<void>;
}

const HINT_META: Array<{ level: 1 | 2 | 3; title: string; subtitle: string }> = [
  { level: 1, title: "Hint 1 · Nudge", subtitle: "Subtle observation" },
  { level: 2, title: "Hint 2 · Key idea", subtitle: "Core invariant or pattern" },
  { level: 3, title: "Hint 3 · Outline", subtitle: "Approach & complexity, no code" },
];

export function SoloAiPanel({ solo, currentCode, onRefresh, onApplySolo, onGiveUp }: SoloAiPanelProps) {
  const [tab, setTab] = useState<"hints" | "discuss" | "solution">("hints");
  const [givingUp, setGivingUp] = useState(false);
  const [chatLang, setChatLang] = useState<ChatLang>("hinglish");
  const [hintLoading, setHintLoading] = useState<number | null>(null);
  const [hintError, setHintError] = useState<string | null>(null);
  const [localHints, setLocalHints] = useState<SoloHint[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [lastTranscript, setLastTranscript] = useState<string | null>(null);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [togglingDemo, setTogglingDemo] = useState(false);
  const [liveVoiceOpen, setLiveVoiceOpen] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setLocalHints([]);
    setHintError(null);
    setChatError(null);
    setLastTranscript(null);
    if (!solo.gaveUp) {
      setTab((prev) => (prev === "solution" ? "hints" : prev));
    }
  }, [solo.gaveUp, solo.problem?.key, solo.startedAt]);

  useEffect(() => {
    if (solo.gaveUp) {
      setTab("solution");
    }
  }, [solo.gaveUp]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [solo.messages.length]);

  useEffect(() => {
    return () => {
      if (audioRef.current) audioRef.current.pause();
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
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
      const res = await fetch("/api/solo/unlock-mode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ demoUnlocked: nextUnlocked }),
      });
      if (res.ok) {
        const data = (await res.json()) as { solo: SoloView };
        onApplySolo(data.solo);
      }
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
        body: JSON.stringify({ level, chatLang, currentCode }),
      });
      const data = (await res.json()) as { hint?: SoloHint; error?: string };
      if (!res.ok || !data.hint) {
        setHintError(data.error || "Could not load hint.");
        return;
      }
      setLocalHints((prev) => [...prev.filter((h) => h.level !== level), data.hint!]);
      await onRefresh();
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
      const res = await fetch("/api/solo/discuss", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: clean, chatLang, currentCode, isVoice }),
      });
      const data = (await res.json()) as {
        assistantMessage?: SoloMessage;
        error?: string;
      };
      if (!res.ok) {
        setChatError(data.error || "Could not send message.");
        return;
      }
      setDraft("");
      await onRefresh();
      if (autoSpeak && data.assistantMessage) {
        void speakText(data.assistantMessage.id, data.assistantMessage.content);
      }
    } finally {
      setSending(false);
    }
  };

  const startRecording = async () => {
    setChatError(null);
    setLastTranscript(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredTypes = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
      const chosenMime = preferredTypes.find((t) =>
        typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t)
      );
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const mime = recorder.mimeType || "audio/webm";
        const ext = mime.includes("mp4") ? "mp4" : "webm";
        const blob = new Blob(chunksRef.current, { type: mime });
        if (blob.size < 200) {
          setChatError("Audio clip was too short. Hold the mic and speak clearly.");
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
          setLastTranscript(data.transcript);
          setDraft(data.transcript);
          await sendMessage(data.transcript, true);
        } finally {
          setTranscribing(false);
        }
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setChatError("Microphone permission denied. Type your message below instead.");
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
    setRecording(false);
  };

  return (
    <div className="ed-card flex h-full flex-col overflow-hidden rounded-xl">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-3 py-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setTab("hints")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
              tab === "hints"
                ? "bg-[var(--surface-subtle)] text-[var(--accent)]"
                : "text-[var(--text-muted)] hover:text-[var(--text)]"
            }`}
          >
            {solo.hintsUnlocked ? <Lightbulb className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
            Hints
            {!solo.hintsUnlocked && (
              <span className="font-mono text-[11px]">{formatClock(solo.secondsToHints)}</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab("discuss")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
              tab === "discuss"
                ? "bg-[var(--surface-subtle)] text-[var(--accent)]"
                : "text-[var(--text-muted)] hover:text-[var(--text)]"
            }`}
          >
            {solo.discussUnlocked ? <MessageSquare className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
            Voice &amp; Discuss
            {!solo.discussUnlocked && (
              <span className="font-mono text-[11px]">{formatClock(solo.secondsToDiscuss)}</span>
            )}
          </button>
          {solo.gaveUp && (
            <button
              type="button"
              onClick={() => setTab("solution")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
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

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void toggleDemoUnlock(!solo.demoUnlocked)}
            disabled={togglingDemo || !solo.problem}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition disabled:opacity-50 ${
              solo.demoUnlocked
                ? "border-[var(--warn)] bg-[var(--warn-soft)] text-[var(--warn)]"
                : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-muted)] hover:text-[var(--text)]"
            }`}
            title="Prototype helper: test Sarvam hints, STT, LLM, and TTS without waiting 30 minutes"
          >
            {solo.demoUnlocked ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
            {solo.demoUnlocked ? "Demo unlocked" : "Unlock now (demo)"}
          </button>
          <select
            value={chatLang}
            onChange={(e) => setChatLang(e.target.value as ChatLang)}
            aria-label="Tutor language"
            className="rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-1 text-xs text-[var(--text)] outline-none"
          >
            <option value="hinglish">Hinglish</option>
            <option value="hindi">Hindi</option>
            <option value="english">English</option>
          </select>
        </div>
      </div>

      {tab === "solution" && solo.gaveUp ? (
        <div className="flex-1 overflow-y-auto p-4">
          {!solo.solution ? (
            <div className="ed-subtle rounded-xl p-4 text-xs text-[var(--text-muted)]">
              {solo.editorialStatus === "preparing"
                ? "Preparing the editorial & solution breakdown…"
                : "No editorial cached yet. You can ask Sarvam Dost directly in the Voice & Discuss tab."}
            </div>
          ) : (
            <div
              className="space-y-4 text-[14.5px] leading-[1.62] text-[var(--text)]"
              style={{ fontFamily: 'Georgia, "Times New Roman", Cambria, serif' }}
            >
              {solo.solution.summary && (
                <div className="ed-subtle rounded-xl p-3.5">
                  <p className="font-sans text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    Summary
                  </p>
                  <div className="mt-1.5">
                    <CfRichBlock text={solo.solution.summary} blockKey="sol-sum" />
                  </div>
                </div>
              )}
              {solo.solution.observations.length > 0 && (
                <div className="ed-subtle rounded-xl p-3.5">
                  <p className="font-sans text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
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
                <div className="ed-subtle rounded-xl p-3.5">
                  <p className="font-sans text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    Approach
                  </p>
                  <div className="mt-1.5">
                    <CfRichBlock text={solo.solution.algorithm} blockKey="sol-alg" />
                  </div>
                </div>
              )}
              {solo.solution.complexity && (
                <div className="ed-subtle rounded-xl p-3.5">
                  <p className="font-sans text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    Complexity
                  </p>
                  <div className="mt-1.5">
                    <CfRichBlock text={solo.solution.complexity} blockKey="sol-cplx" />
                  </div>
                </div>
              )}
              {solo.solution.pitfalls.length > 0 && (
                <div className="ed-subtle rounded-xl p-3.5">
                  <p className="font-sans text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    Pitfalls &amp; edge cases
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
                <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-4">
                  <p className="mb-2 font-sans text-[11px] font-semibold uppercase tracking-wide text-[var(--accent)]">
                    {solo.editorialSource === "web_search"
                      ? "Editorial reference (Sarvam web search)"
                      : "Official editorial"}
                  </p>
                  <CfRichBlock text={solo.solution.officialEditorial} blockKey="sol-off" />
                </div>
              )}
            </div>
          )}
        </div>
      ) : tab === "hints" ? (
        <div className="flex-1 overflow-y-auto p-3.5">
          {!solo.hintsUnlocked ? (
            <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-4 text-sm">
              <p className="font-medium text-[var(--text)]">Hints unlock at 20:00</p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Time left: <span className="font-mono text-[var(--text)]">{formatClock(solo.secondsToHints)}</span>.
                {solo.editorialReady
                  ? " Sarvam's internal editorial notes are already ready."
                  : " Sarvam is preparing internal editorial notes in the background."}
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
                  Unlock hints (demo)
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {hintError && (
                <p className="rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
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
                          className="ed-btn-accent shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition disabled:opacity-50"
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
        <div className="flex-1 p-3.5">
          <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-4 text-sm">
            <p className="font-medium text-[var(--text)]">Voice &amp; discussion unlocks at 30:00</p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Time left: <span className="font-mono text-[var(--text)]">{formatClock(solo.secondsToDiscuss)}</span>. Powered by Sarvam Saaras STT, Sarvam 105B LLM, and Bulbul TTS.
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
                Unlock voice (demo)
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-1.5 text-[11px] text-[var(--text-muted)]">
            <span>
              {solo.gaveUp
                ? "Full solution unlocked · Sarvam 105B · Saaras STT · Bulbul TTS"
                : "Sarvam 105B · Saaras STT · Bulbul TTS"}
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  stopAudio();
                  stopRecording();
                  setLiveVoiceOpen(true);
                }}
                className="ed-btn-accent inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition"
              >
                <AudioLines className="h-3.5 w-3.5" />
                Live Voice
              </button>
              <button
                type="button"
                onClick={() => setAutoSpeak((v) => !v)}
                className="inline-flex items-center gap-1 transition hover:text-[var(--text)]"
              >
                {autoSpeak ? <Volume2 className="h-3.5 w-3.5 text-[var(--accent)]" /> : <VolumeX className="h-3.5 w-3.5" />}
                <span>{autoSpeak ? "Auto-speak on" : "Muted"}</span>
              </button>
            </div>
          </div>

          {liveVoiceOpen ? (
            <LiveVoiceOverlay
              open={liveVoiceOpen}
              onClose={() => setLiveVoiceOpen(false)}
              discussUrl="/api/solo/discuss"
              problemLabel={solo.problem?.key ?? "Solo"}
              chatLang={chatLang}
              onChatLangChange={setChatLang}
              currentCode={currentCode}
              onTurnComplete={onRefresh}
            />
          ) : (
            <>
              <div ref={listRef} className="flex-1 space-y-2.5 overflow-y-auto p-3">
            {solo.messages.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                Click the mic to talk through your idea in Hinglish, Hindi, or English—or type below.
              </p>
            ) : (
              solo.messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm ${
                    msg.role === "assistant"
                      ? "bg-[var(--surface-subtle)]"
                      : "bg-[var(--surface)]"
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <span className={msg.role === "assistant" ? "font-medium text-[var(--accent)]" : "font-medium text-[var(--text-muted)]"}>
                      {msg.role === "assistant" ? "Sarvam Dost" : `You${msg.source === "voice" ? " · voice" : ""}`}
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
          </div>

          {lastTranscript && transcribing && (
            <p className="mx-3 mb-1 truncate font-mono text-[11px] text-[var(--text-muted)]">
              Transcript: {lastTranscript}
            </p>
          )}

          {chatError && (
            <p className="mx-3 mb-2 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3 py-1.5 text-xs text-[var(--danger)]">
              {chatError}
            </p>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(draft, false);
            }}
            className="flex items-center gap-2 border-t border-[var(--border)] p-2.5"
          >
            <button
              type="button"
              onClick={() => {
                stopAudio();
                stopRecording();
                setLiveVoiceOpen(true);
              }}
              aria-label="Start live duplex voice chat"
              title="Start live voice chat with Sarvam Dost"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent)] transition hover:bg-[var(--accent)] hover:text-[var(--accent-ink)]"
            >
              <Mic className="h-4 w-4" />
            </button>
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              disabled={transcribing}
              placeholder={
                recording
                  ? "Listening… click stop when done"
                  : transcribing
                    ? "Transcribing with Sarvam…"
                    : "Explain your approach or ask where it fails…"
              }
              className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-sm text-[var(--text)] placeholder:text-[var(--text-soft)] outline-none focus:border-[var(--accent)]"
            />
            <button
              type="submit"
              disabled={sending || transcribing || !draft.trim()}
              aria-label="Send message"
              className="ed-btn-accent inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition disabled:opacity-50"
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

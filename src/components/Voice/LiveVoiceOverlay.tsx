"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, PhoneOff } from "lucide-react";
import type { ChatLang } from "@/lib/types";

type VoicePhase = "connecting" | "listening" | "thinking" | "speaking" | "muted" | "error";

interface LiveVoiceOverlayProps {
  open: boolean;
  onClose: () => void;
  discussUrl: string;
  problemLabel: string;
  chatLang: ChatLang;
  onChatLangChange: (lang: ChatLang) => void;
  currentCode: string;
  extraDiscussBody?: Record<string, unknown>;
  onTurnComplete?: () => Promise<void>;
}

export function toSpeakableText(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " code snippet ")
    .replace(/\$\$+|\$/g, "")
    .replace(/\\le\b/g, " less than or equal to ")
    .replace(/\\ge\b/g, " greater than or equal to ")
    .replace(/\\neq\b/g, " not equal to ")
    .replace(/\\cdot\b/g, " times ")
    .replace(/\\times\b/g, " times ")
    .replace(/\\log\b/g, " log ")
    .replace(/\\sum\b/g, " sum ")
    .replace(/\\([a-zA-Z]+)/g, "$1 ")
    .replace(/[*#_`~>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 1200);
}

function pickRecorderMime(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const preferred = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
  return preferred.find((t) => MediaRecorder.isTypeSupported(t));
}

function computeRms(analyser: AnalyserNode, buf: Uint8Array<ArrayBuffer>): number {
  analyser.getByteTimeDomainData(buf);
  let sum = 0;
  for (let i = 0; i < buf.length; i += 1) {
    const v = (buf[i] - 128) / 128;
    sum += v * v;
  }
  return Math.sqrt(sum / buf.length);
}

export function LiveVoiceOverlay({
  open,
  onClose,
  discussUrl,
  problemLabel,
  chatLang,
  onChatLangChange,
  currentCode,
  extraDiscussBody,
  onTurnComplete,
}: LiveVoiceOverlayProps) {
  const [phase, setPhase] = useState<VoicePhase>("connecting");
  const [hearingSpeech, setHearingSpeech] = useState(false);
  const [userCaption, setUserCaption] = useState("");
  const [aiCaption, setAiCaption] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);

  const orbScaleRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const phaseRef = useRef<VoicePhase>("connecting");
  const mutedRef = useRef(false);
  const aliveRef = useRef(false);
  const turnSeqRef = useRef(0);
  const thinkingEnteredAtRef = useRef(0);

  const streamRef = useRef<MediaStream | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);
  const micBufRef = useRef<Uint8Array<ArrayBuffer> | null>(null);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const ttsAnalyserRef = useRef<AnalyserNode | null>(null);
  const ttsBufRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const ttsRoutedRef = useRef(false);

  const recorderEntryRef = useRef<{
    rec: MediaRecorder;
    chunks: Blob[];
    submit: boolean;
    seq: number;
  } | null>(null);
  const recorderStartedAtRef = useRef(0);
  const speechStartedAtRef = useRef(0);
  const lastVoiceAtRef = useRef(0);
  const hasSpokenRef = useRef(false);
  const bargeStartRef = useRef(0);
  const noiseFloorRef = useRef(0.012);
  const smoothLevelRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const chatLangRef = useRef(chatLang);
  const currentCodeRef = useRef(currentCode);
  const extraBodyRef = useRef(extraDiscussBody);
  const onTurnCompleteRef = useRef(onTurnComplete);
  const discussUrlRef = useRef(discussUrl);

  chatLangRef.current = chatLang;
  currentCodeRef.current = currentCode;
  extraBodyRef.current = extraDiscussBody;
  onTurnCompleteRef.current = onTurnComplete;
  discussUrlRef.current = discussUrl;

  const setPhaseSync = useCallback((next: VoicePhase) => {
    phaseRef.current = next;
    if (aliveRef.current) setPhase(next);
  }, []);

  const stopAudioPlayback = useCallback(() => {
    const el = audioElRef.current;
    if (el) {
      el.onended = null;
      el.onerror = null;
      el.pause();
      el.currentTime = 0;
    }
  }, []);

  const cancelInflight = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    stopAudioPlayback();
    turnSeqRef.current += 1;
  }, [stopAudioPlayback]);

  const stopRecorder = useCallback((submit: boolean) => {
    const entry = recorderEntryRef.current;
    recorderEntryRef.current = null;
    if (!entry) return;
    entry.submit = submit;
    if (entry.rec.state !== "inactive") {
      try {
        entry.rec.stop();
      } catch {
        return;
      }
    }
  }, []);

  const processTurnRef = useRef<(blob: Blob, seq: number) => Promise<void>>(async () => undefined);

  const startRecorder = useCallback(() => {
    const stream = streamRef.current;
    if (!stream || !aliveRef.current || mutedRef.current) return;
    if (recorderEntryRef.current) {
      stopRecorder(false);
    }
    const mime = pickRecorderMime();
    const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    const entry = {
      rec,
      chunks: [] as Blob[],
      submit: false,
      seq: turnSeqRef.current,
    };
    recorderStartedAtRef.current = performance.now();

    rec.ondataavailable = (ev) => {
      if (ev.data.size > 0) entry.chunks.push(ev.data);
    };

    rec.onstop = () => {
      if (!entry.submit || !aliveRef.current || entry.seq !== turnSeqRef.current) return;
      const recMime = rec.mimeType || "audio/webm";
      const blob = new Blob(entry.chunks, { type: recMime });
      if (blob.size < 400) {
        if (aliveRef.current && !mutedRef.current && phaseRef.current === "listening") {
          hasSpokenRef.current = false;
          setHearingSpeech(false);
          startRecorder();
        }
        return;
      }
      void processTurnRef.current(blob, entry.seq);
    };

    recorderEntryRef.current = entry;
    try {
      rec.start();
    } catch {
      recorderEntryRef.current = null;
    }
  }, [stopRecorder]);

  const enterListening = useCallback(
    (preserveActiveRecorder: boolean = false) => {
      if (!aliveRef.current) return;
      if (mutedRef.current) {
        setPhaseSync("muted");
        return;
      }
      if (restartTimerRef.current) {
        clearTimeout(restartTimerRef.current);
        restartTimerRef.current = null;
      }
      bargeStartRef.current = 0;
      setErrorMsg(null);
      setPhaseSync("listening");
      if (
        preserveActiveRecorder &&
        recorderEntryRef.current &&
        recorderEntryRef.current.rec.state === "recording"
      ) {
        recorderEntryRef.current.seq = turnSeqRef.current;
        hasSpokenRef.current = true;
        speechStartedAtRef.current = performance.now() - 260;
        lastVoiceAtRef.current = performance.now();
        setHearingSpeech(true);
      } else {
        hasSpokenRef.current = false;
        speechStartedAtRef.current = 0;
        lastVoiceAtRef.current = 0;
        setHearingSpeech(false);
        startRecorder();
      }
    },
    [setPhaseSync, startRecorder]
  );

  processTurnRef.current = async (blob: Blob, seq: number) => {
    setHearingSpeech(false);
    thinkingEnteredAtRef.current = performance.now();
    setPhaseSync("thinking");
    const controller = new AbortController();
    abortRef.current = controller;

    if (!mutedRef.current) {
      startRecorder();
    }

    try {
      const ext = blob.type.includes("mp4") ? "mp4" : "webm";
      const form = new FormData();
      form.append("audio", blob, `voice.${ext}`);
      form.append("chatLang", chatLangRef.current);

      const sttRes = await fetch("/api/ai/stt", {
        method: "POST",
        body: form,
        signal: controller.signal,
      });
      if (seq !== turnSeqRef.current || !aliveRef.current) return;

      const sttData = (await sttRes.json().catch(() => ({}))) as {
        transcript?: string;
        error?: string;
      };
      if (!sttRes.ok) {
        setErrorMsg(sttData.error || "Could not hear that clearly. Try speaking again.");
        enterListening(false);
        return;
      }
      const transcript = (sttData.transcript ?? "").trim();
      if (!transcript || transcript.replace(/[.…,!?]/g, "").trim().length < 2) {
        enterListening(false);
        return;
      }

      setUserCaption(transcript);

      const discussRes = await fetch(discussUrlRef.current, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(extraBodyRef.current ?? {}),
          content: transcript,
          chatLang: chatLangRef.current,
          currentCode: currentCodeRef.current,
          isVoice: true,
          voiceMode: true,
        }),
        signal: controller.signal,
      });
      if (seq !== turnSeqRef.current || !aliveRef.current) return;

      const discussData = (await discussRes.json().catch(() => ({}))) as {
        assistantMessage?: { content?: string };
        error?: string;
      };
      if (!discussRes.ok || !discussData.assistantMessage?.content) {
        setErrorMsg(discussData.error || "Sarvam Dost could not reply right now.");
        enterListening(false);
        return;
      }

      const replyText = discussData.assistantMessage.content;
      setAiCaption(replyText);
      if (onTurnCompleteRef.current) {
        void onTurnCompleteRef.current();
      }

      const speakable = toSpeakableText(replyText);
      if (!speakable) {
        enterListening(false);
        return;
      }

      const ttsRes = await fetch("/api/ai/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: speakable, chatLang: chatLangRef.current }),
        signal: controller.signal,
      });
      if (seq !== turnSeqRef.current || !aliveRef.current) return;

      const ttsData = (await ttsRes.json().catch(() => ({}))) as {
        audioBase64?: string;
        error?: string;
      };
      if (!ttsRes.ok || !ttsData.audioBase64) {
        setErrorMsg(ttsData.error || "Voice playback failed — reply saved to chat.");
        enterListening(false);
        return;
      }

      const el = audioElRef.current ?? new Audio();
      audioElRef.current = el;
      if (micCtxRef.current && !ttsRoutedRef.current) {
        try {
          if (micCtxRef.current.state === "suspended") {
            await micCtxRef.current.resume();
          }
          const src = micCtxRef.current.createMediaElementSource(el);
          const analyser = micCtxRef.current.createAnalyser();
          analyser.fftSize = 512;
          src.connect(analyser);
          analyser.connect(micCtxRef.current.destination);
          ttsAnalyserRef.current = analyser;
          ttsBufRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
          ttsRoutedRef.current = true;
        } catch {
          ttsAnalyserRef.current = null;
        }
      }

      el.src = `data:audio/wav;base64,${ttsData.audioBase64}`;
      el.onended = () => {
        if (seq !== turnSeqRef.current || !aliveRef.current) return;
        restartTimerRef.current = setTimeout(() => {
          if (seq === turnSeqRef.current && aliveRef.current) {
            enterListening(false);
          }
        }, 180);
      };
      el.onerror = () => {
        if (seq !== turnSeqRef.current || !aliveRef.current) return;
        enterListening(false);
      };

      bargeStartRef.current = 0;
      setPhaseSync("speaking");
      await el.play().catch(() => {
        if (seq === turnSeqRef.current && aliveRef.current) {
          setErrorMsg("Tap the bubble once to enable audio playback.");
          enterListening(false);
        }
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      if (seq !== turnSeqRef.current || !aliveRef.current) return;
      setErrorMsg("Voice turn interrupted. Listening again…");
      enterListening(false);
    }
  };

  const cleanup = useCallback(() => {
    aliveRef.current = false;
    cancelInflight();
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    stopRecorder(false);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    if (micCtxRef.current) {
      void micCtxRef.current.close().catch(() => undefined);
      micCtxRef.current = null;
    }
    micAnalyserRef.current = null;
    micBufRef.current = null;
    ttsAnalyserRef.current = null;
    ttsBufRef.current = null;
    ttsRoutedRef.current = false;
  }, [cancelInflight, stopRecorder]);

  const startSession = useCallback(async () => {
    cleanup();
    aliveRef.current = true;
    mutedRef.current = false;
    setMuted(false);
    setErrorMsg(null);
    setUserCaption("");
    setAiCaption("");
    setHearingSpeech(false);
    setPhaseSync("connecting");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!aliveRef.current) {
        stream.getTracks().forEach((tr) => tr.stop());
        return;
      }
      streamRef.current = stream;

      const audioCtx = new AudioContext();
      if (audioCtx.state === "suspended") {
        await audioCtx.resume().catch(() => undefined);
      }
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      micCtxRef.current = audioCtx;
      micAnalyserRef.current = analyser;
      micBufRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

      const calibrationSamples: number[] = [];
      const calibrationStart = performance.now();

      const loop = () => {
        if (!aliveRef.current) return;
        const now = performance.now();
        const micAn = micAnalyserRef.current;
        const micBuf = micBufRef.current;
        const micRms = micAn && micBuf ? computeRms(micAn, micBuf) : 0;

        if (phaseRef.current === "connecting") {
          calibrationSamples.push(micRms);
          if (now - calibrationStart >= 400) {
            const avg =
              calibrationSamples.reduce((acc, v) => acc + v, 0) /
              Math.max(1, calibrationSamples.length);
            noiseFloorRef.current = Math.min(0.05, Math.max(0.008, avg));
            enterListening(false);
          }
          rafRef.current = requestAnimationFrame(loop);
          return;
        }

        const speechThreshold = Math.min(0.14, Math.max(0.032, noiseFloorRef.current * 2.8));
        const bargeThreshold = Math.min(0.18, Math.max(0.075, speechThreshold * 2.0));

        if (!mutedRef.current) {
          if (phaseRef.current === "listening") {
            if (micRms > speechThreshold) {
              if (!hasSpokenRef.current) {
                hasSpokenRef.current = true;
                speechStartedAtRef.current = now;
                setHearingSpeech(true);
              }
              lastVoiceAtRef.current = now;
            }

            if (hasSpokenRef.current) {
              const silenceMs = now - lastVoiceAtRef.current;
              const speechMs = lastVoiceAtRef.current - speechStartedAtRef.current;
              const totalMs = now - recorderStartedAtRef.current;
              if ((silenceMs >= 1200 && speechMs >= 280) || totalMs >= 25_000) {
                hasSpokenRef.current = false;
                stopRecorder(true);
              } else if (silenceMs >= 1200 && speechMs < 280) {
                hasSpokenRef.current = false;
                setHearingSpeech(false);
                startRecorder();
              }
            } else if (now - recorderStartedAtRef.current >= 14_000) {
              startRecorder();
            }
          } else if (phaseRef.current === "speaking" || phaseRef.current === "thinking") {
            const allowBarge =
              phaseRef.current === "speaking" || now - thinkingEnteredAtRef.current >= 450;
            if (allowBarge && micRms > bargeThreshold) {
              if (bargeStartRef.current === 0) {
                bargeStartRef.current = now;
              } else if (now - bargeStartRef.current >= 260) {
                cancelInflight();
                enterListening(true);
              }
            } else {
              bargeStartRef.current = 0;
              if (now - recorderStartedAtRef.current >= 7_000) {
                startRecorder();
              }
            }
          }
        }

        let targetLevel = 0;
        if (phaseRef.current === "listening" && !mutedRef.current) {
          targetLevel = Math.min(1, micRms * 5.2);
        } else if (phaseRef.current === "speaking") {
          const tAn = ttsAnalyserRef.current;
          const tBuf = ttsBufRef.current;
          if (tAn && tBuf) {
            targetLevel = Math.min(1, computeRms(tAn, tBuf) * 4.5);
          } else {
            targetLevel = 0.25 + 0.18 * Math.sin(now / 150);
          }
        } else if (phaseRef.current === "thinking") {
          targetLevel = 0.14 + 0.08 * Math.sin(now / 320);
        }

        smoothLevelRef.current += (targetLevel - smoothLevelRef.current) * 0.24;
        const lv = smoothLevelRef.current;
        if (orbScaleRef.current) {
          orbScaleRef.current.style.transform = `scale(${(1 + lv * 0.24).toFixed(3)})`;
        }
        if (ringRef.current) {
          ringRef.current.style.transform = `scale(${(1.06 + lv * 0.42).toFixed(3)})`;
          ringRef.current.style.opacity = `${Math.min(0.65, 0.14 + lv * 0.55).toFixed(3)}`;
        }

        rafRef.current = requestAnimationFrame(loop);
      };

      rafRef.current = requestAnimationFrame(loop);
    } catch {
      setErrorMsg("Microphone permission denied. Allow mic access to use Live Voice.");
      setPhaseSync("error");
    }
  }, [cancelInflight, cleanup, enterListening, setPhaseSync, startRecorder, stopRecorder]);

  useEffect(() => {
    if (!open) {
      cleanup();
      return;
    }
    void startSession();
    return () => {
      cleanup();
    };
  }, [cleanup, open, startSession]);

  const handleToggleMute = () => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    if (next) {
      stopRecorder(false);
      setHearingSpeech(false);
      if (phaseRef.current === "listening") {
        setPhaseSync("muted");
      }
    } else if (phaseRef.current === "muted") {
      enterListening(false);
    }
  };

  const handleOrbTap = () => {
    if (micCtxRef.current?.state === "suspended") {
      void micCtxRef.current.resume().catch(() => undefined);
    }
    if (phaseRef.current === "speaking" || phaseRef.current === "thinking") {
      cancelInflight();
      if (mutedRef.current) {
        mutedRef.current = false;
        setMuted(false);
      }
      enterListening(false);
    } else if (phaseRef.current === "muted") {
      handleToggleMute();
    } else if (phaseRef.current === "error") {
      void startSession();
    }
  };

  const handleClose = () => {
    cleanup();
    if (onTurnCompleteRef.current) {
      void onTurnCompleteRef.current();
    }
    onClose();
  };

  if (!open) return null;

  const statusLabel =
    phase === "connecting"
      ? "Opening mic…"
      : phase === "muted"
        ? "Mic muted"
        : phase === "error"
          ? "Voice paused"
          : phase === "thinking"
            ? "Thinking… speak anytime to interrupt"
            : phase === "speaking"
              ? "Speaking · talk anytime to interrupt"
              : hearingSpeech
                ? "Hearing you…"
                : "Listening… just talk";

  const orbGradient =
    phase === "speaking"
      ? "radial-gradient(circle at 32% 28%, #F6D8C8 0%, #D97757 42%, #9B4326 78%, #3B1E14 100%)"
      : phase === "thinking"
        ? "radial-gradient(circle at 35% 30%, #EFE9DC 0%, #C96442 52%, #6E3826 100%)"
        : phase === "muted" || phase === "error"
          ? "radial-gradient(circle at 35% 30%, var(--border-strong) 0%, var(--text-soft) 100%)"
          : "radial-gradient(circle at 30% 26%, #FCEEE6 0%, #E69577 38%, #C96442 74%, #7A341D 100%)";

  const displayCaption =
    phase === "speaking" || (phase === "thinking" && aiCaption && !userCaption)
      ? aiCaption
      : userCaption || aiCaption;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-between bg-[var(--bg)]/95 p-6 text-[var(--text)] backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Live Voice chat with Sarvam Dost"
    >
      <div className="mx-auto flex w-full max-w-2xl items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              phase === "listening" || phase === "speaking"
                ? "bg-[var(--accent)]"
                : phase === "thinking"
                  ? "bg-[var(--warn)]"
                  : "bg-[var(--text-soft)]"
            }`}
          />
          <span className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--text-muted)]">
            Live Voice · {problemLabel}
          </span>
        </div>

        <select
          value={chatLang}
          onChange={(e) => onChatLangChange(e.target.value as ChatLang)}
          aria-label="Voice language"
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--text)] outline-none"
        >
          <option value="hinglish">Hinglish</option>
          <option value="hindi">Hindi</option>
          <option value="english">English</option>
        </select>
      </div>

      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center gap-8">
        <button
          type="button"
          onClick={handleOrbTap}
          aria-label={phase === "speaking" ? "Interrupt and listen" : "Voice assistant bubble"}
          className="relative flex h-64 w-64 cursor-pointer items-center justify-center rounded-full focus:outline-none sm:h-72 sm:w-72"
        >
          <div
            ref={ringRef}
            className={`pointer-events-none absolute inset-0 rounded-full border-2 border-[var(--accent)]/40 transition-colors ${
              phase === "listening" && hearingSpeech ? "fcp-ring-pulse" : ""
            }`}
            style={{ opacity: 0.2 }}
          />
          <div
            ref={orbScaleRef}
            className="flex h-52 w-52 items-center justify-center transition-[box-shadow] duration-200 sm:h-60 sm:w-60"
          >
            <div
              className={`relative h-full w-full ${
                phase === "thinking"
                  ? "fcp-orb-spin rounded-full"
                  : phase === "muted" || phase === "error"
                    ? "rounded-full"
                    : "fcp-orb-morph"
              }`}
              style={{
                background: orbGradient,
                boxShadow:
                  phase === "muted" || phase === "error"
                    ? "none"
                    : "0 20px 60px -15px rgba(201, 100, 66, 0.45), inset 0 -18px 36px rgba(45, 20, 12, 0.28)",
              }}
            >
              <div
                className="pointer-events-none absolute left-[18%] top-[16%] h-[34%] w-[42%] rounded-full opacity-55 blur-xl"
                style={{ background: "rgba(255, 248, 242, 0.85)" }}
              />
            </div>
          </div>
        </button>

        <div className="w-full space-y-2 text-center">
          <p className="text-sm font-medium tracking-tight text-[var(--text)]">{statusLabel}</p>
          {errorMsg ? (
            <p className="mx-auto max-w-md rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3.5 py-2 text-xs text-[var(--danger)]">
              {errorMsg}
            </p>
          ) : (
            <p className="mx-auto min-h-[2.75rem] max-w-lg text-sm leading-relaxed text-[var(--text-muted)]">
              {displayCaption
                ? displayCaption.replace(/\$\$+|\$/g, "").slice(0, 180) +
                  (displayCaption.length > 180 ? "…" : "")
                : "Ask about your approach, edge cases, or why your logic fails in Hinglish, Hindi, or English."}
            </p>
          )}
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-md flex-col items-center gap-3">
        <div className="flex items-center gap-5">
          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={muted ? "Unmute microphone" : "Mute microphone"}
            className={`inline-flex h-14 w-14 items-center justify-center rounded-full border transition ${
              muted
                ? "border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger)]"
                : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--accent)]"
            }`}
          >
            {muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          </button>

          <button
            type="button"
            onClick={handleClose}
            aria-label="End live voice chat"
            className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-[var(--danger)] text-white transition hover:opacity-90"
          >
            <PhoneOff className="h-5 w-5" />
          </button>
        </div>
        <p className="font-mono text-[11px] text-[var(--text-soft)]">
          Full-duplex · Sarvam Saaras v4 · 105B · Bulbul v3
        </p>
      </div>
    </div>
  );
}

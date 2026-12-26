"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, Loader2, Mic, MicOff, PhoneOff, RotateCcw } from "lucide-react";
import type { ChatLang } from "@/lib/types";

type VoicePhase = "connecting" | "listening" | "thinking" | "speaking" | "muted" | "error";
type ThinkStep = "transcribing" | "replying" | "voicing";

interface VoiceTurnPayload {
  userMessage?: {
    id: string;
    role: "user" | "assistant";
    lang: ChatLang;
    source: "text" | "voice";
    content: string;
    createdAt: string;
  };
  assistantMessage?: {
    id: string;
    role: "user" | "assistant";
    lang: ChatLang;
    source: "text" | "voice";
    content: string;
    createdAt: string;
  };
}

interface LiveVoiceOverlayProps {
  open: boolean;
  onClose: () => void;
  discussUrl: string;
  problemLabel: string;
  problemKey?: string;
  chatLang: ChatLang;
  currentCode: string;
  extraDiscussBody?: Record<string, unknown>;
  onTurnComplete?: (turn?: VoiceTurnPayload) => Promise<void> | void;
}

const SILENT_WAV_DATA_URL =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

let sharedAudioEl: HTMLAudioElement | null = null;

export function getSharedAudio(): HTMLAudioElement {
  if (!sharedAudioEl) {
    sharedAudioEl = new Audio();
    sharedAudioEl.preload = "auto";
  }
  return sharedAudioEl;
}

export function unlockVoiceAudio(): void {
  if (typeof window === "undefined") return;
  try {
    const el = getSharedAudio();
    el.muted = true;
    el.src = SILENT_WAV_DATA_URL;
    const p = el.play();
    if (p && typeof p.then === "function") {
      p.then(() => {
        el.pause();
        el.currentTime = 0;
        el.muted = false;
      }).catch(() => {
        el.muted = false;
      });
    } else {
      el.muted = false;
    }
  } catch {
    return;
  }
}

export function base64AudioToBlobUrl(
  audioBase64: string,
  mimeType: string = "audio/mpeg"
): string {
  const binary = window.atob(audioBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
}

export function toSpeakableText(text: string): string {
  const clean = text
    .replace(/```[\s\S]*?```/g, " code snippet ")
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, "$1 over $2")
    .replace(/\$\$+|\$/g, "")
    .replace(/\\le\b/g, " less than or equal to ")
    .replace(/\\ge\b/g, " greater than or equal to ")
    .replace(/\\neq\b/g, " not equal to ")
    .replace(/\\cdot\b/g, " times ")
    .replace(/\\times\b/g, " times ")
    .replace(/\\log\b/g, " log ")
    .replace(/\\sum\b/g, " sum ")
    .replace(/\\([a-zA-Z]+)/g, "$1 ")
    .replace(/([a-zA-Z])_\{([^}]+)\}/g, "$1 of $2")
    .replace(/([a-zA-Z])_([a-zA-Z0-9])/g, "$1 of $2")
    .replace(/(\w)\^\{([^}]+)\}/g, "$1 to the power $2")
    .replace(/(\w)\^([a-zA-Z0-9])/g, "$1 to the $2")
    .replace(/[*#_`~>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (clean.length <= 900) return clean;
  const sliced = clean.slice(0, 900);
  const lastPeriod = Math.max(
    sliced.lastIndexOf("."),
    sliced.lastIndexOf("?"),
    sliced.lastIndexOf("!")
  );
  return lastPeriod > 180 ? sliced.slice(0, lastPeriod + 1) : sliced;
}

function pickRecorderMime(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const preferred = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
  return preferred.find((t) => MediaRecorder.isTypeSupported(t));
}

function extForMime(mime: string): string {
  if (mime.includes("mp4")) return "mp4";
  if (mime.includes("ogg")) return "ogg";
  if (mime.includes("wav")) return "wav";
  return "webm";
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

function formatCallTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function LiveVoiceOverlay({
  open,
  onClose,
  discussUrl,
  problemLabel,
  problemKey,
  chatLang,
  currentCode,
  extraDiscussBody,
  onTurnComplete,
}: LiveVoiceOverlayProps) {
  const [phase, setPhase] = useState<VoicePhase>("connecting");
  const [thinkStep, setThinkStep] = useState<ThinkStep>("transcribing");
  const [hearingSpeech, setHearingSpeech] = useState(false);
  const [userCaption, setUserCaption] = useState("");
  const [aiCaption, setAiCaption] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [callSec, setCallSec] = useState(0);

  const orbScaleRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const barRefs = useRef<Array<HTMLDivElement | null>>([null, null, null, null, null]);
  const phaseRef = useRef<VoicePhase>("connecting");
  const mutedRef = useRef(false);
  const aliveRef = useRef(false);
  const turnSeqRef = useRef(0);
  const thinkingEnteredAtRef = useRef(0);

  const streamRef = useRef<MediaStream | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);
  const micBufRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const currentBlobUrlRef = useRef<string | null>(null);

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
  const noiseFloorRef = useRef(0.009);
  const smoothLevelRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const chatLangRef = useRef(chatLang);
  const currentCodeRef = useRef(currentCode);
  const extraBodyRef = useRef(extraDiscussBody);
  const onTurnCompleteRef = useRef(onTurnComplete);
  const discussUrlRef = useRef(discussUrl);
  const problemKeyRef = useRef(problemKey);

  chatLangRef.current = chatLang;
  currentCodeRef.current = currentCode;
  extraBodyRef.current = extraDiscussBody;
  onTurnCompleteRef.current = onTurnComplete;
  discussUrlRef.current = discussUrl;
  problemKeyRef.current = problemKey;

  const setPhaseSync = useCallback((next: VoicePhase) => {
    phaseRef.current = next;
    if (aliveRef.current) setPhase(next);
  }, []);

  const revokeBlobUrl = useCallback(() => {
    if (currentBlobUrlRef.current) {
      URL.revokeObjectURL(currentBlobUrlRef.current);
      currentBlobUrlRef.current = null;
    }
  }, []);

  const stopAudioPlayback = useCallback(() => {
    const el = sharedAudioEl;
    if (el) {
      el.onended = null;
      el.onerror = null;
      el.pause();
      el.currentTime = 0;
    }
    revokeBlobUrl();
  }, [revokeBlobUrl]);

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
    let rec: MediaRecorder;
    try {
      rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    } catch {
      setErrorMsg("This browser could not start microphone recording.");
      setPhaseSync("error");
      return;
    }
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
      if (blob.size < 350) {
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
      setErrorMsg("Could not capture audio. Tap Retry to restart the mic.");
      setPhaseSync("error");
    }
  }, [setPhaseSync, stopRecorder]);

  const enterListening = useCallback(() => {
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
    hasSpokenRef.current = false;
    speechStartedAtRef.current = 0;
    lastVoiceAtRef.current = 0;
    setHearingSpeech(false);
    setPhaseSync("listening");
    startRecorder();
  }, [setPhaseSync, startRecorder]);

  processTurnRef.current = async (blob: Blob, seq: number) => {
    setHearingSpeech(false);
    setErrorMsg(null);
    thinkingEnteredAtRef.current = performance.now();
    setThinkStep("transcribing");
    setPhaseSync("thinking");

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const form = new FormData();
      form.append("audio", blob, `voice.${extForMime(blob.type || "audio/webm")}`);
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
      if (sttRes.status === 429 || sttRes.status === 403) {
        setErrorMsg(sttData.error || "Rate limit reached. Tap Retry shortly.");
        setPhaseSync("error");
        return;
      }
      if (!sttRes.ok) {
        setErrorMsg(sttData.error || "Could not hear that clearly. Try again.");
        enterListening();
        return;
      }
      const transcript = (sttData.transcript ?? "").trim();
      if (!transcript || transcript.replace(/[.…,!?]/g, "").trim().length < 2) {
        enterListening();
        return;
      }

      setUserCaption(transcript);
      setThinkStep("replying");

      const discussRes = await fetch(discussUrlRef.current, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(extraBodyRef.current ?? {}),
          content: transcript,
          chatLang: chatLangRef.current,
          currentCode: currentCodeRef.current,
          problemKey: problemKeyRef.current,
          isVoice: true,
          voiceMode: true,
        }),
        signal: controller.signal,
      });
      if (seq !== turnSeqRef.current || !aliveRef.current) return;

      const discussData = (await discussRes.json().catch(() => ({}))) as VoiceTurnPayload & {
        error?: string;
      };
      if (discussRes.status === 429 || discussRes.status === 403) {
        setErrorMsg(discussData.error || "Voice chat paused.");
        setPhaseSync("error");
        return;
      }
      if (!discussRes.ok || !discussData.assistantMessage?.content) {
        setErrorMsg(discussData.error || "Sarvam Dost could not reply right now.");
        enterListening();
        return;
      }

      const replyText = discussData.assistantMessage.content;
      setAiCaption(replyText);
      if (onTurnCompleteRef.current) {
        void onTurnCompleteRef.current(discussData);
      }

      const speakable = toSpeakableText(replyText);
      if (!speakable) {
        enterListening();
        return;
      }

      setThinkStep("voicing");
      const ttsRes = await fetch("/api/ai/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: speakable, chatLang: chatLangRef.current }),
        signal: controller.signal,
      });
      if (seq !== turnSeqRef.current || !aliveRef.current) return;

      const ttsData = (await ttsRes.json().catch(() => ({}))) as {
        audioBase64?: string;
        mimeType?: string;
        error?: string;
      };
      if (!ttsRes.ok || !ttsData.audioBase64) {
        setErrorMsg(ttsData.error || "Audio failed — reply saved to chat.");
        enterListening();
        return;
      }

      stopAudioPlayback();
      const blobUrl = base64AudioToBlobUrl(
        ttsData.audioBase64,
        ttsData.mimeType || "audio/mpeg"
      );
      currentBlobUrlRef.current = blobUrl;

      const el = getSharedAudio();
      el.muted = false;
      el.src = blobUrl;
      el.onended = () => {
        if (seq !== turnSeqRef.current || !aliveRef.current) return;
        revokeBlobUrl();
        restartTimerRef.current = setTimeout(() => {
          if (seq === turnSeqRef.current && aliveRef.current) {
            enterListening();
          }
        }, 220);
      };
      el.onerror = () => {
        if (seq !== turnSeqRef.current || !aliveRef.current) return;
        revokeBlobUrl();
        enterListening();
      };

      bargeStartRef.current = 0;
      setPhaseSync("speaking");
      await el.play().catch(() => {
        revokeBlobUrl();
        if (seq === turnSeqRef.current && aliveRef.current) {
          setErrorMsg("Tap the orb once to allow audio playback.");
          enterListening();
        }
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      if (seq !== turnSeqRef.current || !aliveRef.current) return;
      setErrorMsg("Connection blip. Listening again…");
      enterListening();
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
  }, [cancelInflight, stopRecorder]);

  const startSession = useCallback(async () => {
    cleanup();
    aliveRef.current = true;
    mutedRef.current = false;
    setMuted(false);
    setErrorMsg(null);
    setUserCaption("");
    setAiCaption("");
    setCallSec(0);
    setHearingSpeech(false);
    setPhaseSync("connecting");

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setErrorMsg("Microphone unavailable. Open this site over HTTPS or localhost.");
      setPhaseSync("error");
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch {
      if (!aliveRef.current) return;
      setErrorMsg("Microphone permission denied. Allow mic access and tap Retry.");
      setPhaseSync("error");
      return;
    }

    if (!aliveRef.current) {
      stream.getTracks().forEach((tr) => tr.stop());
      return;
    }
    streamRef.current = stream;

    try {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) {
        setErrorMsg("Audio analysis is unsupported in this browser.");
        setPhaseSync("error");
        return;
      }
      const audioCtx = new AudioCtor();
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
          if (now - calibrationStart >= 350) {
            const avg =
              calibrationSamples.reduce((acc, v) => acc + v, 0) /
              Math.max(1, calibrationSamples.length);
            noiseFloorRef.current = Math.min(0.03, Math.max(0.005, avg));
            enterListening();
          }
          rafRef.current = requestAnimationFrame(loop);
          return;
        }

        const speechThreshold = Math.min(0.065, Math.max(0.016, noiseFloorRef.current * 2.5));
        const bargeThreshold = Math.min(0.14, Math.max(0.065, speechThreshold * 2.3));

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
              if (silenceMs >= 1100 && speechMs >= 260) {
                hasSpokenRef.current = false;
                stopRecorder(true);
              } else if (totalMs >= 25_000) {
                hasSpokenRef.current = false;
                if (speechMs >= 260) {
                  stopRecorder(true);
                } else {
                  setHearingSpeech(false);
                  startRecorder();
                }
              } else if (silenceMs >= 1100 && speechMs < 260) {
                hasSpokenRef.current = false;
                setHearingSpeech(false);
                startRecorder();
              }
            } else if (micRms < speechThreshold && now - recorderStartedAtRef.current >= 12_000) {
              startRecorder();
            }
          } else if (phaseRef.current === "speaking" || phaseRef.current === "thinking") {
            const allowBarge =
              phaseRef.current === "speaking" || now - thinkingEnteredAtRef.current >= 450;
            if (allowBarge && micRms > bargeThreshold) {
              if (bargeStartRef.current === 0) {
                bargeStartRef.current = now;
              } else if (now - bargeStartRef.current >= 280) {
                cancelInflight();
                enterListening();
              }
            } else {
              bargeStartRef.current = 0;
            }
          }
        }

        let targetLevel = 0;
        if (phaseRef.current === "listening" && !mutedRef.current) {
          targetLevel = Math.min(1, micRms * 8.5);
        } else if (phaseRef.current === "speaking") {
          const wave = Math.abs(Math.sin(now / 145)) * 0.42 + Math.abs(Math.sin(now / 235)) * 0.25;
          targetLevel = Math.min(1, 0.2 + wave);
        } else if (phaseRef.current === "thinking") {
          targetLevel = 0.14 + 0.06 * Math.sin(now / 320);
        }

        smoothLevelRef.current += (targetLevel - smoothLevelRef.current) * 0.26;
        const lv = smoothLevelRef.current;

        if (orbScaleRef.current) {
          orbScaleRef.current.style.transform = `scale(${(1 + lv * 0.16).toFixed(3)})`;
        }
        if (ringRef.current) {
          ringRef.current.style.transform = `scale(${(1.04 + lv * 0.3).toFixed(3)})`;
          ringRef.current.style.opacity = `${Math.min(0.55, 0.12 + lv * 0.42).toFixed(3)}`;
        }
        const weights = [0.55, 0.85, 1, 0.82, 0.5];
        for (let i = 0; i < barRefs.current.length; i += 1) {
          const bar = barRefs.current[i];
          if (!bar) continue;
          const jitter =
            phaseRef.current === "speaking" ? Math.abs(Math.sin(now / (115 + i * 28))) * 0.3 : 0;
          const h = Math.max(4, Math.round((lv * weights[i] + jitter) * 14));
          bar.style.height = `${Math.min(16, h)}px`;
        }

        rafRef.current = requestAnimationFrame(loop);
      };

      rafRef.current = requestAnimationFrame(loop);
    } catch {
      setErrorMsg("Could not initialize voice audio. Tap Retry to try again.");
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

  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => setCallSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [open]);

  const handleToggleMute = useCallback(() => {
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
      unlockVoiceAudio();
      enterListening();
    }
  }, [enterListening, setPhaseSync, stopRecorder]);

  const handleClose = useCallback(() => {
    cleanup();
    if (onTurnCompleteRef.current) {
      void onTurnCompleteRef.current();
    }
    onClose();
  }, [cleanup, onClose]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (e.key === "Escape") {
        e.preventDefault();
        handleClose();
      } else if (!inInput && e.key.toLowerCase() === "m") {
        handleToggleMute();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleClose, handleToggleMute, open]);

  const handleSendNow = () => {
    if (phaseRef.current === "listening" && hasSpokenRef.current) {
      hasSpokenRef.current = false;
      stopRecorder(true);
    }
  };

  const handleOrbTap = () => {
    unlockVoiceAudio();
    if (micCtxRef.current?.state === "suspended") {
      void micCtxRef.current.resume().catch(() => undefined);
    }
    if (phaseRef.current === "speaking" || phaseRef.current === "thinking") {
      cancelInflight();
      if (mutedRef.current) {
        mutedRef.current = false;
        setMuted(false);
      }
      enterListening();
    } else if (phaseRef.current === "listening" && hasSpokenRef.current) {
      handleSendNow();
    } else if (phaseRef.current === "muted") {
      handleToggleMute();
    } else if (phaseRef.current === "error") {
      void startSession();
    }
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
            ? thinkStep === "transcribing"
              ? "Transcribing…"
              : thinkStep === "voicing"
                ? "Preparing voice…"
                : "Thinking…"
            : phase === "speaking"
              ? "Speaking · talk to interrupt"
              : hearingSpeech
                ? "Hearing you…"
                : "Listening… just talk";

  const orbStyle =
    phase === "muted" || phase === "error"
      ? "var(--border-strong)"
      : phase === "thinking"
        ? "radial-gradient(circle at 35% 32%, var(--surface) 0%, var(--warn) 68%, var(--accent) 100%)"
        : "radial-gradient(circle at 34% 30%, #F5DDD0 0%, var(--accent) 58%, var(--accent-hover) 100%)";

  const rawCaption =
    phase === "speaking" ? aiCaption : phase === "thinking" ? userCaption || aiCaption : "";
  const cleanCaption = rawCaption ? toSpeakableText(rawCaption) : "";

  return (
    <div
      className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-y-auto bg-[var(--surface)] px-4 py-2 text-[var(--text)] sm:flex-row sm:gap-6 sm:px-5"
      role="region"
      aria-label="Live Voice chat with Sarvam Dost"
    >
      <button
        type="button"
        onClick={handleOrbTap}
        aria-label={
          phase === "speaking"
            ? "Interrupt and listen"
            : phase === "listening" && hearingSpeech
              ? "Send utterance now"
              : "Voice bubble"
        }
        className="relative flex h-24 w-24 shrink-0 cursor-pointer items-center justify-center rounded-full sm:h-28 sm:w-28"
      >
        <div
          ref={ringRef}
          className={`pointer-events-none absolute inset-0 rounded-full border border-[var(--accent)]/50 ${
            phase === "listening" && hearingSpeech ? "fcp-ring-pulse" : ""
          }`}
          style={{ opacity: 0.18 }}
        />
        <div ref={orbScaleRef} className="flex h-20 w-20 items-center justify-center sm:h-24 sm:w-24">
          <div
            className={`relative h-full w-full ${
              phase === "thinking"
                ? "fcp-orb-spin rounded-full"
                : phase === "muted" || phase === "error"
                  ? "rounded-full"
                  : "fcp-orb-morph"
            }`}
            style={{
              background: orbStyle,
              border: "1px solid var(--border)",
            }}
          />
        </div>
      </button>

      <div className="flex min-w-0 max-w-md flex-1 flex-col items-center gap-1.5 text-center sm:items-start sm:text-left">
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-center gap-2 sm:justify-start"
        >
          {phase === "connecting" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
          ) : (
            <div className="flex h-4 items-center gap-0.5" aria-hidden="true">
              {[0, 1, 2, 3, 4].map((idx) => (
                <div
                  key={idx}
                  ref={(node) => {
                    barRefs.current[idx] = node;
                  }}
                  className={`w-1 rounded-full ${
                    phase === "muted" || phase === "error"
                      ? "bg-[var(--border-strong)]"
                      : phase === "thinking"
                        ? "bg-[var(--warn)]"
                        : "bg-[var(--accent)]"
                  }`}
                  style={{ height: "4px" }}
                />
              ))}
            </div>
          )}
          <span className="text-xs font-semibold text-[var(--text)]">{statusLabel}</span>
          <span className="font-mono text-[11px] tabular-nums text-[var(--text-soft)]">
            {formatCallTime(callSec)}
          </span>
        </div>

        {errorMsg ? (
          <p
            role="alert"
            className="w-full rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-2.5 py-1.5 text-xs text-[var(--danger)]"
          >
            {errorMsg}
          </p>
        ) : (
          <p className="line-clamp-2 w-full text-xs leading-relaxed text-[var(--text-muted)]">
            {cleanCaption ||
              `Live on ${problemLabel}. Speak naturally in ${chatLang} — interrupt anytime.`}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5 sm:justify-start">
          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={muted ? "Unmute microphone" : "Mute microphone"}
            title={muted ? "Unmute (M)" : "Mute (M)"}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition ${
              muted
                ? "border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger)]"
                : "border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--text)] hover:border-[var(--accent)]"
            }`}
          >
            {muted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
          </button>

          {phase === "listening" && hearingSpeech && (
            <button
              type="button"
              onClick={handleSendNow}
              className="ed-btn-accent inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-medium"
            >
              <ArrowUp className="h-3 w-3" />
              Send
            </button>
          )}

          {phase === "error" && (
            <button
              type="button"
              onClick={() => {
                unlockVoiceAudio();
                void startSession();
              }}
              className="ed-btn-accent inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-medium"
            >
              <RotateCcw className="h-3 w-3" />
              Retry
            </button>
          )}

          <button
            type="button"
            onClick={handleClose}
            aria-label="End live voice chat"
            title="End (Esc)"
            className="ed-btn-danger inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition"
          >
            <PhoneOff className="h-3 w-3" />
            End
          </button>
        </div>
      </div>
    </div>
  );
}

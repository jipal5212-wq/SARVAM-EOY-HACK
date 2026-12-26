"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, Loader2, Mic, MicOff, PhoneOff, RotateCcw } from "lucide-react";
import { toSpeakableText } from "@/lib/voice-text";
import type { ChatLang } from "@/lib/types";

export { toSpeakableText };

type VoicePhase = "connecting" | "listening" | "thinking" | "speaking" | "muted" | "error";
type ThinkStep = "transcribing" | "replying" | "voicing";
type VadEngine = "silero" | "rms";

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

interface LiveReviewPill {
  status: "ok" | "bug" | "edge_case" | "hint";
  headline: string;
  detail: string;
  lineHint: string | null;
}

interface LiveVoiceOverlayProps {
  open: boolean;
  onClose: () => void;
  discussUrl: string;
  spaceCode?: string;
  problemLabel: string;
  problemKey?: string;
  chatLang: ChatLang;
  currentCode: string;
  getLatestCode?: () => string;
  liveReview?: LiveReviewPill | null;
  extraDiscussBody?: Record<string, unknown>;
  onTurnStart?: () => void;
  onTurnComplete?: (turn?: VoiceTurnPayload) => Promise<void> | void;
}

interface AudioQueueItem {
  blobUrl: string;
  text: string;
  seq: number;
}

interface MicVadHandle {
  start: () => Promise<void> | void;
  pause: () => Promise<void> | void;
  destroy: () => Promise<void> | void;
}

const SILENT_WAV_DATA_URL =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";
const VAD_ASSET_BASE = "https://cdn.jsdelivr.net/npm/@ricky0123/vad-web@0.0.31/dist/";
const ORT_WASM_BASE = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/";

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

function encodePcm16Wav(samples: Float32Array, sampleRate: number = 16000): Blob {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);
  const writeStr = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return new Blob([buffer], { type: "audio/wav" });
}

function pickRecorderMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return "";
}

function mimeToExt(mime: string): string {
  const m = mime.toLowerCase();
  if (m.includes("wav")) return "wav";
  if (m.includes("mp4")) return "mp4";
  if (m.includes("ogg")) return "ogg";
  return "webm";
}

function computeRms(buf: Uint8Array<ArrayBuffer>): number {
  let sum = 0;
  for (let i = 0; i < buf.length; i += 1) {
    const v = (buf[i] - 128) / 128;
    sum += v * v;
  }
  return Math.sqrt(sum / buf.length);
}

function computeFloatRms(frame: Float32Array): number {
  if (frame.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < frame.length; i += 1) {
    sum += frame[i] * frame[i];
  }
  return Math.sqrt(sum / frame.length);
}

function formatCallDuration(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function LiveVoiceOverlay({
  open,
  onClose,
  discussUrl,
  spaceCode,
  problemLabel,
  problemKey,
  chatLang,
  currentCode,
  getLatestCode,
  liveReview,
  extraDiscussBody,
  onTurnStart,
  onTurnComplete,
}: LiveVoiceOverlayProps) {
  const [phase, setPhase] = useState<VoicePhase>("connecting");
  const [thinkStep, setThinkStep] = useState<ThinkStep>("transcribing");
  const [vadEngine, setVadEngine] = useState<VadEngine>("silero");
  const [userCaption, setUserCaption] = useState("");
  const [aiCaption, setAiCaption] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [hearingSpeech, setHearingSpeech] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const [micActive, setMicActive] = useState(false);
  const [lastClipSec, setLastClipSec] = useState<number | null>(null);
  const [activeToolLabel, setActiveToolLabel] = useState<string | null>(null);
  const [boxSize, setBoxSize] = useState({ w: 320, h: 240 });
  const rootRef = useRef<HTMLDivElement | null>(null);
  const lastLevelPaintRef = useRef(0);

  const phaseRef = useRef<VoicePhase>("connecting");
  const mutedRef = useRef(false);
  const aliveRef = useRef(false);
  const turnSeqRef = useRef(0);
  const streamDoneRef = useRef(true);
  const playingQueueRef = useRef(false);
  const audioQueueRef = useRef<AudioQueueItem[]>([]);
  const currentBlobUrlRef = useRef<string | null>(null);
  const vadHandleRef = useRef<MicVadHandle | null>(null);
  const vadModeRef = useRef<VadEngine>("silero");
  const sileroChunksRef = useRef<Float32Array[]>([]);
  const sileroSpeechStartRef = useRef(0);
  const sileroFlushingRef = useRef(false);
  const hearingSpeechRef = useRef(false);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);
  const micBufRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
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
  const noiseFloorRef = useRef(0.009);
  const smoothLevelRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const bargeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const chatLangRef = useRef(chatLang);
  const currentCodeRef = useRef(currentCode);
  const getLatestCodeRef = useRef(getLatestCode);
  const extraBodyRef = useRef(extraDiscussBody);
  const onTurnStartRef = useRef(onTurnStart);
  const onTurnCompleteRef = useRef(onTurnComplete);
  const discussUrlRef = useRef(discussUrl);
  const spaceCodeRef = useRef(spaceCode);
  const problemKeyRef = useRef(problemKey);

  chatLangRef.current = chatLang;
  currentCodeRef.current = currentCode;
  getLatestCodeRef.current = getLatestCode;
  extraBodyRef.current = extraDiscussBody;
  onTurnStartRef.current = onTurnStart;
  onTurnCompleteRef.current = onTurnComplete;
  discussUrlRef.current = discussUrl;
  spaceCodeRef.current = spaceCode;
  problemKeyRef.current = problemKey;

  const setPhaseSync = useCallback((next: VoicePhase) => {
    phaseRef.current = next;
    if (aliveRef.current) setPhase(next);
  }, []);

  const clearAudioQueue = useCallback(() => {
    for (const item of audioQueueRef.current) {
      URL.revokeObjectURL(item.blobUrl);
    }
    audioQueueRef.current = [];
    if (currentBlobUrlRef.current) {
      URL.revokeObjectURL(currentBlobUrlRef.current);
      currentBlobUrlRef.current = null;
    }
    playingQueueRef.current = false;
    const el = sharedAudioEl;
    if (el) {
      el.onended = null;
      el.onerror = null;
      el.pause();
      el.currentTime = 0;
    }
  }, []);

  const cancelInflight = useCallback(() => {
    if (bargeTimerRef.current) {
      clearTimeout(bargeTimerRef.current);
      bargeTimerRef.current = null;
    }
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    streamDoneRef.current = true;
    clearAudioQueue();
    turnSeqRef.current += 1;
  }, [clearAudioQueue]);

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

  const processTurnRef = useRef<(blob: Blob, seq: number, filename?: string) => Promise<void>>(
    async () => undefined
  );

  const startRmsRecorder = useCallback(() => {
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
      const cleanMime = (rec.mimeType || "audio/webm").split(";")[0]?.trim().toLowerCase() || "audio/webm";
      const blob = new Blob(entry.chunks, { type: cleanMime });
      if (blob.size < 350) {
        if (aliveRef.current && !mutedRef.current && phaseRef.current === "listening") {
          hasSpokenRef.current = false;
          setHearingSpeech(false);
          startRmsRecorder();
        }
        return;
      }
      setLastClipSec(Math.max(0.2, Math.round((performance.now() - speechStartedAtRef.current) / 100) / 10));
      void processTurnRef.current(blob, entry.seq, `voice.${mimeToExt(cleanMime)}`);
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

  const flushSileroBuffer = useCallback(() => {
    if (sileroFlushingRef.current || !aliveRef.current || mutedRef.current) return;
    if (phaseRef.current !== "listening") return;
    const chunks = sileroChunksRef.current;
    sileroChunksRef.current = [];
    sileroSpeechStartRef.current = 0;
    hearingSpeechRef.current = false;
    setHearingSpeech(false);
    if (chunks.length === 0) return;
    let totalLen = 0;
    for (const c of chunks) totalLen += c.length;
    if (totalLen < 2800) return;
    const merged = new Float32Array(totalLen);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.length;
    }
    sileroFlushingRef.current = true;
    const wavBlob = encodePcm16Wav(merged, 16000);
    setLastClipSec(Math.round((merged.length / 16000) * 10) / 10);
    const seq = turnSeqRef.current;
    void processTurnRef.current(wavBlob, seq, "speech.wav").finally(() => {
      sileroFlushingRef.current = false;
    });
  }, []);

  const enterListening = useCallback(() => {
    if (!aliveRef.current) return;
    if (mutedRef.current) {
      setPhaseSync("muted");
      return;
    }
    hasSpokenRef.current = false;
    speechStartedAtRef.current = 0;
    lastVoiceAtRef.current = 0;
    sileroChunksRef.current = [];
    sileroSpeechStartRef.current = 0;
    sileroFlushingRef.current = false;
    hearingSpeechRef.current = false;
    setHearingSpeech(false);
    setPhaseSync("listening");
    if (vadModeRef.current === "rms") {
      startRmsRecorder();
    }
  }, [setPhaseSync, startRmsRecorder]);

  const pumpAudioQueue = useCallback(
    (seq: number) => {
      if (playingQueueRef.current || !aliveRef.current || seq !== turnSeqRef.current) return;
      const next = audioQueueRef.current.shift();
      if (!next) {
        if (streamDoneRef.current && phaseRef.current === "speaking") {
          restartTimerRef.current = setTimeout(() => {
            if (seq === turnSeqRef.current && aliveRef.current && !mutedRef.current) {
              enterListening();
            }
          }, 180);
        }
        return;
      }

      playingQueueRef.current = true;
      if (currentBlobUrlRef.current) {
        URL.revokeObjectURL(currentBlobUrlRef.current);
      }
      currentBlobUrlRef.current = next.blobUrl;
      setPhaseSync("speaking");

      const el = getSharedAudio();
      el.muted = false;
      el.src = next.blobUrl;
      el.onended = () => {
        if (currentBlobUrlRef.current === next.blobUrl) {
          URL.revokeObjectURL(next.blobUrl);
          currentBlobUrlRef.current = null;
        }
        playingQueueRef.current = false;
        if (seq !== turnSeqRef.current || !aliveRef.current) return;
        pumpAudioQueue(seq);
      };
      el.onerror = () => {
        if (currentBlobUrlRef.current === next.blobUrl) {
          URL.revokeObjectURL(next.blobUrl);
          currentBlobUrlRef.current = null;
        }
        playingQueueRef.current = false;
        if (seq !== turnSeqRef.current || !aliveRef.current) return;
        pumpAudioQueue(seq);
      };
      void el.play().catch(() => {
        playingQueueRef.current = false;
        if (currentBlobUrlRef.current === next.blobUrl) {
          URL.revokeObjectURL(next.blobUrl);
          currentBlobUrlRef.current = null;
        }
        if (seq === turnSeqRef.current && aliveRef.current) {
          setErrorMsg("Tap the orb once to allow audio playback.");
          enterListening();
        }
      });
    },
    [enterListening, setPhaseSync]
  );

  const enqueueAudioChunk = useCallback(
    (blobUrl: string, text: string, seq: number) => {
      if (seq !== turnSeqRef.current || !aliveRef.current) {
        URL.revokeObjectURL(blobUrl);
        return;
      }
      audioQueueRef.current.push({ blobUrl, text, seq });
      pumpAudioQueue(seq);
    },
    [pumpAudioQueue]
  );

  processTurnRef.current = async (blob: Blob, seq: number, filename: string = "speech.wav") => {
    if (!aliveRef.current || seq !== turnSeqRef.current) return;
    setErrorMsg(null);
    setHearingSpeech(false);
    setPhaseSync("thinking");
    setThinkStep("transcribing");
    streamDoneRef.current = false;

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const form = new FormData();
      form.append("audio", blob, filename);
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
      if (!transcript || transcript.replace(/[.…,!?।]/g, "").trim().length < 2) {
        setErrorMsg("Heard audio, but speech was unclear. Speak a bit closer to the mic.");
        enterListening();
        return;
      }

      setUserCaption(transcript);
      setAiCaption("");
      setThinkStep("replying");
      if (onTurnStartRef.current) {
        onTurnStartRef.current();
      }

      const liveCode = getLatestCodeRef.current
        ? getLatestCodeRef.current()
        : currentCodeRef.current;
      const extra = extraBodyRef.current ?? {};
      const voiceBody: Record<string, unknown> = {
        mode: spaceCodeRef.current ? "space" : "solo",
        ...(spaceCodeRef.current ? { spaceCode: spaceCodeRef.current } : {}),
        ...(extra.soloContext ? { soloContext: extra.soloContext } : {}),
        content: transcript,
        chatLang: chatLangRef.current,
        currentCode: liveCode,
        problemKey: problemKeyRef.current,
      };

      const streamRes = await fetch("/api/ai/voice-turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(voiceBody),
        signal: controller.signal,
      });
      if (seq !== turnSeqRef.current || !aliveRef.current) return;

      if (streamRes.status === 429 || streamRes.status === 403) {
        const errData = (await streamRes.json().catch(() => ({}))) as { error?: string };
        setErrorMsg(errData.error || "Voice chat paused.");
        setPhaseSync("error");
        return;
      }

      if (!streamRes.ok || !streamRes.body) {
        const errData = (await streamRes.json().catch(() => ({}))) as { error?: string };
        setErrorMsg(errData.error || "Codi could not reply right now.");
        enterListening();
        return;
      }

      const reader = streamRes.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = "";
      let captionAcc = "";
      let receivedAnyAudio = false;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (seq !== turnSeqRef.current || !aliveRef.current) break;

        sseBuffer += decoder.decode(value, { stream: true });
        const events = sseBuffer.split(/\r?\n\r?\n/);
        sseBuffer = events.pop() ?? "";

        for (const ev of events) {
          const line = ev.split(/\r?\n/).find((l) => l.startsWith("data:"));
          if (!line) continue;
          const raw = line.slice(5).trim();
          if (!raw) continue;
          let msg: {
            type?: string;
            name?: string;
            label?: string;
            tool?: string | null;
            spokenText?: string;
            text?: string;
            audioBase64?: string;
            mimeType?: string;
            error?: string;
            userMessage?: VoiceTurnPayload["userMessage"];
            assistantMessage?: VoiceTurnPayload["assistantMessage"];
          };
          try {
            msg = JSON.parse(raw);
          } catch {
            continue;
          }

          if (msg.type === "tool" && msg.label) {
            setActiveToolLabel(msg.label);
            setThinkStep("replying");
          } else if (msg.type === "delta" && msg.text) {
            captionAcc += msg.text;
            setAiCaption(captionAcc);
            if (!receivedAnyAudio) {
              setThinkStep("voicing");
            }
          } else if (msg.type === "audio" && msg.audioBase64) {
            setActiveToolLabel(null);
            receivedAnyAudio = true;
            const blobUrl = base64AudioToBlobUrl(
              msg.audioBase64,
              msg.mimeType || "audio/mpeg"
            );
            enqueueAudioChunk(blobUrl, msg.text || "", seq);
          } else if (msg.type === "done") {
            setActiveToolLabel(null);
            if (msg.spokenText) {
              setAiCaption(msg.spokenText);
            } else if (msg.assistantMessage?.content) {
              setAiCaption(msg.assistantMessage.content);
            }
            if (onTurnCompleteRef.current) {
              void onTurnCompleteRef.current({
                userMessage: msg.userMessage,
                assistantMessage: msg.assistantMessage,
              });
            }
          } else if (msg.type === "error") {
            setActiveToolLabel(null);
            setErrorMsg(msg.error || "Voice turn interrupted.");
          }
        }
      }

      streamDoneRef.current = true;
      if (seq !== turnSeqRef.current || !aliveRef.current) return;
      if (!playingQueueRef.current && audioQueueRef.current.length === 0) {
        enterListening();
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      if (seq !== turnSeqRef.current || !aliveRef.current) return;
      streamDoneRef.current = true;
      setErrorMsg("Connection blip. Listening again…");
      enterListening();
    }
  };

  const cleanup = useCallback(() => {
    aliveRef.current = false;
    cancelInflight();
    stopRecorder(false);
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (vadHandleRef.current) {
      const h = vadHandleRef.current;
      vadHandleRef.current = null;
      void Promise.resolve(h.destroy()).catch(() => undefined);
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    micAnalyserRef.current = null;
    micBufRef.current = null;
  }, [cancelInflight, stopRecorder]);

  const interruptAndListen = useCallback(() => {
    if (!aliveRef.current || mutedRef.current) return;
    cancelInflight();
    stopRecorder(false);
    if (vadModeRef.current === "rms") {
      enterListening();
    } else {
      setHearingSpeech(true);
      setPhaseSync("listening");
    }
  }, [cancelInflight, enterListening, setPhaseSync, stopRecorder]);

  const startRmsFallbackLoop = useCallback(() => {
    const loop = () => {
      if (!aliveRef.current) return;
      const analyser = micAnalyserRef.current;
      const buf = micBufRef.current;
      if (analyser && buf && !mutedRef.current) {
        analyser.getByteTimeDomainData(buf);
        const rms = computeRms(buf);
        smoothLevelRef.current = smoothLevelRef.current * 0.72 + Math.min(1, rms * 10) * 0.28;
        setLevel(smoothLevelRef.current);

        const now = performance.now();
        const curPhase = phaseRef.current;
        if (curPhase === "listening") {
          const startThresh = Math.max(0.02, noiseFloorRef.current * 2.4);
          const keepThresh = Math.max(0.013, noiseFloorRef.current * 1.7);
          const paintNow = performance.now();
          if (paintNow - lastLevelPaintRef.current >= 55) {
            lastLevelPaintRef.current = paintNow;
            setMicActive(rms >= keepThresh);
          }
          if (!hasSpokenRef.current && rms < startThresh * 0.8) {
            noiseFloorRef.current = noiseFloorRef.current * 0.96 + rms * 0.04;
          }
          if (rms >= startThresh) {
            if (!hasSpokenRef.current) {
              hasSpokenRef.current = true;
              speechStartedAtRef.current = now;
              setHearingSpeech(true);
            }
            lastVoiceAtRef.current = now;
          } else if (hasSpokenRef.current && rms >= keepThresh) {
            lastVoiceAtRef.current = now;
          }
          const silenceMs = hasSpokenRef.current ? now - lastVoiceAtRef.current : 0;
          const speechMs = hasSpokenRef.current ? lastVoiceAtRef.current - speechStartedAtRef.current : 0;
          const totalMs = now - recorderStartedAtRef.current;
          if (hasSpokenRef.current && silenceMs >= 1050 && speechMs >= 260) {
            hasSpokenRef.current = false;
            setHearingSpeech(false);
            stopRecorder(true);
          } else if (totalMs >= 25_000) {
            const shouldSubmit = hasSpokenRef.current && speechMs >= 260;
            hasSpokenRef.current = false;
            setHearingSpeech(false);
            stopRecorder(shouldSubmit);
            if (!shouldSubmit) startRmsRecorder();
          }
        }
      } else {
        smoothLevelRef.current *= 0.8;
        setLevel(smoothLevelRef.current);
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
  }, [startRmsRecorder, stopRecorder]);

  const startSession = useCallback(async () => {
    cleanup();
    aliveRef.current = true;
    setErrorMsg(null);
    setMuted(false);
    mutedRef.current = false;
    setUserCaption("");
    setAiCaption("");
    setCallSeconds(0);
    setPhaseSync("connecting");
    unlockVoiceAudio();

    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg("This browser does not support microphone capture.");
      setPhaseSync("error");
      return;
    }

    try {
      const vadMod = await import("@ricky0123/vad-web");
      if (!aliveRef.current) return;
      const myVad = await vadMod.MicVAD.new({
        model: "v5",
        onnxWASMBasePath: ORT_WASM_BASE,
        baseAssetPath: VAD_ASSET_BASE,
        processorType: "auto",
        positiveSpeechThreshold: 0.6,
        negativeSpeechThreshold: 0.4,
        redemptionMs: 700,
        minSpeechMs: 220,
        onFrameProcessed: (probs, frame) => {
          if (!aliveRef.current || mutedRef.current) return;
          const p = typeof probs?.isSpeech === "number" ? probs.isSpeech : 0;
          const rms = frame ? computeFloatRms(frame) : 0;
          const combined = Math.max(p, Math.min(1, rms * 14));
          smoothLevelRef.current = smoothLevelRef.current * 0.65 + combined * 0.35;
          const now = performance.now();
          if (phaseRef.current === "listening" && hearingSpeechRef.current && frame && !sileroFlushingRef.current) {
            sileroChunksRef.current.push(new Float32Array(frame));
            if (sileroSpeechStartRef.current > 0 && now - sileroSpeechStartRef.current >= 15_000) {
              flushSileroBuffer();
              return;
            }
          }
          if (now - lastLevelPaintRef.current >= 55) {
            lastLevelPaintRef.current = now;
            setLevel(smoothLevelRef.current);
            setMicActive(rms > 0.015 || p > 0.45);
          }
        },
        onSpeechStart: () => {
          if (!aliveRef.current || mutedRef.current) return;
          if (phaseRef.current === "thinking") {
            return;
          }
          if (phaseRef.current === "speaking") {
            if (bargeTimerRef.current) clearTimeout(bargeTimerRef.current);
            bargeTimerRef.current = setTimeout(() => {
              if (aliveRef.current && !mutedRef.current && phaseRef.current === "speaking") {
                interruptAndListen();
              }
            }, 300);
            return;
          }
          if (phaseRef.current === "listening" && !sileroFlushingRef.current) {
            setErrorMsg(null);
            sileroChunksRef.current = [];
            sileroSpeechStartRef.current = performance.now();
            hearingSpeechRef.current = true;
            setHearingSpeech(true);
          }
        },
        onVADMisfire: () => {
          if (bargeTimerRef.current) {
            clearTimeout(bargeTimerRef.current);
            bargeTimerRef.current = null;
          }
          if (aliveRef.current) {
            sileroChunksRef.current = [];
            sileroSpeechStartRef.current = 0;
            hearingSpeechRef.current = false;
            setHearingSpeech(false);
          }
        },
        onSpeechEnd: (audio: Float32Array) => {
          if (bargeTimerRef.current) {
            clearTimeout(bargeTimerRef.current);
            bargeTimerRef.current = null;
          }
          if (!aliveRef.current || mutedRef.current) return;
          if (phaseRef.current === "thinking" || sileroFlushingRef.current) {
            sileroChunksRef.current = [];
            sileroSpeechStartRef.current = 0;
            hearingSpeechRef.current = false;
            setHearingSpeech(false);
            return;
          }
          if (phaseRef.current === "speaking") {
            if (audio.length < 4800) {
              return;
            }
            cancelInflight();
          }
          if (audio.length < 2800) {
            sileroChunksRef.current = [];
            sileroSpeechStartRef.current = 0;
            hearingSpeechRef.current = false;
            setHearingSpeech(false);
            return;
          }
          sileroChunksRef.current = [];
          sileroSpeechStartRef.current = 0;
          hearingSpeechRef.current = false;
          setHearingSpeech(false);
          const wavBlob = encodePcm16Wav(audio, 16000);
          setLastClipSec(Math.round((audio.length / 16000) * 10) / 10);
          const seq = turnSeqRef.current;
          void processTurnRef.current(wavBlob, seq, "speech.wav");
        },
      });
      if (!aliveRef.current) {
        void Promise.resolve(myVad.destroy()).catch(() => undefined);
        return;
      }
      vadHandleRef.current = myVad;
      vadModeRef.current = "silero";
      setVadEngine("silero");
      await myVad.start();
      enterListening();
      return;
    } catch (err) {
      console.warn("[voice] Silero VAD unavailable, falling back to browser mic recorder:", err);
      if (!aliveRef.current) return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!aliveRef.current) {
        for (const t of stream.getTracks()) t.stop();
        return;
      }
      streamRef.current = stream;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      if (ctx.state === "suspended") await ctx.resume();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.25;
      source.connect(analyser);
      micAnalyserRef.current = analyser;
      micBufRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      vadModeRef.current = "rms";
      setVadEngine("rms");
      enterListening();
      startRmsFallbackLoop();
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setErrorMsg("Microphone permission blocked. Allow mic access in your browser.");
      } else if (name === "NotFoundError") {
        setErrorMsg("No microphone detected. Connect one and tap Retry.");
      } else {
        setErrorMsg("Could not open your microphone. Close other apps using it and retry.");
      }
      setPhaseSync("error");
    }
  }, [cancelInflight, cleanup, enterListening, flushSileroBuffer, interruptAndListen, setPhaseSync, startRmsFallbackLoop]);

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
    if (!open || phase === "connecting" || phase === "error") return;
    const t = setInterval(() => setCallSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [open, phase]);

  const toggleMute = useCallback(() => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    if (next) {
      stopRecorder(false);
      if (vadHandleRef.current) {
        void Promise.resolve(vadHandleRef.current.pause()).catch(() => undefined);
      }
      setHearingSpeech(false);
      if (phaseRef.current === "listening") {
        setPhaseSync("muted");
      }
    } else {
      if (vadHandleRef.current) {
        void Promise.resolve(vadHandleRef.current.start()).catch(() => undefined);
      }
      if (phaseRef.current === "muted" || phaseRef.current === "listening") {
        enterListening();
      }
    }
  }, [enterListening, setPhaseSync, stopRecorder]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "m" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== "INPUT" && tag !== "TEXTAREA") {
          e.preventDefault();
          toggleMute();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, toggleMute]);

  const handleOrbClick = () => {
    unlockVoiceAudio();
    if (phase === "error") {
      void startSession();
      return;
    }
    if (phase === "speaking") {
      interruptAndListen();
      return;
    }
    if (phase === "listening" && hearingSpeech) {
      if (vadModeRef.current === "rms" && hasSpokenRef.current) {
        hasSpokenRef.current = false;
        setHearingSpeech(false);
        stopRecorder(true);
      } else if (vadModeRef.current === "silero") {
        flushSileroBuffer();
      }
      return;
    }
    if (phase === "muted") {
      toggleMute();
    }
  };

  useEffect(() => {
    if (!open || !rootRef.current) return;
    const el = rootRef.current;
    const update = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setBoxSize({ w: Math.round(r.width), h: Math.round(r.height) });
      }
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open]);

  if (!open) return null;

  const isTiny = boxSize.h < 170 || boxSize.w < 235;
  const isNarrow = boxSize.w < 260;
  const isLarge = boxSize.h >= 320 && boxSize.w >= 360;
  const orbOuterPx = Math.max(
    44,
    Math.min(160, Math.floor(Math.min(boxSize.w - 40, boxSize.h - (isTiny ? 78 : isLarge ? 168 : 128))))
  );
  const orbInnerPx = Math.max(36, orbOuterPx - (isTiny ? 8 : 14));
  const iconPx = Math.max(14, Math.min(30, Math.round(orbInnerPx * 0.3)));

  const orbScale =
    phase === "speaking"
      ? 1.07
      : phase === "listening"
        ? 1 + Math.min(0.18, level * 0.24)
        : 1;

  const orbBg =
    phase === "error"
      ? "bg-[var(--danger)]"
      : phase === "muted"
        ? "bg-[var(--border-strong)]"
        : phase === "speaking"
          ? "bg-[var(--accent)]"
          : phase === "thinking"
            ? "bg-[var(--surface-subtle)] border-2 border-[var(--accent)]"
            : "bg-[var(--accent)]";

  const statusText =
    phase === "connecting"
      ? "Opening microphone…"
      : phase === "listening"
        ? hearingSpeech
          ? "Hearing you…"
          : micActive
            ? "Mic active · Listening"
            : "Listening · Speak now"
        : phase === "thinking"
          ? activeToolLabel
            ? activeToolLabel
            : thinkStep === "transcribing"
              ? lastClipSec
                ? `Transcribing ${lastClipSec}s…`
                : "Transcribing…"
              : thinkStep === "voicing"
                ? "Codi is replying…"
                : "Thinking…"
          : phase === "speaking"
            ? "Codi is speaking"
            : phase === "muted"
              ? "Muted"
              : "Paused";

  const captionSource =
    phase === "speaking" || (phase === "thinking" && aiCaption)
      ? aiCaption
      : phase === "listening" && userCaption
        ? userCaption
        : aiCaption || userCaption;
  const cleanCaption = captionSource ? toSpeakableText(captionSource) : "";

  return (
    <div
      ref={rootRef}
      role="status"
      aria-live="polite"
      className="flex h-full min-h-0 flex-col bg-[var(--surface)]"
    >
      <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] px-2.5 py-1 text-[10px]">
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              phase === "error"
                ? "bg-[var(--danger)]"
                : phase === "muted"
                  ? "bg-[var(--text-soft)]"
                  : phase === "listening" && hearingSpeech
                    ? "animate-pulse bg-[var(--success)]"
                    : "bg-[var(--accent)]"
            }`}
          />
          <span className="truncate font-medium text-[var(--text)]">
            {isTiny ? statusText : `${statusText} · ${problemLabel}`}
          </span>
          {!isNarrow && (
            <span className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[9px] uppercase text-[var(--text-muted)]">
              {vadEngine === "silero" ? "Silero" : "Auto"}
            </span>
          )}
          {!isNarrow && (
            <span className="font-mono text-[9px] text-[var(--text-soft)]">
              {Math.max(1, currentCode.split(/\r?\n/).length)}L
            </span>
          )}
        </div>
        <span className="shrink-0 pl-1.5 font-mono tabular-nums text-[var(--text-muted)]">
          {formatCallDuration(callSeconds)}
        </span>
      </div>

      {liveReview && !isTiny && (
        <div
          title={liveReview.detail}
          className={`flex shrink-0 items-center gap-1.5 border-b border-[var(--border)] px-2.5 py-1 text-[10px] ${
            liveReview.status === "bug"
              ? "bg-[var(--danger-soft)] text-[var(--danger)]"
              : liveReview.status === "edge_case"
                ? "bg-[var(--warn-soft)] text-[var(--warn)]"
                : liveReview.status === "ok"
                  ? "bg-[var(--success-soft)] text-[var(--success)]"
                  : "bg-[var(--accent-soft)] text-[var(--accent)]"
          }`}
        >
          <span className="font-mono font-semibold uppercase">
            {liveReview.lineHint ? `${liveReview.lineHint} ·` : "Watch ·"}
          </span>
          <span className="truncate font-medium">{liveReview.headline}</span>
        </div>
      )}

      <div
        className={`flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto text-center ${
          isTiny ? "gap-1 px-2 py-1" : "gap-2 px-3 py-2"
        }`}
      >
        <button
          type="button"
          onClick={handleOrbClick}
          style={{ width: `${orbOuterPx}px`, height: `${orbOuterPx}px` }}
          aria-label={
            phase === "speaking"
              ? "Interrupt and speak"
              : phase === "error"
                ? "Retry voice session"
                : phase === "muted"
                  ? "Unmute microphone"
                  : "Voice chat orb"
          }
          className="relative flex shrink-0 items-center justify-center rounded-full"
        >
          {(phase === "listening" && hearingSpeech) || phase === "speaking" ? (
            <span
              className="absolute inset-0.5 rounded-full bg-[var(--accent)]/20 transition-transform duration-150"
              style={{ transform: `scale(${orbScale + 0.14})` }}
            />
          ) : null}
          <span
            className={`relative flex items-center justify-center rounded-full shadow-sm transition-transform duration-150 ${orbBg}`}
            style={{
              width: `${orbInnerPx}px`,
              height: `${orbInnerPx}px`,
              transform: `scale(${orbScale})`,
            }}
          >
            {phase === "connecting" && (
              <Loader2
                style={{ width: `${iconPx}px`, height: `${iconPx}px` }}
                className="animate-spin text-[var(--accent-ink)]"
              />
            )}
            {phase === "thinking" && (
              <Loader2
                style={{ width: `${iconPx}px`, height: `${iconPx}px` }}
                className="animate-spin text-[var(--accent)]"
              />
            )}
            {phase === "muted" && (
              <MicOff
                style={{ width: `${iconPx}px`, height: `${iconPx}px` }}
                className="text-[var(--text-muted)]"
              />
            )}
            {phase === "error" && (
              <RotateCcw
                style={{ width: `${iconPx}px`, height: `${iconPx}px` }}
                className="text-white"
              />
            )}
          </span>
        </button>

        {!isTiny && phase !== "connecting" && phase !== "error" && !muted && (
          <div className="flex h-4 shrink-0 items-center gap-1" aria-hidden="true">
            {[0.45, 0.85, 1.0, 0.75, 0.5].map((w, i) => {
              const barHeight = Math.max(
                4,
                Math.round(Math.min(16, (phase === "speaking" ? 0.65 : level) * w * 22))
              );
              return (
                <span
                  key={i}
                  className={`w-1 rounded-full transition-all duration-75 ${
                    hearingSpeech || micActive
                      ? "bg-[var(--success)]"
                      : phase === "speaking"
                        ? "bg-[var(--accent)]"
                        : "bg-[var(--border-strong)]"
                  }`}
                  style={{ height: `${barHeight}px` }}
                />
              );
            })}
          </div>
        )}

        {errorMsg ? (
          <p role="alert" className={`${isTiny ? "text-[10px]" : "text-xs"} max-w-full text-[var(--danger)]`}>
            {errorMsg}
          </p>
        ) : !isTiny && cleanCaption ? (
          <p
            className={`${
              isLarge ? "line-clamp-6 max-w-md text-sm" : "line-clamp-2 max-w-sm text-xs"
            } leading-relaxed text-[var(--text-muted)]`}
          >
            {cleanCaption}
          </p>
        ) : !isTiny ? (
          <p className={`${isLarge ? "text-sm" : "text-xs"} text-[var(--text-muted)]`}>
            {phase === "listening"
              ? "Speak normally — Silero detects pauses & interrupts cleanly."
              : phase === "speaking"
                ? "Speak or tap the orb to interrupt."
                : "Streaming Sarvam-105B + Bulbul v4 Flash."}
          </p>
        ) : null}
      </div>

      <div
        className={`flex shrink-0 items-center justify-center border-t border-[var(--border)] ${
          isTiny ? "gap-1.5 px-2 py-1" : "gap-2 px-3 py-2"
        }`}
      >
        <button
          type="button"
          onClick={toggleMute}
          aria-label={muted ? "Unmute microphone (M)" : "Mute microphone (M)"}
          className={`inline-flex shrink-0 items-center justify-center rounded-full border transition ${
            isTiny ? "h-6 w-6" : "h-8 w-8"
          } ${
            muted
              ? "border-[var(--danger)]/40 bg-[var(--danger-soft)] text-[var(--danger)]"
              : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text)] hover:bg-[var(--accent-soft)]"
          }`}
        >
          {muted ? <MicOff className="h-3 w-3" /> : <Mic className="h-3 w-3" />}
        </button>

        {phase === "listening" && hearingSpeech && (
          <button
            type="button"
            onClick={() => {
              if (vadModeRef.current === "rms") {
                hasSpokenRef.current = false;
                setHearingSpeech(false);
                stopRecorder(true);
              } else {
                flushSileroBuffer();
              }
            }}
            aria-label="Send now"
            className={`ed-btn-accent inline-flex items-center gap-1 rounded-full font-medium ${
              isTiny ? "h-6 px-2 text-[10px]" : "h-8 px-3 text-xs"
            }`}
          >
            <ArrowUp className="h-3 w-3" /> Send
          </button>
        )}

        {phase === "error" && (
          <button
            type="button"
            onClick={() => void startSession()}
            className={`ed-btn-accent inline-flex items-center gap-1 rounded-full font-medium ${
              isTiny ? "h-6 px-2 text-[10px]" : "h-8 px-3 text-xs"
            }`}
          >
            <RotateCcw className="h-3 w-3" /> Retry
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            cleanup();
            onClose();
          }}
          aria-label="End voice chat"
          title="Close voice agent"
          className={`inline-flex items-center gap-1 rounded-full border border-[var(--danger)]/40 bg-[var(--danger-soft)] font-medium text-[var(--danger)] hover:bg-[var(--danger)] hover:text-white ${
            isTiny ? "h-6 px-2 text-[10px]" : "h-8 px-3 text-xs"
          }`}
        >
          <PhoneOff className="h-3 w-3" /> End
        </button>
      </div>
    </div>
  );
}

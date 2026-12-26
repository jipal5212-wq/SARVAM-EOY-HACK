"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { GripHorizontal, Maximize2, Minimize2 } from "lucide-react";

const STORAGE_KEY = "fcp-voice-window-v1";
const MARGIN = 8;
const DEFAULT_W = 320;
const DEFAULT_H = 260;
const MINI_W = 216;
const MINI_H = 148;
const MIN_W = 192;
const MIN_H = 136;

interface WindowRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type ResizeDir = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

interface DragState {
  kind: "move" | "resize";
  dir?: ResizeDir;
  startX: number;
  startY: number;
  origin: WindowRect;
}

function clamp(val: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, val));
}

function clampRect(rect: WindowRect, vw: number, vh: number): WindowRect {
  const maxW = Math.max(MIN_W, vw - MARGIN * 2);
  const maxH = Math.max(MIN_H, vh - MARGIN * 2);
  const w = clamp(rect.w, MIN_W, maxW);
  const h = clamp(rect.h, MIN_H, maxH);
  const x = clamp(rect.x, MARGIN, Math.max(MARGIN, vw - w - MARGIN));
  const y = clamp(rect.y, MARGIN, Math.max(MARGIN, vh - h - MARGIN));
  return { x, y, w, h };
}

function loadInitialRect(): WindowRect {
  const vw = typeof window === "undefined" ? 1280 : window.innerWidth;
  const vh = typeof window === "undefined" ? 720 : window.innerHeight;
  const fallback: WindowRect = {
    x: vw - DEFAULT_W - 16,
    y: vh - DEFAULT_H - 16,
    w: DEFAULT_W,
    h: DEFAULT_H,
  };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return clampRect(fallback, vw, vh);
    const parsed = JSON.parse(raw) as Partial<WindowRect>;
    if (
      typeof parsed.x === "number" &&
      typeof parsed.y === "number" &&
      typeof parsed.w === "number" &&
      typeof parsed.h === "number" &&
      Number.isFinite(parsed.x) &&
      Number.isFinite(parsed.y) &&
      Number.isFinite(parsed.w) &&
      Number.isFinite(parsed.h)
    ) {
      return clampRect(
        { x: parsed.x, y: parsed.y, w: parsed.w, h: parsed.h },
        vw,
        vh
      );
    }
  } catch {
    return clampRect(fallback, vw, vh);
  }
  return clampRect(fallback, vw, vh);
}

function saveRect(rect: WindowRect): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(rect));
  } catch {
    return;
  }
}

interface FloatingVoiceWindowProps {
  children: React.ReactNode;
  title?: string;
}

export function FloatingVoiceWindow({
  children,
  title = "Codi",
}: FloatingVoiceWindowProps) {
  const [rect, setRect] = useState<WindowRect | null>(null);
  const [dragging, setDragging] = useState(false);
  const rectRef = useRef<WindowRect | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const restoreSizeRef = useRef<{ w: number; h: number }>({
    w: DEFAULT_W,
    h: DEFAULT_H,
  });

  useEffect(() => {
    const init = loadInitialRect();
    rectRef.current = init;
    setRect(init);
    if (init.w > MINI_W + 24 || init.h > MINI_H + 24) {
      restoreSizeRef.current = { w: init.w, h: init.h };
    }
    const onResize = () => {
      if (!rectRef.current) return;
      const next = clampRect(rectRef.current, window.innerWidth, window.innerHeight);
      rectRef.current = next;
      setRect(next);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const beginInteraction = useCallback(
    (kind: "move" | "resize", e: React.PointerEvent<HTMLElement>, dir?: ResizeDir) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      if (!rectRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = {
        kind,
        dir,
        startX: e.clientX,
        startY: e.clientY,
        origin: { ...rectRef.current },
      };
      setDragging(true);
    },
    []
  );

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const state = dragRef.current;
    if (!state) return;
    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const { origin } = state;

    if (state.kind === "move") {
      const next = clampRect(
        { x: origin.x + dx, y: origin.y + dy, w: origin.w, h: origin.h },
        vw,
        vh
      );
      rectRef.current = next;
      setRect(next);
      return;
    }

    const dir = state.dir ?? "se";
    let left = origin.x;
    let right = origin.x + origin.w;
    let top = origin.y;
    let bottom = origin.y + origin.h;

    if (dir.includes("e")) {
      right = clamp(origin.x + origin.w + dx, origin.x + MIN_W, vw - MARGIN);
    }
    if (dir.includes("w")) {
      left = clamp(origin.x + dx, MARGIN, origin.x + origin.w - MIN_W);
    }
    if (dir.includes("s")) {
      bottom = clamp(origin.y + origin.h + dy, origin.y + MIN_H, vh - MARGIN);
    }
    if (dir.includes("n")) {
      top = clamp(origin.y + dy, MARGIN, origin.y + origin.h - MIN_H);
    }

    const next = clampRect(
      { x: left, y: top, w: right - left, h: bottom - top },
      vw,
      vh
    );
    rectRef.current = next;
    setRect(next);
  }, []);

  const endInteraction = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (!dragRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragRef.current = null;
    setDragging(false);
    if (rectRef.current) {
      saveRect(rectRef.current);
      if (rectRef.current.w > MINI_W + 24 || rectRef.current.h > MINI_H + 24) {
        restoreSizeRef.current = { w: rectRef.current.w, h: rectRef.current.h };
      }
    }
  }, []);

  const isMini = rect ? rect.w <= MINI_W + 16 && rect.h <= MINI_H + 16 : false;

  const toggleMini = useCallback(() => {
    if (!rectRef.current) return;
    const cur = rectRef.current;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let next: WindowRect;
    if (cur.w <= MINI_W + 16 && cur.h <= MINI_H + 16) {
      const targetW = Math.max(DEFAULT_W, restoreSizeRef.current.w);
      const targetH = Math.max(DEFAULT_H, restoreSizeRef.current.h);
      const rightEdge = cur.x + cur.w;
      const bottomEdge = cur.y + cur.h;
      next = clampRect(
        { x: rightEdge - targetW, y: bottomEdge - targetH, w: targetW, h: targetH },
        vw,
        vh
      );
    } else {
      restoreSizeRef.current = { w: cur.w, h: cur.h };
      const rightEdge = cur.x + cur.w;
      const bottomEdge = cur.y + cur.h;
      next = clampRect(
        { x: rightEdge - MINI_W, y: bottomEdge - MINI_H, w: MINI_W, h: MINI_H },
        vw,
        vh
      );
    }
    rectRef.current = next;
    setRect(next);
    saveRect(next);
  }, []);

  if (!rect) return null;

  const handleBind = (dir: ResizeDir) => ({
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) =>
      beginInteraction("resize", e, dir),
    onPointerMove: handlePointerMove,
    onPointerUp: endInteraction,
    onPointerCancel: endInteraction,
  });

  return (
    <div
      style={{
        left: `${rect.x}px`,
        top: `${rect.y}px`,
        width: `${rect.w}px`,
        height: `${rect.h}px`,
      }}
      className={`fixed z-50 flex flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)] shadow-[0_20px_50px_-18px_rgba(20,18,16,0.42)] ${
        dragging ? "select-none ring-2 ring-[var(--accent)]/40" : ""
      }`}
    >
      <div
        role="presentation"
        onPointerDown={(e) => beginInteraction("move", e)}
        onPointerMove={handlePointerMove}
        onPointerUp={endInteraction}
        onPointerCancel={endInteraction}
        onDoubleClick={toggleMini}
        title="Drag to move · Double-click to shrink or expand"
        className="flex h-6 shrink-0 cursor-grab touch-none select-none items-center justify-between border-b border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 text-[10px] text-[var(--text-muted)] active:cursor-grabbing"
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-[var(--text-soft)]" />
          <span className="truncate font-mono uppercase tracking-wider">{title}</span>
        </div>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            toggleMini();
          }}
          aria-label={isMini ? "Expand voice window" : "Shrink voice window"}
          title={isMini ? "Expand" : "Shrink"}
          className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-[var(--text-muted)] transition hover:bg-[var(--border)] hover:text-[var(--text)]"
        >
          {isMini ? <Maximize2 className="h-2.5 w-2.5" /> : <Minimize2 className="h-2.5 w-2.5" />}
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-hidden">{children}</div>

      <div
        aria-hidden="true"
        {...handleBind("n")}
        className="absolute inset-x-3 top-0 h-1.5 cursor-ns-resize touch-none"
      />
      <div
        aria-hidden="true"
        {...handleBind("s")}
        className="absolute inset-x-3 bottom-0 h-1.5 cursor-ns-resize touch-none"
      />
      <div
        aria-hidden="true"
        {...handleBind("w")}
        className="absolute inset-y-3 left-0 w-1.5 cursor-ew-resize touch-none"
      />
      <div
        aria-hidden="true"
        {...handleBind("e")}
        className="absolute inset-y-3 right-0 w-1.5 cursor-ew-resize touch-none"
      />
      <div
        aria-hidden="true"
        {...handleBind("nw")}
        className="absolute left-0 top-0 h-3.5 w-3.5 cursor-nwse-resize touch-none"
      />
      <div
        aria-hidden="true"
        {...handleBind("ne")}
        className="absolute right-0 top-0 h-3.5 w-3.5 cursor-nesw-resize touch-none"
      />
      <div
        aria-hidden="true"
        {...handleBind("sw")}
        className="absolute bottom-0 left-0 h-3.5 w-3.5 cursor-nesw-resize touch-none"
      />
      <div
        aria-label="Resize voice window"
        title="Drag corner to resize"
        {...handleBind("se")}
        className="absolute bottom-0 right-0 flex h-4 w-4 cursor-nwse-resize touch-none items-end justify-end p-0.5 text-[var(--text-soft)] hover:text-[var(--accent)]"
      >
        <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" fill="none">
          <path d="M9 3L3 9M9 6.5L6.5 9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      </div>
    </div>
  );
}

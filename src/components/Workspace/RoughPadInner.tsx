"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Excalidraw } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import { Check, Loader2, PenTool } from "lucide-react";
import { useTheme } from "@/components/ThemeContext";

interface RoughPadInnerProps {
  questId: string;
  initialScene: Record<string, unknown> | null;
  isLight?: boolean;
}

const DEFAULT_BG_COLORS = new Set([
  "#0b0e14",
  "#191816",
  "#22211e",
  "#faf9f5",
  "#ffffff",
  "#121212",
]);

function normalizeBg(color: unknown, isLight: boolean): string {
  const fallback = isLight ? "#FFFFFF" : "#191816";
  if (typeof color !== "string") return fallback;
  if (DEFAULT_BG_COLORS.has(color.toLowerCase())) return fallback;
  return color;
}

export default function RoughPadInner({
  questId,
  initialScene,
  isLight: isLightProp,
}: RoughPadInnerProps) {
  const themeCtx = useTheme();
  const isLight = isLightProp ?? themeCtx.isLight;
  const excalidrawTheme = isLight ? "light" : "dark";

  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastHashRef = useRef<string>("");
  const apiRef = useRef<{
    getAppState: () => Record<string, unknown>;
    updateScene: (scene: { appState: Record<string, unknown> }) => void;
  } | null>(null);
  const initialIsLightRef = useRef(isLight);

  useEffect(() => {
    const api = apiRef.current;
    if (!api) return;
    const current = api.getAppState();
    api.updateScene({
      appState: {
        theme: excalidrawTheme,
        viewBackgroundColor: normalizeBg(current.viewBackgroundColor, isLight),
      },
    });
  }, [excalidrawTheme, isLight]);

  const safeElements = Array.isArray(initialScene?.elements)
    ? (initialScene.elements as unknown[])
    : [];
  const rawAppState =
    initialScene && typeof initialScene.appState === "object" && initialScene.appState !== null
      ? (initialScene.appState as Record<string, unknown>)
      : {};
  const safeAppState = {
    ...rawAppState,
    theme: initialIsLightRef.current ? ("light" as const) : ("dark" as const),
    viewBackgroundColor: normalizeBg(rawAppState.viewBackgroundColor, initialIsLightRef.current),
    collaborators: undefined,
  };

  const handleChange = useCallback(
    (elements: readonly unknown[], appState: Record<string, unknown>) => {
      const compactElements = elements;
      const hash = `${compactElements.length}:${compactElements
        .map((el) => {
          const item = el as { version?: number; isDeleted?: boolean };
          return `${item.version ?? 0}-${item.isDeleted ? 1 : 0}`;
        })
        .join(",")}`;

      if (!lastHashRef.current) {
        lastHashRef.current = hash;
        return;
      }
      if (hash === lastHashRef.current) return;
      lastHashRef.current = hash;

      setSaveState("saving");
      if (timerRef.current) clearTimeout(timerRef.current);

      const safeState = {
        viewBackgroundColor:
          typeof appState.viewBackgroundColor === "string"
            ? appState.viewBackgroundColor
            : isLight
            ? "#FFFFFF"
            : "#191816",
        gridSize: typeof appState.gridSize === "number" ? appState.gridSize : null,
      };

      timerRef.current = setTimeout(async () => {
        try {
          const res = await fetch(`/api/quest/${questId}/sketch`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              data: {
                elements: compactElements,
                appState: safeState,
              },
            }),
          });
          if (!res.ok) throw new Error("Sketch save failed");
          setSaveState("saved");
        } catch {
          setSaveState("error");
        }
      }, 900);
    },
    [questId, isLight]
  );

  return (
    <div className="ed-card flex h-full min-h-[480px] flex-col overflow-hidden rounded-2xl">
      <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2">
        <div className="flex items-center gap-2 text-xs font-medium text-[var(--text)]">
          <PenTool className="h-3.5 w-3.5 text-[var(--accent)]" />
          Rough Pad
          <span className="hidden rounded-md border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)] sm:inline">
            Mouse / Touch / Pen
          </span>
        </div>
        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--text-muted)]">
          {saveState === "saving" && (
            <>
              <Loader2 className="h-3 w-3 animate-spin text-[var(--accent)]" />
              Saving
            </>
          )}
          {saveState === "saved" && (
            <>
              <Check className="h-3 w-3 text-[var(--success)]" />
              Saved
            </>
          )}
          {saveState === "error" && <span className="text-[var(--danger)]">Save failed</span>}
        </span>
      </div>

      <div className="relative h-[520px] w-full flex-1 bg-[var(--surface)]">
        <Excalidraw
          theme={excalidrawTheme}
          excalidrawAPI={(api) => {
            apiRef.current = api as unknown as {
              getAppState: () => Record<string, unknown>;
              updateScene: (scene: { appState: Record<string, unknown> }) => void;
            };
          }}
          initialData={{
            elements: safeElements as never,
            appState: safeAppState as never,
          }}
          onChange={(elements, appState) =>
            handleChange(elements as readonly unknown[], appState as unknown as Record<string, unknown>)
          }
          UIOptions={{
            canvasActions: {
              loadScene: false,
              saveToActiveFile: false,
              export: { saveFileToDisk: true },
              toggleTheme: false,
            },
          }}
        />
      </div>
    </div>
  );
}

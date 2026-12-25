"use client";

import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";

const RoughPadInner = dynamic(() => import("./RoughPadInner"), {
  ssr: false,
  loading: () => (
    <div className="ed-card flex h-[520px] flex-col items-center justify-center gap-2 rounded-2xl text-xs text-[var(--text-muted)]">
      <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)]" />
      Loading canvas...
    </div>
  ),
});

interface RoughPadProps {
  questId: string;
  initialScene: Record<string, unknown> | null;
  isLight?: boolean;
}

export default function RoughPad({ questId, initialScene, isLight }: RoughPadProps) {
  return <RoughPadInner questId={questId} initialScene={initialScene} isLight={isLight} />;
}

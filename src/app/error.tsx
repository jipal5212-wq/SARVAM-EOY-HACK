"use client";

import Link from "next/link";

export default function AppError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-6 text-[var(--text)]">
      <div className="ed-card max-w-md rounded-2xl p-8 text-center">
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--danger)]">
          Something broke
        </p>
        <h1 className="mt-2 font-serif text-3xl font-medium tracking-tight">
          Couldn&apos;t load this screen
        </h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          Your browser session is still intact. Try again or head back home.
        </p>
        <div className="mt-6 flex items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={reset}
            className="ed-btn-accent rounded-xl px-4 py-2.5 text-sm font-medium"
          >
            Try again
          </button>
          <Link
            href="/"
            className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2.5 text-sm font-medium text-[var(--text)]"
          >
            Home
          </Link>
        </div>
      </div>
    </div>
  );
}

import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-6 text-[var(--text)]">
      <div className="ed-card max-w-md rounded-2xl p-8 text-center">
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--text-muted)]">
          404
        </p>
        <h1 className="mt-2 font-serif text-3xl font-medium tracking-tight">
          Page not found
        </h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          This link may have expired or the space has already been closed.
        </p>
        <div className="mt-6 flex items-center justify-center gap-2.5">
          <Link
            href="/"
            className="ed-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-medium"
          >
            <ArrowLeft className="h-4 w-4" />
            Home
          </Link>
          <Link
            href="/solo"
            className="ed-btn-accent rounded-xl px-4 py-2.5 text-sm font-medium"
          >
            Open Solo
          </Link>
        </div>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import type { UserRecord } from "@/lib/types";
import { Nav } from "@/components/Nav";

interface VerifyProblem {
  contestId: number;
  index: string;
  name: string;
  rating?: number;
  url?: string;
}

interface StartVerifyResponse {
  handle: string;
  rating: number;
  problem: VerifyProblem;
  expiresAt: string;
  error?: string;
}

export default function OnboardingPage() {
  const router = useRouter();
  const [user, setUser] = useState<UserRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [handleInput, setHandleInput] = useState("");
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [starting, setStarting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [verifyHandle, setVerifyHandle] = useState<string>("");
  const [verifyRating, setVerifyRating] = useState<number>(0);
  const [problem, setProblem] = useState<VerifyProblem | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(Date.now());

  useEffect(() => {
    let active = true;
    const loadUser = async () => {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        if (!res.ok) {
          router.replace("/");
          return;
        }
        const data = (await res.json()) as { user: UserRecord | null };
        if (!active) return;
        if (!data.user) {
          router.replace("/");
          return;
        }
        if (data.user.cf_verified) {
          router.replace("/dashboard");
          return;
        }
        setUser(data.user);
        if (data.user.cf_handle) {
          setHandleInput(data.user.cf_handle);
        }
        if (
          data.user.verify_contest_id &&
          data.user.verify_index &&
          data.user.verify_expires_at &&
          new Date(data.user.verify_expires_at).getTime() > Date.now()
        ) {
          setVerifyHandle(data.user.cf_handle || "");
          setVerifyRating(data.user.cf_rating || 0);
          setProblem({
            contestId: data.user.verify_contest_id,
            index: data.user.verify_index,
            name:
              data.user.verify_problem_name ||
              `Problem ${data.user.verify_contest_id}${data.user.verify_index}`,
            url: `https://codeforces.com/problemset/problem/${data.user.verify_contest_id}/${data.user.verify_index}`,
          });
          setExpiresAt(data.user.verify_expires_at);
          setStep(2);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    loadUser();
    return () => {
      active = false;
    };
  }, [router]);

  useEffect(() => {
    if (step !== 2 || !expiresAt) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [step, expiresAt]);

  const secondsLeft = useMemo(() => {
    if (!expiresAt) return 0;
    return Math.max(0, Math.floor((new Date(expiresAt).getTime() - nowMs) / 1000));
  }, [expiresAt, nowMs]);

  const formattedCountdown = useMemo(() => {
    const mins = Math.floor(secondsLeft / 60);
    const secs = secondsLeft % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }, [secondsLeft]);

  const handleStartVerify = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMessage(null);
    const clean = handleInput.trim();
    if (!clean) {
      setError("Enter your Codeforces handle.");
      return;
    }
    setStarting(true);
    try {
      const res = await fetch("/api/cf/start-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ handle: clean }),
      });
      const data = (await res.json()) as StartVerifyResponse;
      if (!res.ok || !data.problem) {
        setError(data.error || "Could not find that Codeforces handle.");
        return;
      }
      setVerifyHandle(data.handle);
      setVerifyRating(data.rating);
      setProblem({
        ...data.problem,
        url:
          data.problem.url ||
          `https://codeforces.com/problemset/problem/${data.problem.contestId}/${data.problem.index}`,
      });
      setExpiresAt(data.expiresAt);
      setNowMs(Date.now());
      setStep(2);
    } catch {
      setError("Network error contacting Codeforces verification service.");
    } finally {
      setStarting(false);
    }
  };

  const handleCheckVerify = async () => {
    setError(null);
    setStatusMessage(null);
    setChecking(true);
    try {
      const res = await fetch("/api/cf/check-verify", { method: "POST" });
      const data = (await res.json()) as {
        verified?: boolean;
        message?: string;
        user?: UserRecord;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || data.message || "Verification check failed.");
        return;
      }
      if (data.verified) {
        setStep(3);
        if (data.user) setUser(data.user);
        setStatusMessage(data.message || "Handle verified. Redirecting to dashboard...");
        setTimeout(() => {
          router.replace("/dashboard");
        }, 1200);
      } else {
        setStatusMessage(
          data.message ||
            "No compile error detected yet. Submit a compile error on Codeforces and try again in a few seconds."
        );
      }
    } catch {
      setError("Could not reach verification endpoint.");
    } finally {
      setChecking(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)]">
        <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)]" />
      </div>
    );
  }

  const problemUrl =
    problem?.url ||
    (problem
      ? `https://codeforces.com/problemset/problem/${problem.contestId}/${problem.index}`
      : "#");

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <Nav user={user} onUserUpdate={setUser} />
      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
        <div className="mb-8">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--accent-soft)] px-3 py-1 font-mono text-xs font-medium text-[var(--accent)]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Codeforces verification
          </span>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[var(--text)] sm:text-4xl">
            Link your Codeforces handle
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
            No passwords required. Confirm ownership with one compile error submission through the
            public Codeforces API.
          </p>
        </div>

        <div className="mb-6 grid grid-cols-3 gap-2">
          {[
            { num: 1, label: "Enter handle" },
            { num: 2, label: "Submit CE" },
            { num: 3, label: "Verified" },
          ].map((item) => {
            const active = step === item.num;
            const done = step > item.num;
            return (
              <div
                key={item.num}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 font-mono text-xs transition ${
                  done
                    ? "bg-[var(--success-soft)] text-[var(--success)]"
                    : active
                    ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "ed-card text-[var(--text-soft)]"
                }`}
                style={
                  done
                    ? { borderColor: "var(--success)" }
                    : active
                    ? { borderColor: "var(--accent)" }
                    : undefined
                }
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-current text-[10px] font-semibold">
                  {done ? "✓" : item.num}
                </span>
                <span className="truncate">{item.label}</span>
              </div>
            );
          })}
        </div>

        {error && (
          <div
            className="mb-5 flex items-start gap-2.5 rounded-xl border bg-[var(--danger-soft)] p-4 text-sm text-[var(--danger)]"
            style={{ borderColor: "var(--danger)" }}
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {statusMessage && step !== 3 && (
          <div
            className="mb-5 rounded-xl border bg-[var(--warn-soft)] p-4 text-sm text-[var(--warn)]"
            style={{ borderColor: "var(--warn)" }}
          >
            {statusMessage}
          </div>
        )}

        {step === 1 && (
          <form onSubmit={handleStartVerify} className="ed-card rounded-2xl p-6 sm:p-7">
            <label
              htmlFor="cf-handle"
              className="mb-2 block font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]"
            >
              Codeforces handle
            </label>
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                id="cf-handle"
                type="text"
                required
                value={handleInput}
                onChange={(e) => setHandleInput(e.target.value)}
                placeholder="e.g. tourist or your_handle"
                className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-4 py-3 font-mono text-sm text-[var(--text)] placeholder:text-[var(--text-soft)] outline-none transition focus:border-[var(--accent)]"
              />
              <button
                type="submit"
                disabled={starting}
                className="ed-btn-accent inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-medium transition disabled:opacity-60"
              >
                {starting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Terminal className="h-4 w-4" />
                )}
                <span>Start verification</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-xs text-[var(--text-muted)]">
              We fetch your current rating so daily quests sit around{" "}
              <span className="font-mono text-[var(--text)]">rating + 200</span> (unrated accounts
              start at <span className="font-mono text-[var(--text)]">800</span>).
            </p>
          </form>
        )}

        {step === 2 && problem && (
          <div className="ed-card space-y-5 rounded-2xl p-6 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-mono text-xs text-[var(--text-muted)]">Verifying handle</p>
                <div className="mt-0.5 flex items-center gap-2">
                  <span className="font-mono text-lg font-semibold text-[var(--text)]">
                    {verifyHandle}
                  </span>
                  <span className="ed-subtle rounded-md px-2 py-0.5 font-mono text-xs font-medium text-[var(--text-muted)]">
                    {verifyRating > 0 ? `Rating ${verifyRating}` : "Unrated"}
                  </span>
                </div>
              </div>
              <div
                className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 font-mono text-sm font-semibold ${
                  secondsLeft === 0
                    ? "bg-[var(--danger-soft)] text-[var(--danger)]"
                    : secondsLeft < 60
                    ? "bg-[var(--warn-soft)] text-[var(--warn)]"
                    : "bg-[var(--success-soft)] text-[var(--success)]"
                }`}
                style={{
                  borderColor:
                    secondsLeft === 0
                      ? "var(--danger)"
                      : secondsLeft < 60
                      ? "var(--warn)"
                      : "var(--success)",
                }}
              >
                <Clock className="h-4 w-4" />
                <span>{secondsLeft === 0 ? "EXPIRED" : formattedCountdown}</span>
              </div>
            </div>

            <div className="ed-subtle rounded-xl p-4 sm:p-5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="font-mono text-xs uppercase tracking-wider text-[var(--accent)]">
                  Assigned problem
                </span>
                <span className="font-mono text-xs text-[var(--text-muted)]">
                  {problem.contestId}
                  {problem.index}
                  {problem.rating ? ` · ${problem.rating}` : ""}
                </span>
              </div>
              <h2 className="text-lg font-semibold text-[var(--text)]">{problem.name}</h2>
              <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-muted)]">
                Submit a compile error (for example, any invalid line) to this problem on Codeforces
                within 5 minutes, then click Verify.
              </p>
              <a
                href={problemUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ed-card mt-4 inline-flex items-center gap-2 rounded-lg px-4 py-2 font-mono text-xs font-medium text-[var(--accent)] transition hover:border-[var(--border-strong)]"
              >
                <span>Open on Codeforces</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={handleCheckVerify}
                disabled={checking || secondsLeft === 0}
                className="ed-btn-primary flex flex-1 items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-medium transition disabled:opacity-60"
              >
                {checking ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                <span>Verify ownership</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setStep(1);
                  setError(null);
                  setStatusMessage(null);
                }}
                className="ed-subtle inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 font-mono text-xs font-medium text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text)]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{secondsLeft === 0 ? "Try again" : "Change handle"}</span>
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="ed-card rounded-2xl p-8 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--success-soft)] text-[var(--success)]">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h2 className="text-2xl font-semibold text-[var(--text)]">Handle verified</h2>
            <p className="mt-2 text-sm text-[var(--text-muted)]">
              {statusMessage || "Taking you to your dashboard..."}
            </p>
          </div>
        )}
      </main>
    </div>
  );
}

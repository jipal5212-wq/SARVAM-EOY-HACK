"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  ExternalLink,
  Flag,
  Loader2,
  Lock,
  MessageSquare,
  Send,
} from "lucide-react";
import type { MessageRecord, UserRecord } from "@/lib/types";
import { Nav } from "@/components/Nav";

export default function DiscussRoomPage() {
  const params = useParams<{ contestId: string; index: string }>();
  const router = useRouter();
  const contestId = params?.contestId ?? "";
  const problemIndex = params?.index ?? "";
  const problemKey = `${contestId}${String(problemIndex).toUpperCase()}`;

  const [user, setUser] = useState<UserRecord | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [content, setContent] = useState("");
  const [sending, setSending] = useState(false);
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState("Spoiler or spam");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadRoom = useCallback(async () => {
    if (!contestId || !problemIndex) return;
    try {
      const [meRes, roomRes] = await Promise.all([
        fetch("/api/auth/me", { cache: "no-store" }),
        fetch(`/api/discuss/${encodeURIComponent(contestId)}/${encodeURIComponent(problemIndex)}`, {
          cache: "no-store",
        }),
      ]);
      if (meRes.status === 401 || roomRes.status === 401) {
        router.replace("/");
        return;
      }
      const meData = (await meRes.json()) as { user: UserRecord | null };
      if (!meData.user) {
        router.replace("/");
        return;
      }
      setUser(meData.user);

      if (roomRes.status === 403) {
        setUnlocked(false);
        return;
      }
      if (!roomRes.ok) {
        const payload = (await roomRes.json().catch(() => ({}))) as { error?: string };
        setError(payload.error || "Could not load discussion room.");
        return;
      }
      const roomData = (await roomRes.json()) as {
        unlocked?: boolean;
        messages?: MessageRecord[];
      };
      setUnlocked(Boolean(roomData.unlocked ?? true));
      setMessages(roomData.messages ?? []);
    } catch {
      setError("Network error loading discussion room.");
    } finally {
      setLoading(false);
    }
  }, [contestId, problemIndex, router]);

  useEffect(() => {
    loadRoom();
  }, [loadRoom]);

  const handlePost = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = content.trim();
    if (!trimmed) return;
    setError(null);
    setNotice(null);
    setSending(true);
    try {
      const res = await fetch(
        `/api/discuss/${encodeURIComponent(contestId)}/${encodeURIComponent(problemIndex)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: trimmed }),
        }
      );
      const data = (await res.json()) as { message?: MessageRecord; error?: string };
      if (!res.ok || !data.message) {
        setError(data.error || "Failed to post message.");
        return;
      }
      setMessages((prev) => [...prev, data.message as MessageRecord]);
      setContent("");
    } catch {
      setError("Network error posting message.");
    } finally {
      setSending(false);
    }
  };

  const handleReportMessage = async (messageId: string) => {
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/messages/${encodeURIComponent(messageId)}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reportReason.trim() || "Inappropriate content" }),
      });
      if (!res.ok) {
        const payload = (await res.json().catch(() => ({}))) as { error?: string };
        setError(payload.error || "Could not report message.");
        return;
      }
      setReportingId(null);
      setNotice("Message reported. Thanks for helping keep the room useful.");
    } catch {
      setError("Network error reporting message.");
    }
  };

  const handleBlockUser = async (targetUserId: string, handleLabel: string) => {
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(targetUserId)}/block`, {
        method: "POST",
      });
      if (!res.ok) {
        const payload = (await res.json().catch(() => ({}))) as { error?: string };
        setError(payload.error || "Could not block user.");
        return;
      }
      setMessages((prev) => prev.filter((msg) => msg.user_id !== targetUserId));
      setNotice(`Blocked @${handleLabel}. Their messages are hidden.`);
    } catch {
      setError("Network error blocking user.");
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)]">
        <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)]" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <Nav user={user} onUserUpdate={setUser} />
      <main className="mx-auto max-w-4xl space-y-5 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard"
              aria-label="Back to dashboard"
              className="ed-card inline-flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text)]"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-mono text-xl font-semibold text-[var(--text)] sm:text-2xl">
                  Problem {problemKey}
                </h1>
                <span className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[10px] font-medium uppercase text-[var(--accent)]">
                  Discuss
                </span>
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                Share approaches, complexity notes, and edge cases.
              </p>
            </div>
          </div>

          <a
            href={`https://codeforces.com/problemset/problem/${contestId}/${String(problemIndex).toUpperCase()}`}
            target="_blank"
            rel="noopener noreferrer"
            className="ed-card inline-flex items-center gap-1.5 rounded-lg px-3 py-2 font-mono text-xs text-[var(--text)] transition hover:border-[var(--border-strong)] hover:text-[var(--accent)]"
          >
            <span>Open on Codeforces</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        {error && (
          <div
            className="rounded-xl border bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
            style={{ borderColor: "var(--danger)" }}
          >
            {error}
          </div>
        )}
        {notice && (
          <div
            className="flex items-center gap-2 rounded-xl border bg-[var(--success-soft)] px-4 py-3 text-sm text-[var(--success)]"
            style={{ borderColor: "var(--success)" }}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {!unlocked ? (
          <div className="ed-card rounded-2xl p-10 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--warn-soft)] text-[var(--warn)]">
              <Lock className="h-7 w-7" />
            </div>
            <h2 className="text-xl font-semibold text-[var(--text)]">Discussion locked</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-[var(--text-muted)]">
              Solve or end{" "}
              <span className="font-mono text-[var(--accent)]">{problemKey}</span> in your quest
              workspace first to keep discussions spoiler-free.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                href="/quest"
                className="ed-btn-accent rounded-xl px-5 py-2.5 text-sm font-medium transition"
              >
                Go to quest
              </Link>
              <Link
                href="/dashboard"
                className="ed-subtle rounded-xl px-5 py-2.5 text-sm font-medium text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text)]"
              >
                Back to dashboard
              </Link>
            </div>
          </div>
        ) : (
          <div className="ed-card flex flex-col overflow-hidden rounded-2xl">
            <div className="max-h-[58vh] min-h-[300px] space-y-3 overflow-y-auto p-5">
              {messages.length === 0 ? (
                <div className="flex h-56 flex-col items-center justify-center text-center">
                  <MessageSquare className="mb-2 h-8 w-8 text-[var(--text-soft)]" />
                  <p className="font-mono text-sm text-[var(--text)]">No notes yet</p>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    Share your intuition, time complexity, or the edge case that caught you.
                  </p>
                </div>
              ) : (
                messages.map((msg) => {
                  const isMine = msg.user_id === user?.id;
                  const authorLabel = msg.author_handle || "coder";
                  return (
                    <div
                      key={msg.id}
                      className={`rounded-xl border p-4 ${
                        isMine
                          ? "border-[var(--border-strong)] bg-[var(--accent-soft)]"
                          : "border-[var(--border)] bg-[var(--surface-subtle)]"
                      }`}
                    >
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-mono text-xs font-semibold ${
                              isMine ? "text-[var(--accent)]" : "text-[var(--text)]"
                            }`}
                          >
                            @{authorLabel}
                          </span>
                          {isMine && (
                            <span className="ed-card rounded px-1.5 py-0.5 font-mono text-[10px] text-[var(--accent)]">
                              you
                            </span>
                          )}
                          <span className="font-mono text-[10px] text-[var(--text-soft)]">
                            {new Date(msg.created_at).toLocaleString()}
                          </span>
                        </div>

                        {!isMine && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setReportingId((prev) => (prev === msg.id ? null : msg.id))
                              }
                              className="ed-card inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[10px] text-[var(--text-muted)] transition hover:text-[var(--warn)]"
                            >
                              <Flag className="h-2.5 w-2.5" />
                              <span>Report</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleBlockUser(msg.user_id, authorLabel)}
                              className="ed-card inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[10px] text-[var(--text-muted)] transition hover:text-[var(--danger)]"
                            >
                              <Ban className="h-2.5 w-2.5" />
                              <span>Block</span>
                            </button>
                          </div>
                        )}
                      </div>

                      <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--text)]">
                        {msg.content}
                      </p>

                      {reportingId === msg.id && (
                        <div className="ed-card mt-3 flex flex-col gap-2 rounded-lg p-3 sm:flex-row">
                          <input
                            type="text"
                            value={reportReason}
                            onChange={(e) => setReportReason(e.target.value)}
                            placeholder="Reason for report"
                            className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs text-[var(--text)] outline-none focus:border-[var(--accent)]"
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => handleReportMessage(msg.id)}
                              className="ed-btn-primary rounded-lg px-3 py-1.5 font-mono text-xs font-medium"
                            >
                              Submit
                            </button>
                            <button
                              type="button"
                              onClick={() => setReportingId(null)}
                              className="ed-subtle rounded-lg px-3 py-1.5 font-mono text-xs text-[var(--text-muted)]"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <form
              onSubmit={handlePost}
              className="flex gap-2.5 border-t border-[var(--border)] bg-[var(--surface-subtle)] p-4"
            >
              <input
                type="text"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Write your approach, complexity, or edge case note..."
                className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-soft)] outline-none transition focus:border-[var(--accent)]"
              />
              <button
                type="submit"
                disabled={sending || !content.trim()}
                className="ed-btn-accent inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-medium transition disabled:opacity-50"
              >
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                <span>Post</span>
              </button>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}

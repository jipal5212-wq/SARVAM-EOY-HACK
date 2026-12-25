"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  Ban,
  CheckCircle2,
  Flame,
  Loader2,
  MoreVertical,
  Trash2,
  Trophy,
  UserPlus,
  Users,
} from "lucide-react";
import type { FriendshipRecord, LeaderboardEntry, UserRecord } from "@/lib/types";
import { Nav } from "@/components/Nav";

export default function FriendsPage() {
  const router = useRouter();
  const [user, setUser] = useState<UserRecord | null>(null);
  const [friends, setFriends] = useState<FriendshipRecord[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [handleInput, setHandleInput] = useState("");
  const [adding, setAdding] = useState(false);
  const [removingHandle, setRemovingHandle] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadAll = async () => {
      try {
        const [meRes, friendsRes] = await Promise.all([
          fetch("/api/auth/me", { cache: "no-store" }),
          fetch("/api/friends", { cache: "no-store" }),
        ]);
        if (meRes.status === 401 || friendsRes.status === 401) {
          router.replace("/");
          return;
        }
        const meData = (await meRes.json()) as { user: UserRecord | null };
        if (!active) return;
        if (!meData.user) {
          router.replace("/");
          return;
        }
        setUser(meData.user);
        if (friendsRes.ok) {
          const data = (await friendsRes.json()) as {
            friends?: FriendshipRecord[];
            leaderboard?: LeaderboardEntry[];
          };
          setFriends(data.friends ?? []);
          setLeaderboard(data.leaderboard ?? []);
        }
      } catch {
        if (active) setError("Could not load friends leaderboard.");
      } finally {
        if (active) setLoading(false);
      }
    };
    loadAll();
    return () => {
      active = false;
    };
  }, [router]);

  const handleAddFriend = async (e: FormEvent) => {
    e.preventDefault();
    const clean = handleInput.trim();
    if (!clean) return;
    setError(null);
    setNotice(null);
    setAdding(true);
    try {
      const res = await fetch("/api/friends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ handle: clean }),
      });
      const data = (await res.json()) as {
        friend?: FriendshipRecord;
        friends?: FriendshipRecord[];
        leaderboard?: LeaderboardEntry[];
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Could not add friend.");
        return;
      }
      setFriends(data.friends ?? []);
      setLeaderboard(data.leaderboard ?? []);
      setHandleInput("");
      setNotice(`Added @${data.friend?.friend_handle ?? clean} to your friends list.`);
    } catch {
      setError("Network error while adding friend.");
    } finally {
      setAdding(false);
    }
  };

  const handleRemoveFriend = async (handle: string) => {
    setError(null);
    setNotice(null);
    setRemovingHandle(handle);
    setOpenMenuId(null);
    try {
      const res = await fetch(`/api/friends/${encodeURIComponent(handle)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const payload = (await res.json().catch(() => ({}))) as { error?: string };
        setError(payload.error || "Could not remove friend.");
        return;
      }
      const refresh = await fetch("/api/friends", { cache: "no-store" });
      if (refresh.ok) {
        const data = (await refresh.json()) as {
          friends?: FriendshipRecord[];
          leaderboard?: LeaderboardEntry[];
        };
        setFriends(data.friends ?? []);
        setLeaderboard(data.leaderboard ?? []);
      }
      setNotice(`Removed @${handle}.`);
    } catch {
      setError("Network error removing friend.");
    } finally {
      setRemovingHandle(null);
    }
  };

  const handleBlockFriend = async (friend: FriendshipRecord) => {
    if (!friend.friend_user_id) {
      setNotice("This handle is tracked externally via Codeforces and is not an F*cp account.");
      setOpenMenuId(null);
      return;
    }
    setError(null);
    setNotice(null);
    setOpenMenuId(null);
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(friend.friend_user_id)}/block`, {
        method: "POST",
      });
      if (!res.ok) {
        const payload = (await res.json().catch(() => ({}))) as { error?: string };
        setError(payload.error || "Could not block user.");
        return;
      }
      await handleRemoveFriend(friend.friend_handle);
      setNotice(`Blocked @${friend.friend_handle}. Their messages will stay hidden.`);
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
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <div>
          <span className="ed-subtle inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-xs font-medium text-[var(--text-muted)]">
            <Users className="h-3.5 w-3.5" />
            Friends
          </span>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[var(--text)]">
            Friends and streaks
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Add friends by Codeforces handle to compare daily streaks and solved quests.
          </p>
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

        <form
          onSubmit={handleAddFriend}
          className="ed-card flex flex-col gap-3 rounded-2xl p-5 sm:flex-row"
        >
          <input
            type="text"
            value={handleInput}
            onChange={(e) => setHandleInput(e.target.value)}
            placeholder="Enter friend's Codeforces handle..."
            className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-4 py-2.5 font-mono text-sm text-[var(--text)] placeholder:text-[var(--text-soft)] outline-none transition focus:border-[var(--accent)]"
          />
          <button
            type="submit"
            disabled={adding}
            className="ed-btn-accent inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium transition disabled:opacity-60"
          >
            {adding ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <UserPlus className="h-4 w-4" />
            )}
            <span>Add friend</span>
          </button>
        </form>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="ed-card overflow-hidden rounded-2xl lg:col-span-7">
            <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
              <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--text)]">
                <Trophy className="h-4 w-4 text-[var(--accent)]" />
                Leaderboard
              </h2>
              <span className="font-mono text-xs text-[var(--text-muted)]">
                Ranked by streak and solved
              </span>
            </div>

            {leaderboard.length === 0 ? (
              <div className="px-5 py-12 text-center font-mono text-sm text-[var(--text-muted)]">
                Add a friend above to start comparing streaks.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[460px] text-left text-sm">
                  <thead className="border-b border-[var(--border)] bg-[var(--surface-subtle)] font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                    <tr>
                      <th className="px-5 py-3">Rank</th>
                      <th className="px-4 py-3">Handle</th>
                      <th className="px-4 py-3">Rating</th>
                      <th className="px-4 py-3">Streak</th>
                      <th className="px-5 py-3 text-right">Solved</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {leaderboard.map((entry) => {
                      const rankClass =
                        entry.rank === 1
                          ? "text-[var(--accent)]"
                          : entry.rank <= 3
                          ? "text-[var(--text)]"
                          : "text-[var(--text-soft)]";
                      return (
                        <tr
                          key={`${entry.handle}-${entry.rank}`}
                          className={
                            entry.isSelf
                              ? "bg-[var(--accent-soft)]"
                              : "transition hover:bg-[var(--surface-subtle)]"
                          }
                        >
                          <td className={`px-5 py-3.5 font-mono text-sm font-semibold ${rankClass}`}>
                            #{entry.rank}
                          </td>
                          <td className="px-4 py-3.5">
                            <span className="font-mono text-sm font-medium text-[var(--text)]">
                              {entry.handle}
                            </span>
                            {entry.isSelf && (
                              <span className="ed-card ml-2 rounded px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--accent)]">
                                YOU
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs text-[var(--text-muted)]">
                            {entry.rating > 0 ? entry.rating : "Unrated"}
                          </td>
                          <td className="px-4 py-3.5">
                            <span className="inline-flex items-center gap-1 font-mono text-xs font-medium text-[var(--warn)]">
                              <Flame className="h-3.5 w-3.5" />
                              {entry.streak}d
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-right font-mono text-xs font-semibold text-[var(--success)]">
                            {entry.solved}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="ed-card rounded-2xl lg:col-span-5">
            <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
              <h2 className="text-base font-semibold text-[var(--text)]">
                Your friends ({friends.length})
              </h2>
            </div>

            {friends.length === 0 ? (
              <div className="px-5 py-12 text-center">
                <p className="font-mono text-sm text-[var(--text)]">No friends added yet</p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Add classmates or contest partners above.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {friends.map((friend) => (
                  <li
                    key={friend.id}
                    className="relative flex items-center justify-between px-5 py-3.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-mono text-sm font-medium text-[var(--text)]">
                          {friend.friend_handle}
                        </span>
                        <span className="ed-subtle rounded px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                          {friend.friend_rating > 0 ? friend.friend_rating : "Unrated"}
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono text-xs text-[var(--text-muted)]">
                        {friend.friend_streak}d streak · {friend.friend_solved} solved
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleRemoveFriend(friend.friend_handle)}
                        disabled={removingHandle === friend.friend_handle}
                        aria-label={`Remove ${friend.friend_handle}`}
                        className="ed-subtle inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition hover:text-[var(--danger)] disabled:opacity-50"
                      >
                        {removingHandle === friend.friend_handle ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setOpenMenuId((prev) => (prev === friend.id ? null : friend.id))
                        }
                        aria-label="More actions"
                        className="ed-subtle inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition hover:text-[var(--text)]"
                      >
                        <MoreVertical className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {openMenuId === friend.id && (
                      <div className="ed-card absolute right-5 top-12 z-20 w-44 overflow-hidden rounded-xl shadow-lg">
                        <button
                          type="button"
                          onClick={() => handleBlockFriend(friend)}
                          className="flex w-full items-center gap-2 px-3.5 py-2.5 text-left text-xs text-[var(--danger)] transition hover:bg-[var(--danger-soft)]"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          <span>Block user</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveFriend(friend.friend_handle)}
                          className="flex w-full items-center gap-2 border-t border-[var(--border)] px-3.5 py-2.5 text-left text-xs text-[var(--text)] transition hover:bg-[var(--surface-subtle)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Remove friend</span>
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}

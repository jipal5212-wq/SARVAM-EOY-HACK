import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { listFriendships, removeFriendship } from "@/lib/store";
import type { FriendshipRecord, LeaderboardEntry, UserRecord } from "@/lib/types";

function buildLeaderboard(user: UserRecord, friends: FriendshipRecord[]): LeaderboardEntry[] {
  const blocked = new Set(user.blocked_user_ids);
  const rows: Array<Omit<LeaderboardEntry, "rank">> = [
    {
      handle: user.cf_handle ?? user.display_name,
      rating: user.cf_rating,
      streak: user.streak_current,
      solved: user.total_solved,
      isSelf: true,
    },
  ];

  for (const f of friends) {
    if (f.status === "blocked") continue;
    if (f.friend_user_id && blocked.has(f.friend_user_id)) continue;
    rows.push({
      handle: f.friend_handle,
      rating: f.friend_rating,
      streak: f.friend_streak,
      solved: f.friend_solved,
      isSelf: false,
    });
  }

  rows.sort((a, b) => {
    if (b.streak !== a.streak) return b.streak - a.streak;
    if (b.solved !== a.solved) return b.solved - a.solved;
    return b.rating - a.rating;
  });

  return rows.map((row, idx) => ({ rank: idx + 1, ...row }));
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ handle: string }> }
) {
  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { handle } = await context.params;
  const decoded = decodeURIComponent(handle).trim();
  if (!decoded) {
    return NextResponse.json({ error: "Handle is required." }, { status: 400 });
  }

  const removed = await removeFriendship(user.id, decoded);
  const friends = await listFriendships(user.id);
  const leaderboard = buildLeaderboard(user, friends);

  return NextResponse.json({ removed, friends, leaderboard });
}

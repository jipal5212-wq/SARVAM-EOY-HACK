import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { checkCompileErrorVerification, getUserInfo } from "@/lib/codeforces";
import { updateUser } from "@/lib/store";

export async function POST(req: Request) {
  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (user.cf_verified) {
    return NextResponse.json({
      verified: true,
      message: "Codeforces handle is already verified.",
      user,
    });
  }

  if (
    !user.cf_handle ||
    !user.verify_contest_id ||
    !user.verify_index ||
    !user.verify_started_at ||
    !user.verify_expires_at
  ) {
    return NextResponse.json(
      { verified: false, message: "No active verification challenge. Start verification first." },
      { status: 400 }
    );
  }

  if (Date.now() > Date.parse(user.verify_expires_at)) {
    return NextResponse.json(
      {
        verified: false,
        message: "Verification window expired. Please start again for a fresh 5-minute window.",
      },
      { status: 400 }
    );
  }

  const sinceEpochSec = Math.floor(Date.parse(user.verify_started_at) / 1000);
  let result;
  try {
    result = await checkCompileErrorVerification(
      user.cf_handle,
      user.verify_contest_id,
      user.verify_index,
      sinceEpochSec
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not check Codeforces right now.";
    return NextResponse.json({ verified: false, message }, { status: 502 });
  }

  if (!result.verified) {
    return NextResponse.json({
      verified: false,
      message: "No compilation error submission found yet for the assigned problem. Wait a few seconds and try again.",
    });
  }

  let rating = user.cf_rating;
  let rank = user.cf_rank;
  try {
    const info = await getUserInfo(user.cf_handle);
    rating = info.rating;
    rank = info.rank;
  } catch {
    rating = user.cf_rating;
    rank = user.cf_rank;
  }

  const updated = await updateUser(user.id, {
    cf_verified: true,
    cf_rating: rating,
    cf_rank: rank,
    verify_contest_id: null,
    verify_index: null,
    verify_problem_name: null,
    verify_started_at: null,
    verify_expires_at: null,
  });

  return NextResponse.json({
    verified: true,
    message: "Handle verified! Welcome to F*cp.",
    user: updated,
  });
}

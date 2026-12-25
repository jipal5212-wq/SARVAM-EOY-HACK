import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { getSupabaseAnonKey, getSupabaseUrl, isSupabaseConfigured } from "@/lib/env";
import { upsertUser } from "@/lib/store";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const origin = url.origin;

  if (!isSupabaseConfigured() || !code) {
    return NextResponse.redirect(`${origin}/?error=auth_failed`);
  }

  const pendingCookies: Array<{
    name: string;
    value: string;
    options?: Record<string, unknown>;
  }> = [];

  try {
    const cookieStore = await cookies();
    const supabase = createServerClient(getSupabaseUrl(), getSupabaseAnonKey(), {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          for (const item of cookiesToSet) {
            pendingCookies.push(item);
          }
        },
      },
    });

    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data.user || !data.user.email) {
      return NextResponse.redirect(`${origin}/?error=auth_failed`);
    }

    const authUser = data.user;
    const displayName =
      (authUser.user_metadata?.full_name as string | undefined) ??
      (authUser.user_metadata?.name as string | undefined) ??
      authUser.email!.split("@")[0];
    const avatarUrl = (authUser.user_metadata?.avatar_url as string | undefined) ?? null;

    const profile = await upsertUser({
      id: authUser.id,
      email: authUser.email!,
      display_name: displayName,
      avatar_url: avatarUrl,
    });

    const target = profile.cf_verified ? "/dashboard" : "/onboarding";
    const res = NextResponse.redirect(`${origin}${target}`);
    for (const { name, value, options } of pendingCookies) {
      res.cookies.set(name, value, options);
    }
    return res;
  } catch {
    return NextResponse.redirect(`${origin}/?error=auth_failed`);
  }
}

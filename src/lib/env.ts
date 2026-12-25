import crypto from "crypto";

let ephemeralSecret: string | null = null;

export function getSarvamApiKey(): string {
  return (process.env.SARVAM_API_KEY ?? "").trim();
}

export function getSupabaseUrl(): string {
  return (process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? "").trim();
}

export function getSupabaseAnonKey(): string {
  return (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY ?? "").trim();
}

export function getSupabaseServiceRoleKey(): string {
  return (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
}

export function getJudge0ApiUrl(): string {
  return (process.env.JUDGE0_API_URL ?? "https://ce.judge0.com").trim().replace(/\/+$/, "");
}

export function getJudge0ApiKey(): string {
  return (process.env.JUDGE0_API_KEY ?? "").trim();
}

export function getSessionSecret(): string {
  const configured = (process.env.SESSION_SECRET ?? "").trim();
  if (configured) {
    return configured;
  }
  const keySeed = getSarvamApiKey();
  if (keySeed) {
    return crypto.createHash("sha256").update(`cp-era-session:${keySeed}`).digest("hex");
  }
  if (!ephemeralSecret) {
    ephemeralSecret = crypto.randomBytes(32).toString("hex");
  }
  return ephemeralSecret;
}

export function isSupabaseConfigured(): boolean {
  return Boolean(getSupabaseUrl() && getSupabaseAnonKey());
}

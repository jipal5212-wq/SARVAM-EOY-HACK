export function getSarvamApiKey(): string {
  return (process.env.SARVAM_API_KEY ?? "").trim();
}

export function getJudge0ApiUrl(): string {
  return (process.env.JUDGE0_API_URL ?? "https://ce.judge0.com").trim().replace(/\/+$/, "");
}

export function getJudge0ApiKey(): string {
  return (process.env.JUDGE0_API_KEY ?? "").trim();
}

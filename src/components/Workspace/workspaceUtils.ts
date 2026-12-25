import type { Language, MemeCard, MemeCategory } from "@/lib/types";

export const STARTER_TEMPLATES: Record<Language, string> = {
  cpp: `#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int t;
    if (!(cin >> t)) return 0;
    while (t--) {
        
    }
    return 0;
}
`,
  python: `import sys

def solve() -> None:
    data = sys.stdin.read().split()
    if not data:
        return
    t = int(data[0])
    idx = 1
    out = []
    for _ in range(t):
        out.append("")
    sys.stdout.write("\\n".join(out))

if __name__ == "__main__":
    solve()
`,
  java: `import java.io.*;
import java.util.*;

public class Main {
    public static void main(String[] args) throws Exception {
        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));
        String line = br.readLine();
        if (line == null || line.trim().isEmpty()) return;
        int t = Integer.parseInt(line.trim());
        StringBuilder sb = new StringBuilder();
        while (t-- > 0) {
            
        }
        System.out.print(sb.toString());
    }
}
`,
};

export const LANGUAGE_LABELS: Record<Language, string> = {
  cpp: "C++20",
  python: "Python 3",
  java: "Java 17",
};

export const MONACO_LANGUAGE_MAP: Record<Language, string> = {
  cpp: "cpp",
  python: "python",
  java: "java",
};

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(mins).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function getRatingTone(rating: number): string {
  if (rating >= 2100) {
    return "text-[var(--danger)] border-[var(--danger)] bg-[var(--danger-soft)]";
  }
  if (rating >= 1900) {
    return "text-[var(--accent)] border-[var(--accent)] bg-[var(--accent-soft)]";
  }
  if (rating >= 1600) {
    return "text-[var(--warn)] border-[var(--warn)] bg-[var(--warn-soft)]";
  }
  if (rating >= 1400) {
    return "text-[var(--success)] border-[var(--success)] bg-[var(--success-soft)]";
  }
  if (rating >= 1200) {
    return "text-[var(--text)] border-[var(--border-strong)] bg-[var(--surface-subtle)]";
  }
  return "text-[var(--text-muted)] border-[var(--border)] bg-[var(--surface-subtle)]";
}

export type MemesPayload = Partial<Record<MemeCategory, MemeCard>> | MemeCard[] | null | undefined;

export function pickMemeFromPayload(memes: MemesPayload, category: MemeCategory): MemeCard | null {
  if (!memes) return null;
  if (Array.isArray(memes)) {
    return memes.find((m) => m.category === category) ?? null;
  }
  return memes[category] ?? null;
}

export function getMimeExtension(mimeType: string): string {
  if (mimeType.includes("ogg")) return "ogg";
  if (mimeType.includes("mp4")) return "m4a";
  if (mimeType.includes("wav")) return "wav";
  return "webm";
}

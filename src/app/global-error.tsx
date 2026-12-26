"use client";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body style={{ background: "#FAF9F5", color: "#1D1C19", fontFamily: "system-ui, sans-serif", margin: 0 }}>
        <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: "24px" }}>
          <div style={{ maxWidth: "420px", border: "1px solid #E5E1D7", borderRadius: "16px", background: "#FFFFFF", padding: "32px", textAlign: "center" }}>
            <h1 style={{ margin: 0, fontSize: "24px" }}>Unexpected error</h1>
            <p style={{ marginTop: "8px", fontSize: "14px", color: "#6B675E" }}>
              Please reload to continue using F*cp.
            </p>
            <button
              type="button"
              onClick={reset}
              style={{ marginTop: "20px", border: "none", borderRadius: "10px", background: "#B35232", color: "#FFFFFF", padding: "10px 18px", fontSize: "14px", fontWeight: 500, cursor: "pointer" }}
            >
              Reload
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}

"use client";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en" className="dark">
      <body
        style={{
          backgroundColor: "#0c0f14",
          color: "#e6ebf5",
          fontFamily: "system-ui, sans-serif",
          padding: "2rem",
          textAlign: "center",
        }}
      >
        <h1 style={{ fontSize: "1.25rem", marginBottom: "0.75rem" }}>
          RigCraft IN encountered an unexpected error
        </h1>
        <p style={{ color: "#94a0b8", fontSize: "0.875rem", marginBottom: "1.25rem" }}>
          Your saved build in local browser storage was not modified.
        </p>
        <button
          type="button"
          onClick={() => reset()}
          style={{
            backgroundColor: "#38bdf8",
            color: "#0b1120",
            border: 0,
            borderRadius: "6px",
            padding: "0.5rem 1rem",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Reload application
        </button>
      </body>
    </html>
  );
}

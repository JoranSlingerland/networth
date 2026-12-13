import { useEffect, useState } from "react";
import { cents, formatEuro } from "@vermogen/core";

type Health = "checking" | "ok" | "down";

export function App() {
  const [health, setHealth] = useState<Health>("checking");

  useEffect(() => {
    fetch("/api/health")
      .then((r) => setHealth(r.ok ? "ok" : "down"))
      .catch(() => setHealth("down"));
  }, []);

  return (
    <main className="mx-auto max-w-3xl p-8 font-sans">
      <h1 className="text-3xl font-semibold tracking-tight">Vermogen</h1>
      <p className="mt-2 text-neutral-500">Net worth tracker. Phase 1 scaffold.</p>
      <dl className="mt-8 grid grid-cols-2 gap-4">
        <div className="rounded-lg border p-4">
          <dt className="text-sm text-neutral-500">API</dt>
          <dd className="mt-1 text-lg font-medium">{health}</dd>
        </div>
        <div className="rounded-lg border p-4">
          <dt className="text-sm text-neutral-500">Net worth</dt>
          <dd className="mt-1 text-lg font-medium">{formatEuro(cents(0))}</dd>
        </div>
      </dl>
    </main>
  );
}

"use client";

import { useState, useEffect } from "react";
import UploadZone from "@/components/UploadZone";
import PortfolioDashboard from "@/components/PortfolioDashboard";
import type { Portfolio } from "@/types/cas";

export default function Home() {
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  // Load any previously stored portfolio on first render.
  useEffect(() => {
    fetch("/api/portfolio")
      .then((r) => r.json())
      .then((j) => setPortfolio(j.portfolio ?? null))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  function handleParsed(data: unknown) {
    setError(null);
    setPortfolio((data as { portfolio: Portfolio }).portfolio);
    setUploading(false);
  }

  function handleError(msg: string) {
    setError(msg);
  }

  async function clearData() {
    if (!confirm("Delete all stored holdings? This cannot be undone.")) return;
    await fetch("/api/portfolio", { method: "DELETE" });
    setPortfolio(null);
    setUploading(false);
    setError(null);
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-blue-500 border-t-transparent" />
      </div>
    );
  }

  const showDashboard = portfolio && !uploading;

  return (
    <div className="min-h-screen bg-zinc-50">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        {showDashboard ? (
          <PortfolioDashboard
            portfolio={portfolio}
            onUploadAnother={() => setUploading(true)}
            onClearData={clearData}
          />
        ) : (
          <div className="mx-auto max-w-2xl py-16 space-y-8">
            <div className="text-center space-y-2">
              <h1 className="text-3xl font-bold text-zinc-900">
                CAS Portfolio Viewer
              </h1>
              <p className="text-zinc-500">
                Upload a Consolidated Account Statement PDF. Holdings are saved
                — re-upload anytime and only the changes are applied.
              </p>
            </div>

            <UploadZone onParsed={handleParsed} onError={handleError} />

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}

            {portfolio && (
              <button
                onClick={() => setUploading(false)}
                className="mx-auto block text-sm text-blue-600 hover:underline"
              >
                ← Back to portfolio
              </button>
            )}

            <div className="rounded-xl border border-zinc-200 bg-white p-6 space-y-4 shadow-sm">
              <h2 className="font-semibold text-zinc-800">
                How to get your CAS PDF
              </h2>
              <ol className="space-y-3 text-sm text-zinc-600 list-decimal list-inside">
                <li>
                  <strong>CDSL/NSDL CAS</strong> (stocks + funds): from{" "}
                  <span className="font-mono text-xs bg-zinc-100 px-1 py-0.5 rounded">
                    cdslindia.com
                  </span>{" "}
                  or the monthly CAS emailed to you.
                </li>
                <li>
                  <strong>CAMS/KFintech CAS</strong> (mutual funds only): from{" "}
                  <span className="font-mono text-xs bg-zinc-100 px-1 py-0.5 rounded">
                    camsonline.com
                  </span>{" "}
                  → Mailback Services.
                </li>
              </ol>
              <p className="text-xs text-zinc-400 border-t border-zinc-100 pt-3">
                Your PDF is processed locally and holdings are stored in a local
                database on this machine — nothing is sent to any third party.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

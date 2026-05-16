"use client";

import { useEffect, useMemo, useState } from "react";
import type { PortfolioTransaction } from "@/types/cas";

function fmt(n: number, decimals = 2) {
  return new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(n);
}

const TYPE_STYLES: Record<string, string> = {
  SIP: "bg-blue-100 text-blue-700",
  PURCHASE: "bg-emerald-100 text-emerald-700",
  REDEMPTION: "bg-red-100 text-red-700",
  SWITCH_IN: "bg-violet-100 text-violet-700",
  SWITCH_OUT: "bg-amber-100 text-amber-700",
  IDCW: "bg-teal-100 text-teal-700",
  OTHER: "bg-zinc-100 text-zinc-600",
};

export default function TransactionsView() {
  const [txns, setTxns] = useState<PortfolioTransaction[] | null>(null);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("ALL");

  useEffect(() => {
    fetch("/api/transactions")
      .then((r) => r.json())
      .then((j) => setTxns(j.transactions ?? []))
      .catch(() => setTxns([]));
  }, []);

  const types = useMemo(
    () => Array.from(new Set((txns ?? []).map((t) => t.type))).sort(),
    [txns]
  );

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return (txns ?? []).filter(
      (t) =>
        (typeFilter === "ALL" || t.type === typeFilter) &&
        (!q ||
          t.scheme.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q))
    );
  }, [txns, search, typeFilter]);

  const invested = filtered.reduce(
    (s, t) => s + (t.amount && t.amount > 0 ? t.amount : 0),
    0
  );

  if (txns === null) {
    return (
      <div className="flex justify-center py-20">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-500 border-t-transparent" />
      </div>
    );
  }

  if (txns.length === 0) {
    return (
      <div className="rounded-xl border border-zinc-200 bg-white p-12 text-center text-sm text-zinc-500 shadow-sm">
        No transactions stored yet. Transaction history comes from CAMS/KFintech
        statements — upload one to populate it.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-zinc-500">
          {filtered.length} transaction{filtered.length === 1 ? "" : "s"} ·{" "}
          <span className="font-medium text-zinc-700">
            ₹{fmt(invested)} invested
          </span>
        </p>
        <div className="flex gap-2">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-lg border border-zinc-200 px-3 py-1.5 text-sm outline-none focus:border-blue-400"
          >
            <option value="ALL">All types</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <input
            className="rounded-lg border border-zinc-200 px-3 py-1.5 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
            placeholder="Search scheme…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <div className="rounded-xl border border-zinc-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-zinc-100 bg-zinc-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-zinc-500">
                  Date
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-zinc-500">
                  Scheme
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-zinc-500">
                  Type
                </th>
                <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide text-zinc-500">
                  Amount
                </th>
                <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide text-zinc-500">
                  Units
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-50">
              {filtered.map((t, i) => (
                <tr key={i} className="hover:bg-zinc-50 transition-colors">
                  <td className="whitespace-nowrap px-4 py-3 text-zinc-600">
                    {t.date}
                  </td>
                  <td className="max-w-xs px-4 py-3">
                    <p
                      className="truncate font-medium text-zinc-800"
                      title={t.scheme}
                    >
                      {t.scheme || t.isin}
                    </p>
                    <p
                      className="truncate text-xs text-zinc-400"
                      title={t.description}
                    >
                      {t.description}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        TYPE_STYLES[t.type] ?? TYPE_STYLES.OTHER
                      }`}
                    >
                      {t.type}
                    </span>
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-medium ${
                      t.amount != null && t.amount < 0
                        ? "text-red-500"
                        : "text-zinc-800"
                    }`}
                  >
                    {t.amount != null ? "₹" + fmt(t.amount) : "—"}
                  </td>
                  <td
                    className={`px-4 py-3 text-right ${
                      t.units != null && t.units < 0
                        ? "text-red-500"
                        : "text-zinc-600"
                    }`}
                  >
                    {t.units != null ? fmt(t.units, 3) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

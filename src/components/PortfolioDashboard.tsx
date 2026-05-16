"use client";

import { useState, useMemo } from "react";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from "recharts";
import type { Portfolio, StockHolding, FundHolding } from "@/types/cas";
import TransactionsView from "@/components/TransactionsView";

const COLORS = [
  "#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6",
  "#06b6d4", "#f97316", "#84cc16", "#ec4899", "#14b8a6",
];

function fmt(n: number, decimals = 2) {
  return new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(n);
}

function fmtCurrency(n: number) {
  if (Math.abs(n) >= 1_00_00_000) return "₹" + fmt(n / 1_00_00_000) + " Cr";
  if (Math.abs(n) >= 1_00_000) return "₹" + fmt(n / 1_00_000) + " L";
  return "₹" + fmt(n);
}

function SummaryCard({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
        {label}
      </p>
      <p className="mt-1 text-2xl font-bold text-zinc-900">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-zinc-400">{sub}</p>}
    </div>
  );
}

interface Props {
  portfolio: Portfolio;
  onUploadAnother: () => void;
  onClearData: () => void;
}

type StockKey = keyof StockHolding;

export default function PortfolioDashboard({
  portfolio,
  onUploadAnother,
  onClearData,
}: Props) {
  const { investor, period, stocks, funds, totals, source } = portfolio;
  const [tab, setTab] = useState<"holdings" | "transactions">("holdings");
  const [sortKey, setSortKey] = useState<StockKey>("value");
  const [sortAsc, setSortAsc] = useState(false);
  const [search, setSearch] = useState("");

  const activeStocks = useMemo(
    () => stocks.filter((s) => s.status !== "exited"),
    [stocks]
  );
  const activeFunds = useMemo(
    () => funds.filter((f) => f.status !== "exited"),
    [funds]
  );
  const exitedStocks = stocks.filter((s) => s.status === "exited");
  const exitedFunds = funds.filter((f) => f.status === "exited");
  const exitedCount = exitedStocks.length + exitedFunds.length;

  const sortedStocks = useMemo(() => {
    const q = search.toLowerCase();
    return [...activeStocks]
      .filter(
        (s) =>
          !q ||
          s.name.toLowerCase().includes(q) ||
          s.account.toLowerCase().includes(q)
      )
      .sort((a, b) => {
        const av = a[sortKey];
        const bv = b[sortKey];
        const cmp =
          typeof av === "number" && typeof bv === "number"
            ? av - bv
            : String(av).localeCompare(String(bv));
        return sortAsc ? cmp : -cmp;
      });
  }, [activeStocks, search, sortKey, sortAsc]);

  const allocation = useMemo(() => {
    const top = [...activeStocks]
      .sort((a, b) => b.value - a.value)
      .slice(0, 9)
      .map((s) => ({ name: s.name, value: s.value }));
    const topSum = top.reduce((acc, t) => acc + t.value, 0);
    const otherStocks = totals.stockValue - topSum;
    const slices = [...top];
    if (otherStocks > 0)
      slices.push({ name: "Other stocks", value: otherStocks });
    if (totals.fundValue > 0)
      slices.push({ name: "Mutual funds", value: totals.fundValue });
    return slices;
  }, [activeStocks, totals]);

  function toggleSort(key: StockKey) {
    if (sortKey === key) setSortAsc((p) => !p);
    else {
      setSortKey(key);
      setSortAsc(false);
    }
  }

  function SortTh({
    k,
    label,
    right,
  }: {
    k: StockKey;
    label: string;
    right?: boolean;
  }) {
    const active = sortKey === k;
    return (
      <th
        className={`cursor-pointer select-none whitespace-nowrap px-4 py-3 text-xs font-semibold uppercase tracking-wide text-zinc-500 hover:text-zinc-800 ${
          right ? "text-right" : "text-left"
        }`}
        onClick={() => toggleSort(k)}
      >
        {label}
        {active && (sortAsc ? " ↑" : " ↓")}
      </th>
    );
  }

  const fundsKnown = activeFunds.some((f) => f.value != null);
  const fundsHaveCost = activeFunds.some((f) => f.cost != null);
  const investedTotal = activeFunds.reduce((s, f) => s + (f.cost ?? 0), 0);
  const fundGain = totals.fundValue - investedTotal;
  const fundGainPct =
    investedTotal > 0 ? (fundGain / investedTotal) * 100 : 0;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900">
            {investor.name || "Portfolio"}
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            <span className="rounded bg-zinc-200 px-1.5 py-0.5 text-xs font-medium text-zinc-700">
              latest: {source} CAS
            </span>
            {period.from && period.to ? ` · ${period.from} → ${period.to}` : ""}
            {investor.email ? ` · ${investor.email}` : ""}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={onUploadAnother}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
          >
            Upload another CAS
          </button>
          <button
            onClick={onClearData}
            className="rounded-lg border border-zinc-300 px-4 py-2 text-sm text-zinc-600 hover:bg-zinc-100 transition-colors"
          >
            Clear data
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-zinc-200">
        {(["holdings", "transactions"] as const).map((tb) => (
          <button
            key={tb}
            onClick={() => setTab(tb)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium capitalize transition-colors ${
              tab === tb
                ? "border-blue-600 text-blue-600"
                : "border-transparent text-zinc-500 hover:text-zinc-800"
            }`}
          >
            {tb}
          </button>
        ))}
      </div>

      {tab === "transactions" && <TransactionsView />}

      {tab === "holdings" && (
        <div className="space-y-8">

      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <SummaryCard
          label="Total Portfolio"
          value={fmtCurrency(totals.grandTotal)}
        />
        {activeStocks.length > 0 && (
          <SummaryCard
            label="Stocks & ETFs"
            value={fmtCurrency(totals.stockValue)}
            sub={`${activeStocks.length} holdings`}
          />
        )}
        <SummaryCard
          label="Mutual Funds"
          value={fmtCurrency(totals.fundValue)}
          sub={`${activeFunds.length} schemes`}
        />
        {fundsHaveCost && (
          <SummaryCard
            label="Invested (Funds)"
            value={fmtCurrency(investedTotal)}
            sub={`${fundGain >= 0 ? "+" : ""}${fmtCurrency(fundGain)} (${
              fundGainPct >= 0 ? "+" : ""
            }${fmt(fundGainPct)}%)`}
          />
        )}
      </div>

      {/* Allocation chart */}
      {allocation.length > 0 && (
        <div className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-sm font-semibold text-zinc-700">
            Portfolio Allocation
          </h2>
          <ResponsiveContainer width="100%" height={300}>
            <PieChart>
              <Pie
                data={allocation}
                cx="50%"
                cy="50%"
                innerRadius={70}
                outerRadius={110}
                paddingAngle={2}
                dataKey="value"
              >
                {allocation.map((_, idx) => (
                  <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip formatter={(v) => [fmtCurrency(Number(v)), "Value"]} />
              <Legend
                formatter={(value: string) =>
                  value.length > 28 ? value.slice(0, 28) + "…" : value
                }
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Stocks table */}
      {activeStocks.length > 0 && (
        <div className="rounded-xl border border-zinc-200 bg-white shadow-sm">
          <div className="flex items-center justify-between gap-4 border-b border-zinc-100 px-5 py-4">
            <h2 className="text-sm font-semibold text-zinc-700">
              Stocks &amp; ETFs ({sortedStocks.length})
            </h2>
            <input
              className="rounded-lg border border-zinc-200 px-3 py-1.5 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
              placeholder="Search stock / broker…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-zinc-100 bg-zinc-50">
                <tr>
                  <SortTh k="name" label="Security" />
                  <SortTh k="account" label="Broker" />
                  <SortTh k="units" label="Qty" right />
                  <SortTh k="price" label="Price" right />
                  <SortTh k="value" label="Value" right />
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-50">
                {sortedStocks.map((s, i) => (
                  <tr key={i} className="hover:bg-zinc-50 transition-colors">
                    <td className="max-w-xs px-4 py-3">
                      <p
                        className="truncate font-medium text-zinc-800"
                        title={s.name}
                      >
                        {s.name || s.isin}
                        {s.kind === "ETF" && (
                          <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                            ETF
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-zinc-400">{s.isin}</p>
                    </td>
                    <td className="px-4 py-3 text-zinc-600">
                      <p className="truncate max-w-[160px]" title={s.account}>
                        {s.account || "—"}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right text-zinc-600">
                      {fmt(s.units, 3)}
                    </td>
                    <td className="px-4 py-3 text-right text-zinc-600">
                      {s.price ? fmt(s.price) : "—"}
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-zinc-800">
                      {fmtCurrency(s.value)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Mutual funds table */}
      {activeFunds.length > 0 && (
        <div className="rounded-xl border border-zinc-200 bg-white shadow-sm">
          <div className="border-b border-zinc-100 px-5 py-4">
            <h2 className="text-sm font-semibold text-zinc-700">
              Mutual Fund Folios ({activeFunds.length})
            </h2>
            {!fundsKnown && (
              <p className="mt-1 text-xs text-zinc-400">
                A {source} statement reports fund unit balances but not
                per-fund valuation. Upload a CAMS/KFintech CAS for fund-level
                values.
              </p>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-zinc-100 bg-zinc-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-zinc-500">
                    Scheme
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-zinc-500">
                    AMC
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-zinc-500">
                    Folio
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide text-zinc-500">
                    Units
                  </th>
                  {fundsHaveCost && (
                    <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide text-zinc-500">
                      Invested
                    </th>
                  )}
                  <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide text-zinc-500">
                    Value
                  </th>
                  {fundsHaveCost && (
                    <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide text-zinc-500">
                      Gain / Loss
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-50">
                {activeFunds.map((f: FundHolding, i) => {
                  const gain =
                    f.value != null && f.cost != null
                      ? f.value - f.cost
                      : null;
                  return (
                    <tr key={i} className="hover:bg-zinc-50 transition-colors">
                      <td className="max-w-xs px-4 py-3">
                        <p
                          className="truncate font-medium text-zinc-800"
                          title={f.scheme}
                        >
                          {f.scheme || f.isin}
                        </p>
                        <p className="text-xs text-zinc-400">{f.isin}</p>
                      </td>
                      <td className="px-4 py-3 text-zinc-600">
                        <p className="truncate max-w-[160px]" title={f.amc}>
                          {f.amc || "—"}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-zinc-600">
                        {f.folio || "—"}
                      </td>
                      <td className="px-4 py-3 text-right text-zinc-600">
                        {fmt(f.units, 3)}
                      </td>
                      {fundsHaveCost && (
                        <td className="px-4 py-3 text-right text-zinc-600">
                          {f.cost != null ? fmtCurrency(f.cost) : "—"}
                        </td>
                      )}
                      <td className="px-4 py-3 text-right font-medium text-zinc-800">
                        {f.value != null ? fmtCurrency(f.value) : "—"}
                      </td>
                      {fundsHaveCost && (
                        <td
                          className={`px-4 py-3 text-right font-medium ${
                            gain == null
                              ? "text-zinc-400"
                              : gain >= 0
                              ? "text-emerald-600"
                              : "text-red-500"
                          }`}
                        >
                          {gain == null
                            ? "—"
                            : (gain >= 0 ? "+" : "") + fmtCurrency(gain)}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Exited holdings */}
      {exitedCount > 0 && (
        <details className="rounded-xl border border-zinc-200 bg-white shadow-sm">
          <summary className="cursor-pointer px-5 py-4 text-sm font-semibold text-zinc-600">
            Exited holdings ({exitedCount}) — no longer in your latest statement
          </summary>
          <ul className="border-t border-zinc-100 px-5 py-3 text-sm text-zinc-500">
            {[...exitedStocks, ...exitedFunds].map((h, i) => (
              <li key={i} className="py-1">
                {"name" in h ? h.name : h.scheme || h.isin}
                <span className="ml-2 text-xs text-zinc-400">{h.isin}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
        </div>
      )}
    </div>
  );
}

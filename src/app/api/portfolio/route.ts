import { getStoredPortfolio, isPortfolioEmpty, clearPortfolio } from "@/lib/db";

export const runtime = "nodejs";

export async function GET() {
  if (isPortfolioEmpty()) {
    return Response.json({ portfolio: null });
  }
  return Response.json({ portfolio: getStoredPortfolio() });
}

export async function DELETE() {
  clearPortfolio();
  return Response.json({ ok: true });
}

export interface Transaction {
  date: string;
  description: string;
  amount: number | null;
  units: number | null;
  nav: number | null;
  balance: number | null;
  type: string;
  dividend_rate: number | null;
}

export interface Valuation {
  date: string;
  nav: number;
  value: number;
  cost: number;
}

export interface Scheme {
  scheme: string;
  isin: string | null;
  amfi: string | null;
  advisor: string;
  rta_code: string;
  rta: string;
  type: string;
  nominees: string[];
  open: number;
  close: number;
  close_calculated: number;
  valuation: Valuation;
  transactions: Transaction[];
}

export interface Folio {
  folio: string;
  amc: string;
  PAN: string;
  KYC: string;
  PANKYC: string;
  schemes: Scheme[];
}

export interface InvestorInfo {
  email: string;
  name: string;
  mobile: string;
  address: string;
}

export interface StatementPeriod {
  from: string;
  to: string;
}

export interface CASData {
  statement_period: StatementPeriod;
  file_type: string;
  cas_type: string;
  investor_info: InvestorInfo;
  folios: Folio[];
}

export interface ParseError {
  error: string;
}

// ── Unified portfolio model (CDSL/NSDL demat + MF folios) ──────────────────

export type HoldingStatus = "active" | "exited";

export interface StockHolding {
  isin: string;
  name: string;
  units: number;
  price: number;
  value: number;
  account: string; // DP / broker name
  kind: "EQUITY" | "ETF";
  // Set when loaded from the stored DB; "exited" = absent from latest upload.
  status?: HoldingStatus;
}

export interface FundHolding {
  isin: string;
  scheme: string;
  amc: string;
  folio: string;
  units: number;
  // CDSL statements carry no per-fund valuation, so this stays null there.
  value: number | null;
  // Invested amount — available in CAMS/KFintech statements, absent in CDSL.
  cost?: number | null;
  status?: HoldingStatus;
}

export interface PortfolioTransaction {
  date: string; // ISO yyyy-mm-dd
  isin: string;
  scheme: string; // scheme or stock name
  ref: string; // folio (funds) or broker account (stocks)
  type: string; // SIP | PURCHASE | REDEMPTION | SWITCH_IN | SWITCH_OUT | IDCW | OTHER
  description: string;
  amount: number | null;
  units: number | null;
  source: "CDSL" | "NSDL" | "CAMS";
}

export interface Portfolio {
  source: "CDSL" | "NSDL" | "CAMS";
  investor: { name: string; email: string; pan: string };
  period: StatementPeriod;
  stocks: StockHolding[];
  funds: FundHolding[];
  totals: {
    stockValue: number;
    fundValue: number;
    grandTotal: number;
  };
  // Populated by parsePortfolio (CAMS statements carry full history).
  transactions?: PortfolioTransaction[];
}

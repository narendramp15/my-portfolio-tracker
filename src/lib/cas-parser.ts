import type {
  CASData,
  Folio,
  Scheme,
  Transaction,
  InvestorInfo,
  StatementPeriod,
  Portfolio,
  StockHolding,
  FundHolding,
  PortfolioTransaction,
} from "@/types/cas";

function parseNum(str: string | undefined): number | null {
  if (!str) return null;
  const cleaned = str.replace(/[,₹\s()]/g, "");
  const n = parseFloat(cleaned);
  return isNaN(n) ? null : n;
}

function detectFileType(text: string): string {
  if (/kfintech|karvy/i.test(text)) return "KARVY";
  if (/cdsl/i.test(text)) return "CDSL";
  if (/nsdl/i.test(text)) return "NSDL";
  return "CAMS";
}

function parsePeriod(text: string): StatementPeriod {
  // Matches: "01 Apr 2023 to 31 Mar 2024" or "01-Apr-2023 to 31-Mar-2024"
  const m = text.match(
    /(\d{1,2}[-\s]\w+[-\s]\d{4})\s+[Tt]o\s+(\d{1,2}[-\s]\w+[-\s]\d{4})/
  );
  return m ? { from: m[1].trim(), to: m[2].trim() } : { from: "", to: "" };
}

function parseInvestorInfo(lines: string[]): InvestorInfo {
  const block = lines.join(" ");
  const email = block.match(/Email\s*(?:Id)?:\s*([^\s),]+)/i)?.[1] ?? "";
  const mobile = block.match(/Mobile\s*[:\s]+(\d{10})/i)?.[1] ?? "";
  const address =
    lines
      .find((l) => /^\d+[,\s]/.test(l) && l.length > 20)
      ?.trim() ?? "";

  // Name: first ALL-CAPS line that isn't a section header
  const skipWords =
    /^(CONSOLIDATED|ACCOUNT|STATEMENT|MUTUAL|FUND|PORTFOLIO|HOLDINGS|EMAIL|MOBILE|PAN|KYC|FOLIO|DEAR|INVESTOR)/i;
  const name =
    lines.find(
      (l) =>
        /^[A-Z][A-Z\s'.&-]{2,59}$/.test(l.trim()) &&
        !skipWords.test(l.trim()) &&
        !l.includes("@")
    )?.trim() ?? "";

  return { name, email, mobile, address };
}

function inferTxnType(desc: string): string {
  const d = desc.toLowerCase();
  if (d.includes("switch in")) return "SWITCH_IN";
  if (d.includes("switch out")) return "SWITCH_OUT";
  if (d.includes("redempt") || d.includes("redeem")) return "REDEMPTION";
  if (d.includes("dividend")) return "DIVIDEND";
  if (d.includes("sip") || d.includes("systematic"))
    return "PURCHASE_SIP";
  if (d.includes("purchase") || d.includes("invest")) return "PURCHASE";
  if (d.includes("bonus")) return "BONUS";
  return "UNKNOWN";
}

function parseTransactionLine(line: string): Transaction | null {
  // Date formats: 01-Apr-23 or 01-Apr-2023 or 01/04/2023
  const m = line.match(
    /^(\d{2}[-/]\w{3}[-/]\d{2,4}|\d{2}[-/]\d{2}[-/]\d{4})\s+(.+?)\s+([\d,]+\.\d{2}|-)\s+([\d,]+\.\d{3}|-)\s+([\d,]+\.\d{2,4}|-)\s+([\d,]+\.\d{3})\s*$/
  );
  if (!m) return null;
  return {
    date: m[1],
    description: m[2].trim(),
    amount: parseNum(m[3]),
    units: parseNum(m[4]),
    nav: parseNum(m[5]),
    balance: parseNum(m[6]),
    type: inferTxnType(m[2]),
    dividend_rate: null,
  };
}

export function parseCAS(rawText: string): CASData {
  const text = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);

  const statement_period = parsePeriod(text);
  const file_type = detectFileType(text);
  const investor_info = parseInvestorInfo(lines.slice(0, 30));

  const folios: Folio[] = [];
  let currentAMC = "";
  let currentFolio: Folio | null = null;
  let currentScheme: Scheme | null = null;
  let inTransactions = false;

  const pushScheme = () => {
    if (currentScheme && currentFolio) {
      currentFolio.schemes.push(currentScheme);
      currentScheme = null;
    }
  };

  const pushFolio = () => {
    pushScheme();
    if (currentFolio) {
      folios.push(currentFolio);
      currentFolio = null;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // ── AMC section header ──────────────────────────────────────────────────
    // Often appears as "--- HDFC Mutual Fund ---" or just the AMC name alone
    const amcBanner = line.match(/^-{2,}\s*(.+?)\s*-{2,}$/);
    if (amcBanner) {
      currentAMC = amcBanner[1].trim();
      continue;
    }

    // ── Folio line ──────────────────────────────────────────────────────────
    // "Folio No : 1234567890 / 0   PAN: ABCDE1234F  KYC: OK  PAN KYC: OK"
    const folioM = line.match(/Folio\s+No\s*[:\s]+(\S+)/i);
    if (folioM) {
      pushFolio();
      const panM = line.match(/\bPAN\s*:\s*([A-Z]{5}\d{4}[A-Z])/i);
      const kycM = line.match(/\bKYC\s*:\s*(\w+)/i);
      const panKycM = line.match(/PAN\s+KYC\s*:\s*(\w+)/i);

      // If no AMC detected yet, check whether AMC is on the previous line
      if (!currentAMC && i > 0) currentAMC = lines[i - 1];

      currentFolio = {
        folio: folioM[1],
        amc: currentAMC,
        PAN: panM?.[1] ?? "",
        KYC: kycM?.[1] ?? "",
        PANKYC: panKycM?.[1] ?? "",
        schemes: [],
      };
      inTransactions = false;
      continue;
    }

    // ── ISIN line → start of a scheme ──────────────────────────────────────
    const isinM = line.match(/ISIN\s*:\s*([A-Z]{2}[A-Z0-9]{10})/i);
    if (isinM && currentFolio) {
      pushScheme();

      const amfiM = line.match(/AMFI\s*:\s*(\d+)/i);
      const rtaM = line.match(/Registrar\s*[:\s]+([A-Z]+)/i);
      // Scheme name is usually the non-empty line immediately before the ISIN line
      let schemeName = "";
      for (let j = i - 1; j >= Math.max(0, i - 4); j--) {
        const prev = lines[j];
        if (
          prev &&
          !prev.match(/^Folio/i) &&
          !prev.match(/^-{2,}/) &&
          !prev.match(/PAN\s*:/i)
        ) {
          schemeName = prev;
          break;
        }
      }

      currentScheme = {
        scheme: schemeName,
        isin: isinM[1],
        amfi: amfiM?.[1] ?? null,
        advisor: "",
        rta_code: "",
        rta: rtaM?.[1] ?? file_type,
        type: "Unknown",
        nominees: [],
        open: 0,
        close: 0,
        close_calculated: 0,
        valuation: {
          date: statement_period.to,
          nav: 0,
          value: 0,
          cost: 0,
        },
        transactions: [],
      };
      inTransactions = false;
      continue;
    }

    if (!currentScheme) continue;

    // ── Opening balance ─────────────────────────────────────────────────────
    const openM = line.match(/Opening\s+Balance.*?[:\s]+([\d,]+\.\d+)/i);
    if (openM) {
      currentScheme.open = parseNum(openM[1]) ?? 0;
      continue;
    }

    // ── Transaction table header ────────────────────────────────────────────
    if (/^Date\s+\w/i.test(line)) {
      inTransactions = true;
      continue;
    }

    // ── Closing balance ─────────────────────────────────────────────────────
    const closeM = line.match(/Closing\s+Balance.*?[:\s]+([\d,]+\.\d+)/i);
    if (closeM) {
      currentScheme.close = parseNum(closeM[1]) ?? 0;
      inTransactions = false;
      continue;
    }

    // ── Market value / valuation ────────────────────────────────────────────
    const mvM = line.match(
      /Market\s+Value.+?[:\s₹]+([\d,]+\.?\d*)/i
    );
    if (mvM) {
      const costM = line.match(/Cost\s*:\s*[₹\s]*([\d,]+\.?\d*)/i);
      currentScheme.valuation.value = parseNum(mvM[1]) ?? 0;
      if (costM) currentScheme.valuation.cost = parseNum(costM[1]) ?? 0;
      // NAV might appear on the next line
      const nextLine = lines[i + 1] ?? "";
      const navM = nextLine.match(/NAV\s+on\s+(.+?)[:\s₹]+([\d,]+\.?\d*)/i);
      if (navM) {
        currentScheme.valuation.nav = parseNum(navM[2]) ?? 0;
        currentScheme.valuation.date = navM[1].trim();
        i++; // consume the NAV line
      }
      continue;
    }

    // ── NAV line standalone ─────────────────────────────────────────────────
    const navAlone = line.match(/^NAV\s+on\s+(.+?)[:\s₹]+([\d,]+\.?\d*)/i);
    if (navAlone) {
      currentScheme.valuation.nav = parseNum(navAlone[2]) ?? 0;
      currentScheme.valuation.date = navAlone[1].trim();
      continue;
    }

    // ── Transaction row ─────────────────────────────────────────────────────
    if (inTransactions) {
      const txn = parseTransactionLine(line);
      if (txn) currentScheme.transactions.push(txn);
    }
  }

  // Flush last scheme/folio
  pushFolio();

  return {
    statement_period,
    file_type,
    cas_type: "DETAILED",
    investor_info,
    folios,
  };
}

// ── Derived helpers used by the dashboard ──────────────────────────────────

export interface HoldingRow {
  scheme: string;
  isin: string | null;
  amc: string;
  folio: string;
  units: number;
  nav: number;
  currentValue: number;
  investedValue: number;
  gain: number;
  gainPct: number;
}

export function deriveHoldings(data: CASData): HoldingRow[] {
  const rows: HoldingRow[] = [];
  for (const folio of data.folios) {
    for (const scheme of folio.schemes) {
      const units = scheme.close || scheme.close_calculated || 0;
      const nav = scheme.valuation.nav;
      const currentValue = scheme.valuation.value || units * nav;
      const investedValue = scheme.valuation.cost;
      const gain = currentValue - investedValue;
      const gainPct = investedValue > 0 ? (gain / investedValue) * 100 : 0;
      if (units > 0 || currentValue > 0) {
        rows.push({
          scheme: scheme.scheme,
          isin: scheme.isin,
          amc: folio.amc,
          folio: folio.folio,
          units,
          nav,
          currentValue,
          investedValue,
          gain,
          gainPct,
        });
      }
    }
  }
  return rows;
}

// ── CDSL / NSDL depository CAS parser ──────────────────────────────────────
// A depository CAS lists demat holdings (stocks + ETFs) with full valuation,
// plus mutual fund folios with unit balances only — it carries no per-fund
// NAV or market value, just a grand total.

// A demat holding's number row, e.g. "4.000------4.000278.7501,115.00":
//   units(.3) | dashes for frozen/pledge cols | freeBal(.3) | price(.3) | value(.2)
function parseStockNumberLine(
  line: string
): { units: number; price: number; value: number } | null {
  const m = line.match(
    /^([\d,]+\.\d{3})-+([\d,]+\.\d{3})([\d,]+\.\d{3})([\d,]+\.\d{2})$/
  );
  if (!m) return null;
  return {
    units: parseNum(m[1]) ?? 0,
    price: parseNum(m[3]) ?? 0,
    value: parseNum(m[4]) ?? 0,
  };
}

function isHindiOrChrome(line: string): boolean {
  return (
    /[^\x00-\x7f]/.test(line) ||
    /^Page \d+ of \d+/.test(line) ||
    /Central Depository|CONSOLIDATED ACCOUNT|CIN :|Marathon Futurex|Lower Parel/i.test(
      line
    ) ||
    /^(BO ID|DP Name|DP Id|DP का|STATEMENT OF|HOLDING STATEMENT|ISINSecurity|No Transaction|Portfolio Value)/i.test(
      line
    )
  );
}

function classifyStock(
  rawName: string,
  isin: string
): { kind: "EQUITY" | "ETF"; name: string } {
  const n = rawName.replace(/\s+/g, " ").trim();
  const hashIdx = n.indexOf("#");
  const before = hashIdx >= 0 ? n.slice(0, hashIdx).trim() : n;
  const after = hashIdx >= 0 ? n.slice(hashIdx + 1).trim() : "";
  const isETF = /\bETF\b/i.test(n) || isin.startsWith("INF");
  if (isETF) {
    const name = (after || before).replace(/.*?MF-/i, "").trim();
    return { kind: "ETF", name: name || before };
  }
  const name = before
    .replace(/\s*[-–]\s*(NEW\s+)?EQUITY SHARES.*$/i, "")
    .replace(/\s*EQUITY SHARES.*$/i, "")
    .trim();
  return { kind: "EQUITY", name: name || before };
}

function parseCDSLStocks(lines: string[]): StockHolding[] {
  const stocks: StockHolding[] = [];
  let currentDP = "";
  let pendingIsin = "";
  let nameLines: string[] = [];

  for (const line of lines) {
    const dpM = line.match(/DP Name\s*:\s*(.+?)(?:DP का|$)/i);
    if (dpM) currentDP = dpM[1].trim();

    // An ISIN alone on its line marks the start of a demat holding.
    if (/^IN[EF][A-Z0-9]{9}$/.test(line)) {
      pendingIsin = line;
      nameLines = [];
      continue;
    }
    if (!pendingIsin) continue;

    const nums = parseStockNumberLine(line);
    if (nums) {
      const { kind, name } = classifyStock(nameLines.join(" "), pendingIsin);
      stocks.push({
        isin: pendingIsin,
        name,
        units: nums.units,
        price: nums.price,
        value: nums.value,
        account: currentDP,
        kind,
      });
      pendingIsin = "";
      nameLines = [];
    } else if (line && !isHindiOrChrome(line)) {
      nameLines.push(line);
    }
  }
  return stocks;
}

function parseCDSLFunds(text: string): FundHolding[] {
  // Section B ("MUTUAL FUND UNITS HELD WITH MF/RTA") → closing unit balances.
  const unitsByIsin = new Map<string, number>();
  const bStart = text.search(/MUTUAL FUND UNITS HELD WITH MF/i);
  if (bStart >= 0) {
    const sectionB = text.slice(bStart);
    const re =
      /ISIN\s*:\s*(INF[A-Z0-9]{9})[\s\S]*?Closing Balance\s*([\d,]+\.?\d*)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(sectionB))) {
      unitsByIsin.set(m[1], parseNum(m[2]) ?? 0);
    }
  }

  // Section A (the "AMC Name :" metadata blocks) → AMC / scheme / folio / ISIN.
  const funds: FundHolding[] = [];
  const seen = new Set<string>();
  const metaRe =
    /AMC Name\s*:\s*([^\n]+?)\s*\n+\s*Scheme Name\s*:\s*([\s\S]+?)Scheme Code[\s\S]*?Folio No\s*:\s*(\S+?)Mode of Holding[\s\S]*?ISIN\s*:\s*(INF[A-Z0-9]{9})/g;
  let mm: RegExpExecArray | null;
  while ((mm = metaRe.exec(text))) {
    const isin = mm[4];
    if (seen.has(isin)) continue;
    seen.add(isin);
    funds.push({
      isin,
      amc: mm[1].replace(/\s+/g, " ").trim(),
      scheme: mm[2].replace(/\s+/g, " ").trim(),
      folio: mm[3].trim(),
      units: unitsByIsin.get(isin) ?? 0,
      value: null,
    });
  }

  // Any fund seen only in section B (no metadata block) — list it with units.
  for (const [isin, units] of unitsByIsin) {
    if (!seen.has(isin)) {
      funds.push({ isin, amc: "", scheme: "", folio: "", units, value: null });
    }
  }
  return funds;
}

export function parseCDSL(rawText: string): Portfolio {
  const text = rawText.replace(/\r\n?/g, "\n");
  const lines = text.split("\n").map((l) => l.trim());

  const source: "CDSL" | "NSDL" =
    /national securities depository/i.test(text) &&
    !/central depository services/i.test(text)
      ? "NSDL"
      : "CDSL";

  // Investor name: the line right after "CAS ID:".
  let name = "";
  const casIdLine = lines.findIndex((l) => /^CAS ID\s*:/i.test(l));
  if (casIdLine >= 0) {
    for (let i = casIdLine + 1; i < lines.length; i++) {
      const cand = lines[i].replace(/\s*\.\s*$/, "").trim();
      if (/^[A-Z][A-Z .]{3,}$/.test(cand)) {
        name = cand;
        break;
      }
    }
  }
  const email = text.match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0] ?? "";
  const pan = text.match(/PAN\s*:?\s*([A-Z]{5}\d{4}[A-Z])/)?.[1] ?? "";

  const periodM = text.match(
    /from\s+(\d{1,2}-\w{3}-\d{4})\s+to\s+(\d{1,2}-\w{3}-\d{4})/i
  );
  const period: StatementPeriod = periodM
    ? { from: periodM[1], to: periodM[2] }
    : { from: "", to: "" };

  const stocks = parseCDSLStocks(lines);
  const funds = parseCDSLFunds(text);

  const stockValue = stocks.reduce((s, h) => s + h.value, 0);
  const grandM =
    text.match(/Grand Total\s*([\d,]+\.\d{2})/i) ??
    text.match(/PORTFOLIO VALUE[\s\S]{0,40}?`?\s*([\d,]+\.\d{2})/i);
  const grandTotal = grandM ? parseNum(grandM[1]) ?? stockValue : stockValue;
  const fundValue = Math.max(0, grandTotal - stockValue);

  return {
    source,
    investor: { name, email, pan },
    period,
    stocks,
    funds,
    totals: { stockValue, fundValue, grandTotal },
  };
}

// ── CAMS / KFintech mutual-fund CAS parser ─────────────────────────────────
// A CAMS CAS lists each scheme's transaction history, then a footer with NAV,
// market value, closing units and cost. A PORTFOLIO SUMMARY at the top gives
// per-AMC and grand totals.

function cleanCamsName(s: string): string {
  return s
    .replace(/\s*\((?:Non-)?Demat\)/gi, "")
    .replace(/\s*\(formerly[^)]*\)/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parseCAMSSummary(text: string): {
  amcNames: Set<string>;
  totalMarket: number;
} {
  const amcNames = new Set<string>();
  let totalMarket = 0;
  const start = text.search(/PORTFOLIO SUMMARY/i);
  if (start >= 0) {
    for (const line of text.slice(start, start + 2500).split("\n")) {
      const t = line.trim();
      const tot = t.match(/^Total([\d,]+\.\d{2})([\d,]+\.\d{2})$/);
      if (tot) {
        totalMarket = parseNum(tot[2]) ?? 0;
        break;
      }
      const m = t.match(/^(.+?[A-Za-z])[\d,]+\.\d{2}[\d,]+\.\d{2}$/);
      if (m) amcNames.add(m[1].trim());
    }
  }
  return { amcNames, totalMarket };
}

export function parseCAMS(rawText: string): Portfolio {
  const text = rawText.replace(/\r\n?/g, "\n");
  const lines = text.split("\n");
  const { amcNames, totalMarket } = parseCAMSSummary(text);

  const email =
    text.match(/Email\s*Id:\s*([\w.+-]+@[\w.-]+)/i)?.[1] ?? "";
  const name =
    text.match(/Email\s*Id:[^\n]*\n\s*([A-Z][A-Z .]{3,})/)?.[1]?.trim() ?? "";
  const pan = text.match(/PAN:\s*([A-Z]{5}\d{4}[A-Z])/)?.[1] ?? "";
  const periodM = text.match(
    /(\d{1,2}-\w{3}-\d{4})\s+To\s+(\d{1,2}-\w{3}-\d{4})/i
  );
  const period: StatementPeriod = periodM
    ? { from: periodM[1], to: periodM[2] }
    : { from: "", to: "" };

  // Locate each scheme header line and the AMC it belongs to.
  const headers: { idx: number; name: string; isin: string; amc: string }[] =
    [];
  let currentAMC = "";
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (amcNames.has(t)) {
      currentAMC = t;
      continue;
    }
    const h = t.match(
      /^[A-Za-z0-9]{1,8}-(.+?)\s*-\s*ISIN:\s*([A-Z]{3}[A-Z0-9]{9})/
    );
    if (h) {
      headers.push({
        idx: i,
        name: cleanCamsName(h[1]),
        isin: h[2],
        amc: currentAMC,
      });
    }
  }

  const funds: FundHolding[] = [];
  for (let h = 0; h < headers.length; h++) {
    const endI = h + 1 < headers.length ? headers[h + 1].idx : lines.length;
    const chunk = lines.slice(headers[h].idx, endI).join("\n");
    const folio =
      chunk.match(/Folio No:\s*([0-9/ ]+)/)?.[1]?.replace(/\s+/g, "") ?? "";
    const cub = chunk.match(
      /Closing Unit Balance:\s*([\d,]+\.\d+)\s*Total Cost Value:\s*([\d,]+\.\d+)/i
    );
    const mv = chunk.match(
      /Market Value on [^:\n]+:\s*INR\s*([\d,]+\.\d+)/i
    );
    funds.push({
      isin: headers[h].isin,
      scheme: headers[h].name,
      amc: headers[h].amc,
      folio,
      units: cub ? parseNum(cub[1]) ?? 0 : 0,
      value: mv ? parseNum(mv[1]) : null,
      cost: cub ? parseNum(cub[2]) : null,
    });
  }

  const fundValue =
    totalMarket || funds.reduce((s, f) => s + (f.value ?? 0), 0);

  return {
    source: "CAMS",
    investor: { name, email, pan },
    period,
    stocks: [],
    funds,
    totals: { stockValue: 0, fundValue, grandTotal: fundValue },
  };
}

// ── CAMS transaction history ───────────────────────────────────────────────
// Each scheme block in a CAMS CAS lists a running unit balance after every
// transaction. Units transacted is derived from the balance delta — the
// inline amount/price/units columns are concatenated and ambiguous to split.

const CAMS_MONTHS: Record<string, string> = {
  jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
  jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
};

function camsDateToISO(s: string): string | null {
  const m = s.match(/^(\d{1,2})-(\w{3})-(\d{4})$/);
  if (!m) return null;
  const mm = CAMS_MONTHS[m[2].toLowerCase()];
  return mm ? `${m[3]}-${mm}-${m[1].padStart(2, "0")}` : null;
}

function camsTxnType(desc: string): string {
  const s = desc.toLowerCase();
  if (s.includes("switch") && s.includes("out")) return "SWITCH_OUT";
  if (s.includes("switch") && s.includes("in")) return "SWITCH_IN";
  if (s.includes("redempt") || s.includes("redeem")) return "REDEMPTION";
  if (s.includes("idcw") || s.includes("dividend")) return "IDCW";
  if (s.includes("sip") || s.includes("systematic")) return "SIP";
  if (s.includes("purchase") || s.includes("invest")) return "PURCHASE";
  return "OTHER";
}

function isCamsChrome(line: string): boolean {
  return (
    line === "" ||
    /^CAMSCASWS|^Consolidated Account Statement|^Page \d+ of|^Date\s*Amount|^\(INR\)|^Balance$/i.test(
      line
    ) ||
    /^\d{1,2}-\w{3}-\d{4}\s+To\s+\d{1,2}-\w{3}-\d{4}$/i.test(line)
  );
}

export function extractCAMSTransactions(rawText: string): PortfolioTransaction[] {
  const lines = rawText
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trim());
  const txns: PortfolioTransaction[] = [];
  let scheme = "";
  let isin = "";
  let folio = "";
  let balance = 0;

  for (let i = 0; i < lines.length; i++) {
    const t = lines[i];

    const h = t.match(
      /^[A-Za-z0-9]{1,8}-(.+?)\s*-\s*ISIN:\s*([A-Z]{3}[A-Z0-9]{9})/
    );
    if (h) {
      scheme = cleanCamsName(h[1]);
      isin = h[2];
      continue;
    }
    const fM = t.match(/Folio No:\s*([0-9/ ]+)/);
    if (fM) {
      folio = fM[1].replace(/\s+/g, "");
      continue;
    }
    const ob = t.match(/Opening Unit Balance:\s*\(?([\d,]+\.\d+)\)?/i);
    if (ob) {
      balance = parseNum(ob[1]) ?? 0;
      continue;
    }

    // A transaction starts with a date; a bare date is just an event note.
    const dM = t.match(/^(\d{1,2}-\w{3}-\d{4})(.*)$/);
    if (!dM || !isin) continue;
    const iso = camsDateToISO(dM[1]);
    if (!iso) continue;

    const rest = dM[2].trim();
    const aM = rest.match(/^\(?([\d,]+\.\d{2})\)?/);
    if (!aM) continue; // event note — no money moved
    const amount = (parseNum(aM[1]) ?? 0) * (rest.startsWith("(") ? -1 : 1);

    const desc = (lines[i + 1] ?? "").replace(/\s+/g, " ").trim();

    // The running balance is the next bare 3-decimal number; if the next
    // thing is another date the entry was a charge (e.g. stamp duty) — skip.
    let j = i + 2;
    while (j < lines.length && isCamsChrome(lines[j])) j++;
    const bM =
      j < lines.length ? lines[j].match(/^\(?([\d,]+\.\d{3})\)?$/) : null;
    if (!bM) continue;

    const newBalance = parseNum(bM[1]) ?? balance;
    const units = Number((newBalance - balance).toFixed(3));
    balance = newBalance;
    txns.push({
      date: iso,
      isin,
      scheme,
      ref: folio,
      type: camsTxnType(desc),
      description: desc,
      amount,
      units,
      source: "CAMS",
    });
    i = j;
  }
  return txns;
}

// Detect the statement type and parse accordingly.
export function parsePortfolio(rawText: string): Portfolio {
  const isDepository =
    /central depository services|national securities depository/i.test(
      rawText
    ) && /HOLDING STATEMENT/i.test(rawText);
  const portfolio = isDepository
    ? parseCDSL(rawText)
    : parseCAMS(rawText);
  portfolio.transactions = isDepository
    ? []
    : extractCAMSTransactions(rawText);
  return portfolio;
}

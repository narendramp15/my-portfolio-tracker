import pdfParse from "pdf-parse/lib/pdf-parse.js";
import { parsePortfolio } from "@/lib/cas-parser";
import { mergePortfolio, getStoredPortfolio } from "@/lib/db";

export const runtime = "nodejs";

// pdf.js raises a PasswordException when a PDF is encrypted. code 1 = a
// password is required, code 2 = the supplied password was wrong.
function passwordErrorCode(err: unknown): 1 | 2 | null {
  if (!err || typeof err !== "object") return null;
  const e = err as { name?: string; code?: number; message?: string };
  if (e.name === "PasswordException") {
    return e.code === 2 ? 2 : 1;
  }
  if (typeof e.message === "string" && /password/i.test(e.message)) {
    return /incorrect|invalid|wrong/i.test(e.message) ? 2 : 1;
  }
  return null;
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const passwordField = formData.get("password");
    const password =
      typeof passwordField === "string" && passwordField.length > 0
        ? passwordField
        : undefined;

    if (!file || typeof file === "string") {
      return Response.json({ error: "No PDF file provided" }, { status: 400 });
    }

    if (!file.name.toLowerCase().endsWith(".pdf")) {
      return Response.json(
        { error: "Only PDF files are supported" },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    let data;
    try {
      data = await pdfParse({ data: buffer, password });
    } catch (err) {
      const code = passwordErrorCode(err);
      if (code) {
        return Response.json(
          {
            error:
              code === 2
                ? "Incorrect password — please try again."
                : "This PDF is password-protected. Enter the password to continue.",
            needsPassword: true,
          },
          { status: 401 }
        );
      }
      throw err;
    }

    const rawText = data.text;

    if (!rawText || rawText.trim().length < 100) {
      return Response.json(
        {
          error:
            "Could not extract text from PDF — it may be scanned/image-based",
        },
        { status: 422 }
      );
    }

    const portfolio = parsePortfolio(rawText);

    if (portfolio.stocks.length === 0 && portfolio.funds.length === 0) {
      return Response.json(
        {
          error:
            "No holdings found in this statement. Supported: CDSL/NSDL CAS and CAMS/KFintech CAS.",
        },
        { status: 422 }
      );
    }

    // Merge into the stored portfolio (upsert — no duplicates) and return the
    // full accumulated state, not just this file's holdings.
    mergePortfolio(portfolio);
    return Response.json({ portfolio: getStoredPortfolio() });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return Response.json(
      { error: `Parse failed: ${message}` },
      { status: 500 }
    );
  }
}

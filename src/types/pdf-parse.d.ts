declare module "pdf-parse/lib/pdf-parse.js" {
  interface PdfParseResult {
    text: string;
    numpages: number;
    numrender: number;
    info: unknown;
    metadata: unknown;
    version: string;
  }
  // pdf-parse forwards its first argument straight to pdf.js getDocument,
  // so a { data, password } source object is accepted alongside a raw Buffer.
  function pdfParse(
    src: Buffer | { data: Buffer; password?: string },
    options?: unknown
  ): Promise<PdfParseResult>;
  export default pdfParse;
}

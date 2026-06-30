// pdf-parse ships no type declarations for its internal lib entry point. We import
// 'pdf-parse/lib/pdf-parse.js' directly (not the package index) because index.js has a
// debug harness that reads a local test PDF at module load and breaks under bundlers.
declare module 'pdf-parse/lib/pdf-parse.js' {
  interface PdfParseResult {
    text: string;
    numpages: number;
    numrender: number;
    info: unknown;
    metadata: unknown;
    version: string;
  }
  function pdfParse(dataBuffer: Buffer | Uint8Array, options?: unknown): Promise<PdfParseResult>;
  export default pdfParse;
}

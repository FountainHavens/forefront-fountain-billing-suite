/**
 * Adapter around the user's existing browser-side PDF generator
 * (generator2.js, pdf-lib + fontkit). Drop the real file in at
 * /lib/generator2.js and replace the body of generateDocumentPdf() below
 * with a call into it -- this file defines the contract the /generate page
 * builds its form around, so update the shape here first if the real
 * generator's fields differ.
 */

export type Company = "forefront" | "fountain";
export type DocType = "invoice" | "receipt";
export type Currency = "NGN" | "USD";

export interface LineItem {
  description: string;
  amount: number;
}

export interface DocumentFields {
  company: Company;
  docType: DocType;
  number: string;
  customerName: string;
  customerId?: string;
  invoiceRef?: string;
  date: string;
  currency: Currency;
  items: LineItem[];
  amount: number;
  amountWords?: string;
  paymentMethod?: string;
  bankName?: string;
  accountName?: string;
  accountNumber?: string;
  relationshipManager?: string;
  signatureName?: string;
  signatureImage?: string;
}

export interface GeneratedDocument {
  bytes: Uint8Array;
  filename: string;
}

export async function generateDocumentPdf(
  _fields: DocumentFields
): Promise<GeneratedDocument> {
  // TODO: replace with the real generator2.js call once it's dropped into /lib.
  // Example, once generator2.js exports something like `buildPdf(fields)`:
  //
  //   const { buildPdf } = await import("./generator2.js");
  //   const bytes = await buildPdf(fields);
  //   return { bytes, filename: `${fields.company}-${fields.docType}-${fields.number}.pdf` };

  throw new Error(
    "generator2.js is not wired up yet. Drop your generator into /lib/generator2.js " +
      "and update generateDocumentPdf() in lib/generator2.ts to call it."
  );
}

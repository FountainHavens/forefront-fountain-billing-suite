import type { PDFDocument, rgb, LineCapStyle } from "pdf-lib";
import type fontkit from "@pdf-lib/fontkit";

export interface GeneratorDeps {
  PDFDocument: typeof PDFDocument;
  rgb: typeof rgb;
  LineCapStyle: typeof LineCapStyle;
  fontkit: typeof fontkit;
}

export interface GeneratorAssets {
  ffHeaderInvoice: Uint8Array;
  ffHeaderReceipt: Uint8Array;
  ffFooter: Uint8Array;
  fhSidebar: Uint8Array;
  mvLogo: Uint8Array;
  fontReg: Uint8Array;
  fontBold: Uint8Array;
  fontItal: Uint8Array;
  fontPopBold: Uint8Array;
  fontPopMed: Uint8Array;
}

export interface BillingLineItem {
  description: string;
  /** Pre-formatted amount string, e.g. "12,345.00" -- the generator concatenates it as-is. */
  amount: string;
  /** Only rendered by Mayvees' layout, which has real Quantity/Price columns. */
  quantity?: number;
  /** Pre-formatted unit price string, e.g. "12,345.00". */
  unitPrice?: string;
}

export interface BillingBankDetails {
  name: string;
  accountName: string;
  accountNumber: string;
}

export interface BillingSignatureImage {
  bytes: Uint8Array;
  mime: string;
}

export interface BillingData {
  company: "forefront" | "fountain" | "mayvees";
  type: "invoice" | "receipt";
  number: string;
  date: string;
  customerId: string;
  customerCode: string;
  customerName: string;
  /** Only rendered by Mayvees' layout, which has a dedicated line for it. */
  customerPhone?: string;
  /** Only rendered by Mayvees' layout ("Client Address" line under Bill To). */
  customerAddress?: string;
  /** Only rendered by Mayvees' layout, directly above the client address. */
  projectName?: string;
  /** Only rendered on Mayvees invoices -- a real per-invoice due date. */
  dueDate?: string;
  /** Only rendered on Mayvees invoices, e.g. "Jan 2026 - Dec 2026". */
  billingPeriod?: string;
  invoiceRef: string;
  relationshipManager: string;
  paymentMethod: string;
  items: BillingLineItem[];
  currencySymbol: string;
  /** Pre-formatted total string, e.g. "12,345.00". */
  total: string;
  amountInWords: string;
  bank: BillingBankDetails;
  signatureName: string;
  signatureImage: BillingSignatureImage | null;
}

export function createBillingGenerator(
  deps: GeneratorDeps,
  assets: GeneratorAssets
): (data: BillingData) => Promise<Uint8Array>;

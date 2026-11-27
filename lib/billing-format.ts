/**
 * Ported verbatim (logic-wise) from the legacy prototype's inline script --
 * legacy/index.html, the numberToWords/amountToWords/fmt/BRANDS block.
 */

export const APP_NAME = "Forefront and Fountain Havens Billing Suite";

export type Currency = "NGN" | "USD" | "GBP" | "EUR" | "CAD" | "AED" | "GHS" | "ZAR" | "KES";

export const CURRENCIES: Record<Currency, { symbol: string; label: string; major: string; minor: string }> = {
  NGN: { symbol: "₦", label: "₦ — Nigerian Naira", major: "Naira", minor: "Kobo" },
  USD: { symbol: "$", label: "$ — US Dollar", major: "Dollars", minor: "Cents" },
  GBP: { symbol: "£", label: "£ — British Pound", major: "Pounds", minor: "Pence" },
  EUR: { symbol: "€", label: "€ — Euro", major: "Euros", minor: "Cents" },
  CAD: { symbol: "CA$", label: "CA$ — Canadian Dollar", major: "Dollars", minor: "Cents" },
  AED: { symbol: "AED", label: "AED — UAE Dirham", major: "Dirhams", minor: "Fils" },
  GHS: { symbol: "GH₵", label: "₵ — Ghanaian Cedi", major: "Cedis", minor: "Pesewas" },
  ZAR: { symbol: "R", label: "R — South African Rand", major: "Rand", minor: "Cents" },
  KES: { symbol: "KSh", label: "KSh — Kenyan Shilling", major: "Shillings", minor: "Cents" },
};

export const CURRENCY_CODES = Object.keys(CURRENCIES) as Currency[];

export const CURRENCY_SYMBOLS: Record<Currency, string> = Object.fromEntries(
  CURRENCY_CODES.map((code) => [code, CURRENCIES[code].symbol])
) as Record<Currency, string>;

export const BRANDS: Record<
  "forefront" | "fountain" | "mayvees",
  {
    name: string;
    file: string;
    account: string;
    initials: string;
    deep: string;
    accent: string;
    accent2: string;
    soft: string;
  }
> = {
  forefront: {
    name: "Forefront Development",
    file: "Forefront",
    account: "Forefront Development Ltd",
    initials: "FD",
    deep: "#101b3d",
    accent: "#1fa14d",
    accent2: "#178040",
    soft: "rgba(31, 161, 77, 0.13)",
  },
  fountain: {
    name: "Fountain Havens",
    file: "FountainHavens",
    account: "Fountain Havens Ltd",
    initials: "FH",
    deep: "#0a0a52",
    accent: "#c6952a",
    accent2: "#a87f1e",
    soft: "rgba(198, 149, 42, 0.15)",
  },
  mayvees: {
    name: "Mayvees",
    file: "Mayvees",
    account: "Mayvees Facility Management Company",
    initials: "MV",
    deep: "#2e0e5c",
    accent: "#6e19eb",
    accent2: "#57139c",
    soft: "rgba(110, 25, 235, 0.13)",
  },
};

export type Company = keyof typeof BRANDS;
export const COMPANY_LIST = Object.keys(BRANDS) as Company[];

const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
  "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen",
  "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const SCALE = ["", " Thousand", " Million", " Billion", " Trillion"];

function threeWords(n: number): string {
  let out = "";
  if (n >= 100) {
    out = ONES[Math.floor(n / 100)] + " Hundred";
    n %= 100;
    if (n) out += " and ";
  }
  if (n >= 20) {
    out += TENS[Math.floor(n / 10)];
    if (n % 10) out += "-" + ONES[n % 10];
  } else if (n > 0) {
    out += ONES[n];
  }
  return out;
}

function numberToWords(n: number): string {
  if (n === 0) return "Zero";
  const g: number[] = [];
  while (n > 0) {
    g.push(n % 1000);
    n = Math.floor(n / 1000);
  }
  const parts: string[] = [];
  for (let i = g.length - 1; i >= 0; i--) {
    if (g[i]) parts.push(threeWords(g[i]) + SCALE[i]);
  }
  return parts.join(", ");
}

export function amountToWords(amount: number, currency: Currency): string {
  const major = Math.floor(amount);
  const minor = Math.round((amount - major) * 100);
  const c = CURRENCIES[currency];
  let s = numberToWords(major) + " " + c.major;
  if (minor) s += ", " + numberToWords(minor) + " " + c.minor;
  return s + " Only";
}

export function fmt(n: number): string {
  return n.toLocaleString("en-NG", { maximumFractionDigits: 2 });
}

export function sanitizeName(s: string): string {
  return (s || "").trim().replace(/[^\w\s-]/g, "").replace(/\s+/g, "_") || "Customer";
}

/**
 * Mayvees unit numbers follow "{ProjectCode}-{number}" by convention (e.g.
 * TRT-016), but nothing enforces it -- the project a unit is filed under is
 * picked separately from the unit number itself. This is a soft check, not
 * a block: it flags when the two don't line up so a mismatched project
 * pick doesn't go unnoticed, without stopping a genuine exception.
 */
export function unitProjectPrefixMismatch(unitCode: string, projectPrefix: string): boolean {
  const codePrefix = unitCode.split("-")[0]?.trim().toUpperCase();
  const projPrefix = projectPrefix.trim().toUpperCase();
  return !!codePrefix && !!projPrefix && codePrefix !== projPrefix;
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function todayLabel(): string {
  const d = new Date();
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

/** Today's date as YYYY-MM-DD, the format a native <input type="date"> needs. */
export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Converts a YYYY-MM-DD date-input value to the "Month D, YYYY" label printed on documents. */
export function formatDateLabel(iso: string): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Converts any ISO date/timestamp to the "01 Jan 2026" label used on statements. */
export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${String(d.getDate()).padStart(2, "0")} ${SHORT_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function documentFilename(params: {
  company: Company;
  type: "invoice" | "receipt" | "statement";
  customerName: string;
  number: string;
}): string {
  const t = params.type === "receipt" ? "Receipt" : params.type === "statement" ? "Statement" : "Invoice";
  // Real document numbers now look like "FH/INV/2026/001" -- "/" isn't safe
  // in a filename (or a Storage object path segment), so swap it for "-"
  // here only; the number printed on the actual document is untouched.
  const safeNumber = params.number.replace(/\//g, "-");
  return (
    BRANDS[params.company].file +
    "_" +
    t +
    "_" +
    sanitizeName(params.customerName) +
    (safeNumber ? "_" + safeNumber : "") +
    ".pdf"
  );
}

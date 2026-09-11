import { PDFDocument, rgb, LineCapStyle } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createBillingGenerator } from "../../lib/generator2.js";
import { assert } from "./support.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GOLDEN_PATH = path.join(__dirname, "golden-hashes.json");

const ASSET_FILES = {
  ffHeaderInvoice: "ffHeaderInvoice.png",
  ffHeaderReceipt: "ffHeaderReceipt.png",
  ffFooter: "ffFooter.png",
  fhSidebar: "fhSidebar.png",
  mvLogo: "mvLogo.png",
  fontReg: "fontReg.ttf",
  fontBold: "fontBold.ttf",
  fontItal: "fontItal.ttf",
  fontPopBold: "fontPopBold.ttf",
  fontPopMed: "fontPopMed.ttf",
};

// A fixed, made-up fixture -- never a real customer/invoice -- so the hash
// only ever changes when the generator's actual output changes.
const FIXTURE = {
  number: "REGRESSION/TEST/000",
  date: "January 1, 2026",
  customerId: "REGR-CUS-000",
  customerCode: "REGR-UNIT-000",
  customerName: "Regression Fixture Customer",
  invoiceRef: "",
  relationshipManager: "Regression Fixture RM",
  paymentMethod: "Bank Transfer",
  items: [{ description: "Fixture line item", amount: "1,000,000.00" }],
  currencySymbol: "₦",
  total: "1,000,000.00",
  amountInWords: "One Million Naira Only",
  bank: { name: "Fixture Bank", accountName: "Fixture Account", accountNumber: "0000000000" },
  signatureName: "Regression Signer",
  signatureImage: null,
};

async function fetchBytes(baseUrl, filename) {
  const res = await fetch(`${baseUrl}/generator-assets/${filename}`);
  if (!res.ok) throw new Error(`Failed to load generator asset ${filename}: ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

/**
 * generator2.js's output is otherwise perfectly deterministic, but pdf-lib
 * stamps a wall-clock CreationDate/ModDate (second precision) into every
 * PDF's Info dictionary regardless of content -- confirmed by generating
 * the same document twice a second apart and diffing. Re-saving through a
 * fixed date/producer here (not in generator2.js, which stays untouched)
 * strips that one non-deterministic field so the hash reflects only real
 * content changes.
 */
async function normalize(bytes) {
  const doc = await PDFDocument.load(bytes);
  const epoch = new Date(0);
  doc.setCreationDate(epoch);
  doc.setModificationDate(epoch);
  doc.setProducer("regression");
  doc.setCreator("regression");
  return doc.save();
}

/**
 * Renders all 6 real templates (forefront/fountain/mayvees x invoice/receipt) from a
 * fixed fixture and hashes the bytes, comparing against a committed
 * baseline. Guards lib/generator2.js -- the one file that's off-limits to
 * casual edits -- against silent, unintended visual regressions. A
 * deliberate design change is expected to change these hashes; rerun with
 * --update-golden and commit the new golden-hashes.json alongside the
 * generator2.js change.
 */
export async function runPdfStabilityChecks(reporter, { baseUrl, updateGolden }) {
  const assets = {};
  for (const [key, filename] of Object.entries(ASSET_FILES)) {
    assets[key] = await fetchBytes(baseUrl, filename);
  }

  const generate = createBillingGenerator({ PDFDocument, rgb, LineCapStyle, fontkit }, assets);
  const golden = fs.existsSync(GOLDEN_PATH) ? JSON.parse(fs.readFileSync(GOLDEN_PATH, "utf8")) : {};
  const fresh = {};

  for (const company of ["forefront", "fountain", "mayvees"]) {
    for (const type of ["invoice", "receipt"]) {
      const key = `${company}-${type}`;
      await reporter.check(`PDF byte-stability: ${key}`, async () => {
        const bytes = await normalize(await generate({ ...FIXTURE, company, type }));
        fresh[key] = crypto.createHash("sha256").update(bytes).digest("hex");
        if (updateGolden || !(key in golden)) return; // establishing or intentionally updating the baseline
        assert(
          fresh[key] === golden[key],
          `output changed for ${key} -- if this is an intentional generator2.js change, rerun with --update-golden`
        );
      });
    }
  }

  if (updateGolden || Object.keys(golden).length === 0) {
    fs.writeFileSync(GOLDEN_PATH, JSON.stringify(fresh, null, 2) + "\n");
    console.log(`  (golden hashes ${updateGolden ? "updated" : "established"} at ${path.relative(process.cwd(), GOLDEN_PATH)})`);
  }
}

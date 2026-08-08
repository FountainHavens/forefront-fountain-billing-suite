"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { generateDocumentPdf } from "@/lib/generate-document";
import {
  amountToWords,
  APP_NAME,
  BRANDS,
  CURRENCIES,
  CURRENCY_CODES,
  CURRENCY_SYMBOLS,
  documentFilename,
  fmt,
  suggestNumber,
  todayLabel,
  type Currency,
} from "@/lib/billing-format";
import type { BillingLineItem } from "@/lib/generator2";
import Masthead from "@/components/Masthead";
import { DownloadIcon } from "@/components/icons";

type Company = "forefront" | "fountain";
type DocType = "invoice" | "receipt";

interface ItemRow {
  description: string;
  rawAmount: string;
}

function maxItemsFor(type: DocType): number {
  return type === "receipt" ? 2 : 3;
}

function parseAmount(raw: string): number {
  return parseFloat(raw.replace(/[^\d.]/g, "")) || 0;
}

function resizeItems(items: ItemRow[], size: number): ItemRow[] {
  const next = items.slice(0, size);
  while (next.length < size) next.push({ description: "", rawAmount: "" });
  return next;
}

function downloadBlob(bytes: Uint8Array, filename: string) {
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function GenerateForm() {
  const [company, setCompany] = useState<Company>("forefront");
  const [docType, setDocType] = useState<DocType>("invoice");
  const [number, setNumber] = useState(() => suggestNumber("forefront", "invoice"));
  const [numberAuto, setNumberAuto] = useState(true);
  const [date, setDate] = useState(() => todayLabel());
  const [customerId, setCustomerId] = useState("");
  const [customerCode, setCustomerCode] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [invoiceRef, setInvoiceRef] = useState("");
  const [relationshipManager, setRelationshipManager] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("Bank Transfer");
  const [currency, setCurrency] = useState<Currency>("NGN");
  const [items, setItems] = useState<ItemRow[]>(() => resizeItems([], maxItemsFor("invoice")));
  const [bankName, setBankName] = useState("");
  const [accountName, setAccountName] = useState(BRANDS.forefront.account);
  const [accountNumber, setAccountNumber] = useState("");
  const [signatureName, setSignatureName] = useState("");
  const [signatureFile, setSignatureFile] = useState<File | null>(null);
  const [amountWords, setAmountWords] = useState("");
  const [wordsTouched, setWordsTouched] = useState(false);

  const [status, setStatus] = useState<"idle" | "generating" | "error" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const customerNameRef = useRef<HTMLInputElement>(null);

  const isReceipt = docType === "receipt";
  const total = useMemo(
    () => items.reduce((sum, it) => sum + parseAmount(it.rawAmount), 0),
    [items]
  );
  const currencySymbol = CURRENCY_SYMBOLS[currency];
  const totalLabel = isReceipt ? "Total Paid" : "Total Due";
  const numberLabel = isReceipt ? "Receipt No." : "Invoice No.";
  const filename = documentFilename({ company, type: docType, customerName, number });

  // resize item rows when doc type changes (receipt = 2 rows, invoice = 3), preserving content
  useEffect(() => {
    setItems((prev) => resizeItems(prev, maxItemsFor(docType)));
  }, [docType]);

  // auto-suggest a document number until the staff member edits it manually
  useEffect(() => {
    if (numberAuto) setNumber(suggestNumber(company, docType));
  }, [company, docType, numberAuto]);

  // default the account name to the selected brand's, unless staff typed something else
  useEffect(() => {
    setAccountName((prev) =>
      prev === "" || prev === BRANDS.forefront.account || prev === BRANDS.fountain.account
        ? BRANDS[company].account
        : prev
    );
  }, [company]);

  // amount-in-words auto-fills from the total until the staff edits it manually
  useEffect(() => {
    if (!wordsTouched) setAmountWords(total ? amountToWords(total, currency) : "");
  }, [total, currency, wordsTouched]);

  function updateItem(index: number, patch: Partial<ItemRow>) {
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!customerName.trim()) {
      setError("Enter the customer's name to generate the document.");
      customerNameRef.current?.focus();
      return;
    }
    if (!items.some((it) => parseAmount(it.rawAmount) > 0)) {
      setError("Add at least one line item with an amount.");
      return;
    }

    setStatus("generating");
    try {
      const billingItems: BillingLineItem[] = items.map((it) => {
        const num = parseAmount(it.rawAmount);
        return { description: it.description, amount: num ? fmt(num) : "" };
      });

      let signatureImage: { bytes: Uint8Array; mime: string } | null = null;
      if (signatureFile) {
        signatureImage = {
          bytes: new Uint8Array(await signatureFile.arrayBuffer()),
          mime: signatureFile.type,
        };
      }

      const { bytes, filename: outName } = await generateDocumentPdf({
        company,
        type: docType,
        number: number.trim(),
        date: date.trim(),
        customerId: customerId.trim(),
        customerCode: customerCode.trim(),
        customerName: customerName.trim(),
        invoiceRef: invoiceRef.trim(),
        relationshipManager: relationshipManager.trim(),
        paymentMethod,
        items: billingItems,
        currencySymbol,
        total: fmt(total),
        amountInWords: amountWords.trim(),
        bank: { name: bankName.trim(), accountName: accountName.trim(), accountNumber: accountNumber.trim() },
        signatureName: signatureName.trim(),
        signatureImage,
      });
      downloadBlob(bytes, outName);

      const res = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company,
          doc_type: docType,
          number: number.trim(),
          customer: customerName.trim(),
          amount: total,
          currency,
        }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "Document generated, but logging it failed.");
      }

      setStatus("done");
    } catch (err) {
      setStatus("error");
      setError(err instanceof Error ? err.message : "Something went wrong.");
    }
  }

  return (
    <div className={`theme ${company === "fountain" ? "fh" : ""}`}>
      <Masthead
        title={APP_NAME}
        subtitle={`${BRANDS[company].name} · enter the details, download the branded PDF.`}
      />
      <main className="wrap">
        <section>
          <form onSubmit={handleSubmit}>
            <div className="co-row" role="group" aria-label="Company">
              <button
                type="button"
                className="co"
                aria-pressed={company === "forefront"}
                onClick={() => setCompany("forefront")}
              >
                <span className="plate plate-ff">
                  <span className="pw">FOREFRONT</span>
                </span>
                <span className="co-foot">
                  <span className="co-name">Forefront Development</span>
                  <span className="co-tick" />
                </span>
              </button>
              <button
                type="button"
                className="co"
                aria-pressed={company === "fountain"}
                onClick={() => setCompany("fountain")}
              >
                <span className="plate plate-fh">
                  <span className="pw">FOUNTAIN HAVENS</span>
                  <span className="pr" />
                </span>
                <span className="co-foot">
                  <span className="co-name">Fountain Havens</span>
                  <span className="co-tick" />
                </span>
              </button>
            </div>

            <div className="seg" role="group" aria-label="Document type">
              <button type="button" aria-pressed={!isReceipt} onClick={() => setDocType("invoice")}>
                Invoice
                <span className="seg-sub">Request payment</span>
              </button>
              <button type="button" aria-pressed={isReceipt} onClick={() => setDocType("receipt")}>
                Receipt
                <span className="seg-sub">Confirm payment</span>
              </button>
            </div>

            <div className="panel">
              <div className="panel-h">
                <span className="n">01</span>
                <h2>Document details</h2>
              </div>
              <div className="grid2">
                <div className="field">
                  <label htmlFor="number">{numberLabel}</label>
                  <input
                    id="number"
                    value={number}
                    onChange={(e) => {
                      setNumber(e.target.value);
                      setNumberAuto(false);
                    }}
                  />
                </div>
                <div className="field">
                  <label htmlFor="date">Date</label>
                  <input id="date" value={date} onChange={(e) => setDate(e.target.value)} />
                </div>
              </div>
            </div>

            <div className="panel">
              <div className="panel-h">
                <span className="n">02</span>
                <h2>Customer</h2>
              </div>
              <div className="grid2">
                <div className="field">
                  <label htmlFor="customerId">Customer ID</label>
                  <input
                    id="customerId"
                    placeholder="CUS-00000"
                    value={customerId}
                    onChange={(e) => setCustomerId(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="customerCode">Customer code</label>
                  <input
                    id="customerCode"
                    value={customerCode}
                    onChange={(e) => setCustomerCode(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="customerName">Customer&apos;s name</label>
                  <input
                    id="customerName"
                    ref={customerNameRef}
                    placeholder="Full name"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                  />
                </div>
              </div>
            </div>

            {isReceipt && (
              <div className="panel">
                <div className="panel-h">
                  <span className="n">—</span>
                  <h2>Payment reference</h2>
                </div>
                <div className="grid2">
                  <div className="field">
                    <label htmlFor="invoiceRef">Invoice reference no.</label>
                    <input id="invoiceRef" value={invoiceRef} onChange={(e) => setInvoiceRef(e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="relationshipManager">Relationship manager</label>
                    <input
                      id="relationshipManager"
                      value={relationshipManager}
                      onChange={(e) => setRelationshipManager(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="paymentMethod">Payment method</label>
                    <select
                      id="paymentMethod"
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                    >
                      <option>Bank Transfer</option>
                      <option>Cash</option>
                      <option>POS</option>
                      <option>Card Payment</option>
                      <option>Cheque</option>
                      <option>Online Transfer</option>
                      <option>USSD</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            <div className="panel">
              <div className="panel-h">
                <span className="n">03</span>
                <h2>Line items</h2>
              </div>
              <div className="grid2" style={{ marginBottom: 12 }}>
                <div className="field">
                  <label htmlFor="currency">Currency</label>
                  <select id="currency" value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>
                    {CURRENCY_CODES.map((code) => (
                      <option key={code} value={code}>
                        {CURRENCIES[code].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                {items.map((it, i) => (
                  <div className="item-row" key={i}>
                    <div className="field">
                      <label>
                        Description {i + 1}
                        {i > 0 ? " (optional)" : ""}
                      </label>
                      <textarea
                        rows={2}
                        value={it.description}
                        onChange={(e) => updateItem(i, { description: e.target.value })}
                      />
                    </div>
                    <div className="field">
                      <label>Amount</label>
                      <input
                        inputMode="decimal"
                        placeholder="0.00"
                        value={it.rawAmount}
                        onChange={(e) => updateItem(i, { rawAmount: e.target.value })}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <p className="row-note">
                {isReceipt ? "Receipts" : "Invoices"} have space for {maxItemsFor(docType)} line items.
              </p>
              <div className="totalbar">
                <span>{totalLabel}</span>
                <span className="tv">
                  {currencySymbol} {fmt(total)}
                </span>
              </div>
              <div className="field" style={{ marginTop: 12 }}>
                <label htmlFor="amountWords">Amount in words</label>
                <input
                  id="amountWords"
                  value={amountWords}
                  onChange={(e) => {
                    setAmountWords(e.target.value);
                    setWordsTouched(e.target.value.trim() !== "");
                  }}
                />
                <p className="hint">Written automatically from the total — edit if you prefer different wording.</p>
              </div>
            </div>

            {!isReceipt && (
              <div className="panel">
                <div className="panel-h">
                  <span className="n">04</span>
                  <h2>Bank details</h2>
                </div>
                <div className="grid2">
                  <div className="field">
                    <label htmlFor="bankName">Bank name</label>
                    <input id="bankName" value={bankName} onChange={(e) => setBankName(e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="accountName">Account name</label>
                    <input id="accountName" value={accountName} onChange={(e) => setAccountName(e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="accountNumber">Account number</label>
                    <input
                      id="accountNumber"
                      inputMode="numeric"
                      value={accountNumber}
                      onChange={(e) => setAccountNumber(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="panel">
              <div className="panel-h">
                <span className="n">05</span>
                <h2>Authorized signature</h2>
              </div>
              <div className="grid2">
                <div className="field">
                  <label htmlFor="signatureName">Typed name</label>
                  <input
                    id="signatureName"
                    placeholder="e.g. C. Umeh"
                    value={signatureName}
                    onChange={(e) => setSignatureName(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="signatureImage">Or signature image (PNG/JPG)</label>
                  <input
                    id="signatureImage"
                    type="file"
                    accept="image/png,image/jpeg"
                    onChange={(e) => setSignatureFile(e.target.files?.[0] || null)}
                  />
                  <p className="hint">If you add an image, it&apos;s used instead of the typed name.</p>
                </div>
              </div>
            </div>

            <button type="submit" className="btn-primary" disabled={status === "generating"}>
              {status === "generating" ? (
                "Preparing PDF…"
              ) : (
                <>
                  <DownloadIcon />
                  {isReceipt ? "Download receipt PDF" : "Download invoice PDF"}
                </>
              )}
            </button>
            {error && (
              <p className="err" style={{ display: "block" }}>
                {error}
              </p>
            )}
            {status === "done" && (
              <p className="ok" style={{ display: "block" }}>
                Document generated and logged.
              </p>
            )}
          </form>
        </section>

        <aside className="stub">
          <p className="stub-cap">Live preview</p>
          <div className={`stub-doc ${company === "fountain" ? "fountain" : ""}`} aria-live="polite">
            <div className="stub-head">
              <span className="brand">{BRANDS[company].name.toUpperCase()}</span>
              <span className="doctype">{isReceipt ? "RECEIPT" : "INVOICE"}</span>
            </div>
            <div className="stub-body">
              <dl>
                <dt>{numberLabel}</dt>
                <dd>{number.trim() || "—"}</dd>
                <dt>Date</dt>
                <dd>{date.trim() || "—"}</dd>
                <dt>Customer</dt>
                <dd>{customerName.trim() || "—"}</dd>
              </dl>
              <div className="stub-total">
                <span>{totalLabel}</span>
                <span>
                  {currencySymbol} {fmt(total)}
                </span>
              </div>
            </div>
            <div className="stub-file">{filename}</div>
          </div>
        </aside>
      </main>
    </div>
  );
}

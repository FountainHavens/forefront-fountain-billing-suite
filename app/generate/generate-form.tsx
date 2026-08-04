"use client";

import { useEffect, useMemo, useState } from "react";
import { generateDocumentPdf } from "@/lib/generate-document";
import { amountToWords, CURRENCY_SYMBOLS, fmt } from "@/lib/billing-format";
import type { BillingLineItem } from "@/lib/generator2";

type Company = "forefront" | "fountain";
type DocType = "invoice" | "receipt";
type Currency = "NGN" | "USD";

interface FormItem {
  description: string;
  amount: number;
}

const COMPANIES: { value: Company; label: string }[] = [
  { value: "forefront", label: "Forefront Development Ltd" },
  { value: "fountain", label: "Fountain Havens Ltd" },
];

function maxItemsFor(type: DocType): number {
  return type === "receipt" ? 2 : 3;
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
  const [number, setNumber] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [invoiceRef, setInvoiceRef] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [currency, setCurrency] = useState<Currency>("NGN");
  const [items, setItems] = useState<FormItem[]>([{ description: "", amount: 0 }]);
  const [paymentMethod, setPaymentMethod] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountName, setAccountName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [relationshipManager, setRelationshipManager] = useState("");
  const [signatureName, setSignatureName] = useState("");
  const [signatureFile, setSignatureFile] = useState<File | null>(null);
  const [amountWords, setAmountWords] = useState("");
  const [wordsTouched, setWordsTouched] = useState(false);

  const [status, setStatus] = useState<"idle" | "generating" | "error" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  const total = useMemo(
    () => items.reduce((sum, item) => sum + (Number.isFinite(item.amount) ? item.amount : 0), 0),
    [items]
  );

  useEffect(() => {
    if (!wordsTouched) {
      setAmountWords(total ? amountToWords(total, currency) : "");
    }
  }, [total, currency, wordsTouched]);

  useEffect(() => {
    const max = maxItemsFor(docType);
    setItems((prev) => (prev.length > max ? prev.slice(0, max) : prev));
  }, [docType]);

  function updateItem(index: number, patch: Partial<FormItem>) {
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }

  function addItem() {
    setItems((prev) => (prev.length < maxItemsFor(docType) ? [...prev, { description: "", amount: 0 }] : prev));
  }

  function removeItem(index: number) {
    setItems((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setStatus("generating");

    try {
      const billingItems: BillingLineItem[] = items
        .filter((item) => item.amount > 0)
        .map((item) => ({ description: item.description, amount: fmt(item.amount) }));

      let signatureImage: { bytes: Uint8Array; mime: string } | null = null;
      if (signatureFile) {
        signatureImage = {
          bytes: new Uint8Array(await signatureFile.arrayBuffer()),
          mime: signatureFile.type,
        };
      }

      const { bytes, filename } = await generateDocumentPdf({
        company,
        type: docType,
        number,
        date,
        customerId,
        customerName,
        invoiceRef,
        relationshipManager,
        paymentMethod,
        items: billingItems,
        currencySymbol: CURRENCY_SYMBOLS[currency],
        total: fmt(total),
        amountInWords: amountWords,
        bank: { name: bankName, accountName, accountNumber },
        signatureName,
        signatureImage,
      });
      downloadBlob(bytes, filename);

      const res = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company,
          doc_type: docType,
          number,
          customer: customerName,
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
    <form onSubmit={handleSubmit} className="mx-auto max-w-2xl space-y-8 p-6">
      <div>
        <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">
          Generate document
        </h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Every download is logged to the audit trail.
        </p>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-zinc-700 dark:text-zinc-300">Company</legend>
        <div className="flex gap-2">
          {COMPANIES.map((c) => (
            <button
              type="button"
              key={c.value}
              onClick={() => setCompany(c.value)}
              className={`rounded-md border px-3 py-2 text-sm ${
                company === c.value
                  ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
                  : "border-zinc-300 text-zinc-700 dark:border-zinc-700 dark:text-zinc-300"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-zinc-700 dark:text-zinc-300">Document type</legend>
        <div className="flex gap-2">
          {(["invoice", "receipt"] as DocType[]).map((t) => (
            <button
              type="button"
              key={t}
              onClick={() => setDocType(t)}
              className={`rounded-md border px-3 py-2 text-sm capitalize ${
                docType === t
                  ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
                  : "border-zinc-300 text-zinc-700 dark:border-zinc-700 dark:text-zinc-300"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-4">
        <Field label="Document number">
          <input
            required
            value={number}
            onChange={(e) => setNumber(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="Date">
          <input
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="Customer name">
          <input
            required
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="Customer ID (optional)">
          <input
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="Invoice reference (optional)">
          <input
            value={invoiceRef}
            onChange={(e) => setInvoiceRef(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="Currency">
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value as Currency)}
            className={inputClass}
          >
            <option value="NGN">NGN</option>
            <option value="USD">USD</option>
          </select>
        </Field>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-zinc-700 dark:text-zinc-300">Items</legend>
        <div className="space-y-2">
          {items.map((item, i) => (
            <div key={i} className="flex gap-2">
              <input
                placeholder="Description"
                value={item.description}
                onChange={(e) => updateItem(i, { description: e.target.value })}
                className={`${inputClass} flex-1`}
              />
              <input
                type="number"
                step="0.01"
                placeholder="Amount"
                value={item.amount || ""}
                onChange={(e) => updateItem(i, { amount: parseFloat(e.target.value) || 0 })}
                className={`${inputClass} w-32`}
              />
              <button
                type="button"
                onClick={() => removeItem(i)}
                disabled={items.length === 1}
                className="rounded-md border border-zinc-300 px-2 text-sm text-zinc-500 disabled:opacity-30 dark:border-zinc-700"
              >
                Remove
              </button>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={addItem}
          disabled={items.length >= maxItemsFor(docType)}
          className="text-sm font-medium text-zinc-700 underline disabled:opacity-30 dark:text-zinc-300"
        >
          + Add item
        </button>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          {docType === "receipt" ? "Receipts" : "Invoices"} have space for {maxItemsFor(docType)} line items on the PDF. Total: {CURRENCY_SYMBOLS[currency]} {fmt(total)}
        </p>
      </fieldset>

      <Field label="Amount in words">
        <input
          value={amountWords}
          onChange={(e) => {
            setAmountWords(e.target.value);
            setWordsTouched(e.target.value.trim() !== "");
          }}
          className={inputClass}
        />
      </Field>

      <details className="rounded-md border border-zinc-200 p-4 dark:border-zinc-800" open>
        <summary className="cursor-pointer text-sm font-medium text-zinc-700 dark:text-zinc-300">
          Payment / signature details
        </summary>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <Field label="Payment method">
            <input value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Bank name">
            <input value={bankName} onChange={(e) => setBankName(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Account name">
            <input value={accountName} onChange={(e) => setAccountName(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Account number">
            <input value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Relationship manager">
            <input value={relationshipManager} onChange={(e) => setRelationshipManager(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Signature name">
            <input value={signatureName} onChange={(e) => setSignatureName(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Or signature image (PNG/JPG)">
            <input
              type="file"
              accept="image/png,image/jpeg"
              onChange={(e) => setSignatureFile(e.target.files?.[0] || null)}
              className={inputClass}
            />
          </Field>
        </div>
      </details>

      {error && (
        <p className="text-sm text-red-600 dark:text-red-400" role="alert">
          {error}
        </p>
      )}
      {status === "done" && (
        <p className="text-sm text-green-600 dark:text-green-400">
          Document generated and logged.
        </p>
      )}

      <button
        type="submit"
        disabled={status === "generating"}
        className="w-full rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-200"
      >
        {status === "generating" ? "Generating..." : "Generate & download"}
      </button>
    </form>
  );
}

const inputClass =
  "w-full rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="space-y-1 text-sm">
      <span className="font-medium text-zinc-700 dark:text-zinc-300">{label}</span>
      {children}
    </label>
  );
}

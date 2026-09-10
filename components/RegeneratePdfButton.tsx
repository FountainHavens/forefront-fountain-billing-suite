"use client";

import { useState } from "react";
import { generateDocumentPdf, type GenerateDocumentInput } from "@/lib/generate-document";
import { downloadBlob } from "@/lib/download-blob";

/**
 * Only ever shown when there's no stored PDF for this document (created
 * before PDF storage existed, or the upload silently failed at the time).
 * `documents` only ever kept a ledger row (number/amount/currency/company/
 * customer) -- line items, bank account, and signature were never
 * persisted, only baked into the original PDF bytes. So this reconstructs
 * a best-effort copy from what's on record, not a byte-identical reprint --
 * the caller is expected to make that distinction clear in the surrounding
 * copy, not this button.
 */
export default function RegeneratePdfButton({ data }: { data: GenerateDocumentInput }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setBusy(true);
    setError(null);
    try {
      const { bytes, filename } = await generateDocumentPdf(data);
      downloadBlob(bytes, filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not regenerate the PDF.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span>
      <button type="button" className="btn-secondary" onClick={handleClick} disabled={busy}>
        {busy ? "Regenerating…" : "Regenerate PDF"}
      </button>
      {error && (
        <p className="err" style={{ display: "block" }}>
          {error}
        </p>
      )}
    </span>
  );
}

"use client";

import { useState } from "react";
import type { GenerateDocumentInput } from "@/lib/generate-document";
import { downloadBlob } from "@/lib/download-blob";
import { MailIcon } from "@/components/icons";

export type PdfSource =
  | { kind: "url"; url: string; filename: string }
  | { kind: "reconstruct"; data: GenerateDocumentInput }
  /** PDF bytes already sitting in memory -- the Generate screen produces
   *  these itself (same bytes it just downloaded), so there's no reason to
   *  regenerate or re-fetch them just to download them again here. */
  | { kind: "bytes"; bytes: Uint8Array; filename: string }
  /** Captures every element matching `selector` as its own A4-landscape
   *  page -- used for the statement, which has no PDF of its own and only
   *  ever existed as a browser print target. */
  | { kind: "element"; selector: string; filename: string };

async function elementsToPdfBytes(selector: string): Promise<Uint8Array> {
  const [{ default: jsPDF }, { default: html2canvas }] = await Promise.all([import("jspdf"), import("html2canvas")]);

  const sheets = Array.from(document.querySelectorAll<HTMLElement>(selector));
  if (sheets.length === 0) throw new Error("Nothing on this page to convert yet.");

  const pageWmm = 297;
  const pageHmm = 210;
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  let firstPage = true;

  for (const sheet of sheets) {
    const canvas = await html2canvas(sheet, { scale: 2, useCORS: true, backgroundColor: "#ffffff" });
    const pxPerMm = canvas.width / pageWmm;
    const pageHpx = pageHmm * pxPerMm;

    let renderedPx = 0;
    while (renderedPx < canvas.height) {
      const sliceHpx = Math.min(pageHpx, canvas.height - renderedPx);
      const slice = document.createElement("canvas");
      slice.width = canvas.width;
      slice.height = sliceHpx;
      slice.getContext("2d")!.drawImage(canvas, 0, renderedPx, canvas.width, sliceHpx, 0, 0, canvas.width, sliceHpx);

      if (!firstPage) pdf.addPage();
      firstPage = false;
      pdf.addImage(slice.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, pageWmm, sliceHpx / pxPerMm);
      renderedPx += sliceHpx;
    }
  }

  return new Uint8Array(pdf.output("arraybuffer"));
}

async function resolvePdf(source: PdfSource): Promise<{ bytes: Uint8Array; filename: string }> {
  if (source.kind === "url") {
    const res = await fetch(source.url);
    if (!res.ok) throw new Error("Could not fetch the stored PDF.");
    return { bytes: new Uint8Array(await res.arrayBuffer()), filename: source.filename };
  }
  if (source.kind === "reconstruct") {
    const { generateDocumentPdf } = await import("@/lib/generate-document");
    return generateDocumentPdf(source.data);
  }
  if (source.kind === "bytes") {
    return { bytes: source.bytes, filename: source.filename };
  }
  return { bytes: await elementsToPdfBytes(source.selector), filename: source.filename };
}

/**
 * No browser lets a webpage attach a file to the person's own email client --
 * a mailto: link can only prefill to/subject/body text. So this downloads the
 * PDF (same as the existing Download button) and then opens their default
 * mail app with everything but the attachment ready; they drag the
 * just-downloaded file in and send it themselves.
 */
export default function EmailDocumentButton({
  source,
  defaultTo = "",
  defaultSubject,
  customerName,
  label = "Email",
}: {
  source: PdfSource;
  /** Prefilled when the customer has an email on file -- editable in
   *  whatever mail app opens, and sending is never restricted to it. */
  defaultTo?: string;
  defaultSubject: string;
  /** Used only to personalize the prefilled greeting -- the subject line
   *  itself is built by the caller, which already has the full context. */
  customerName?: string | null;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setBusy(true);
    setError(null);
    try {
      const { bytes, filename } = await resolvePdf(source);
      downloadBlob(bytes, filename);
      const firstName = customerName?.trim().split(/\s+/)[0];
      const greeting = firstName ? `Hi ${firstName},` : "Hello,";
      const body = `${greeting}\n\nPlease find attached ${filename}.\n\nIt's just been downloaded to your device -- please attach it here before sending.\n\nBest regards.`;
      const mailto = `mailto:${defaultTo}?subject=${encodeURIComponent(defaultSubject)}&body=${encodeURIComponent(body)}`;
      window.location.href = mailto;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not prepare the document.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span style={{ display: "inline-flex", flexDirection: "column", gap: 4 }}>
      <button type="button" className="btn-secondary" onClick={handleClick} disabled={busy}>
        <MailIcon />
        {busy ? "Preparing…" : label}
      </button>
      {error && (
        <span className="err" style={{ display: "block" }}>
          {error}
        </span>
      )}
    </span>
  );
}

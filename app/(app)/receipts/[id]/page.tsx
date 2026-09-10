import { notFound } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/PageHeader";
import DeleteDocumentButton from "@/components/DeleteDocumentButton";
import RegeneratePdfButton from "@/components/RegeneratePdfButton";
import { DownloadIcon } from "@/components/icons";
import { BRANDS, CURRENCY_SYMBOLS, fmt, type Company, type Currency } from "@/lib/billing-format";
import { buildReconstructedBillingData } from "@/lib/reconstruct-document";

export default async function ReceiptDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: doc } = await supabase
    .from("documents")
    .select(
      "id, company, number, customer, invoice_ref, amount, currency, payment_method, relationship_manager_id, unit_id, staff_id, created_at, pdf_path, customer_ref_id"
    )
    .eq("id", id)
    .eq("doc_type", "receipt")
    .single();

  if (!doc) notFound();

  const [{ data: invoice }, { data: staffProfile }, { data: manager }, { data: unit }] = await Promise.all([
    doc.invoice_ref
      ? supabase
          .from("documents")
          .select("id, number")
          .eq("doc_type", "invoice")
          .eq("company", doc.company)
          .eq("number", doc.invoice_ref)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("profiles").select("full_name").eq("id", doc.staff_id).single(),
    doc.relationship_manager_id
      ? supabase.from("relationship_managers").select("name").eq("id", doc.relationship_manager_id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("units").select("unit_code, unit_type").eq("id", doc.unit_id ?? "").maybeSingle(),
  ]);

  const symbol = CURRENCY_SYMBOLS[doc.currency as Currency] || doc.currency;

  let pdfUrl: string | null = null;
  if (doc.pdf_path) {
    const { data: signed } = await supabase.storage.from("documents").createSignedUrl(doc.pdf_path, 600);
    pdfUrl = signed?.signedUrl ?? null;
  }
  const reconstructed = pdfUrl
    ? null
    : await buildReconstructedBillingData(supabase, { ...doc, doc_type: "receipt" });

  return (
    <>
      <PageHeader
        title={doc.number}
        description={`${doc.customer} · ${BRANDS[doc.company as Company].account}`}
        actions={
          <>
            {pdfUrl ? (
              <a href={pdfUrl} className="btn-secondary" target="_blank" rel="noreferrer">
                <DownloadIcon />
                Download PDF
              </a>
            ) : (
              reconstructed && <RegeneratePdfButton data={reconstructed} />
            )}
            <DeleteDocumentButton documentId={doc.id} pdfPath={doc.pdf_path} number={doc.number} redirectTo="/receipts" />
          </>
        }
      />

      <div className="panel" style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
        <span className="hint" style={{ marginTop: 0 }}>
          Recorded {new Date(doc.created_at).toLocaleDateString()} by {staffProfile?.full_name || "—"}
          {unit && ` · Project Code ${unit.unit_code}${unit.unit_type ? ` (${unit.unit_type})` : ""}`}
        </span>
      </div>

      {reconstructed && (
        <p className="hint" style={{ marginTop: -8 }}>
          No original PDF on file for this receipt — &quot;Regenerate PDF&quot; produces a reconstructed copy from
          the amount on record, not a byte-identical reprint of what was originally issued.
        </p>
      )}

      {pdfUrl && (
        <div className="panel">
          <div className="panel-h">
            <span className="n">—</span>
            <h2>Document</h2>
          </div>
          <iframe
            src={pdfUrl}
            title={`Receipt ${doc.number}`}
            style={{ width: "100%", height: 560, border: "1px solid var(--line-2)", borderRadius: 12 }}
          />
        </div>
      )}

      <div className="panel">
        <div className="panel-h">
          <span className="n">—</span>
          <h2>Details</h2>
        </div>
        <div className="outstanding-rows">
          <div className="outstanding-row">
            <span className="outstanding-row-name">Amount paid</span>
            <span className="outstanding-row-value">
              {symbol} {fmt(Number(doc.amount))}
            </span>
          </div>
          <div className="outstanding-row">
            <span className="outstanding-row-name">Invoice</span>
            <span className="outstanding-row-value">
              {doc.invoice_ref ? (
                invoice ? (
                  <Link href={`/invoices/${invoice.id}`} className="section-link">
                    {doc.invoice_ref}
                  </Link>
                ) : (
                  doc.invoice_ref
                )
              ) : (
                "—"
              )}
            </span>
          </div>
          <div className="outstanding-row">
            <span className="outstanding-row-name">Payment method</span>
            <span className="outstanding-row-value">{doc.payment_method || "—"}</span>
          </div>
          <div className="outstanding-row">
            <span className="outstanding-row-name">Relationship manager</span>
            <span className="outstanding-row-value">{manager?.name || "—"}</span>
          </div>
        </div>
      </div>
    </>
  );
}

import { notFound } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/PageHeader";
import StatusPill, { type DocumentStatus } from "@/components/StatusPill";
import DeleteDocumentButton from "@/components/DeleteDocumentButton";
import RegeneratePdfButton from "@/components/RegeneratePdfButton";
import { DownloadIcon } from "@/components/icons";
import { BRANDS, CURRENCY_SYMBOLS, fmt, type Company, type Currency } from "@/lib/billing-format";
import { buildReconstructedBillingData } from "@/lib/reconstruct-document";

export default async function InvoiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: doc } = await supabase
    .from("documents")
    .select(
      "id, company, number, customer, amount, currency, created_at, pdf_path, staff_id, unit_id, customer_ref_id"
    )
    .eq("id", id)
    .eq("doc_type", "invoice")
    .single();

  if (!doc) notFound();

  const [{ data: paid }, { data: receipts }, { data: installments }, { data: staffProfile }, { data: unit }] =
    await Promise.all([
    supabase.rpc("invoice_paid_total", { p_company: doc.company, p_invoice_ref: doc.number }),
    supabase
      .from("documents")
      .select("id, number, amount, currency, payment_method, created_at, staff_id")
      .eq("doc_type", "receipt")
      .eq("company", doc.company)
      .eq("invoice_ref", doc.number)
      .order("created_at", { ascending: false }),
    supabase
      .from("invoice_installments")
      .select("installment_number, amount, due_date")
      .eq("invoice_id", doc.id)
      .order("installment_number", { ascending: true }),
    supabase.from("profiles").select("full_name").eq("id", doc.staff_id).single(),
    supabase.from("units").select("unit_code, unit_type").eq("id", doc.unit_id ?? "").maybeSingle(),
  ]);

  const paidTotal = Number(paid) || 0;
  const balance = Math.max(Number(doc.amount) - paidTotal, 0);
  const status: DocumentStatus = balance <= 0 ? "paid" : paidTotal > 0 ? "partly_paid" : "unpaid";
  const symbol = CURRENCY_SYMBOLS[doc.currency as Currency] || doc.currency;

  let pdfUrl: string | null = null;
  if (doc.pdf_path) {
    const { data: signed } = await supabase.storage.from("documents").createSignedUrl(doc.pdf_path, 600);
    pdfUrl = signed?.signedUrl ?? null;
  }
  const reconstructed = pdfUrl
    ? null
    : await buildReconstructedBillingData(supabase, { ...doc, doc_type: "invoice" });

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
            {balance > 0 && (
              <Link href={`/generate?receiptFor=${doc.id}`} className="btn-primary" style={{ width: "auto" }}>
                Create Receipt
              </Link>
            )}
            <DeleteDocumentButton
              documentId={doc.id}
              pdfPath={doc.pdf_path}
              number={doc.number}
              redirectTo="/invoices"
            />
          </>
        }
      />

      <div className="panel" style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
        <StatusPill status={status} />
        <span className="hint" style={{ marginTop: 0 }}>
          Raised {new Date(doc.created_at).toLocaleDateString()} by {staffProfile?.full_name || "—"}
          {unit && ` · Project Code ${unit.unit_code}${unit.unit_type ? ` (${unit.unit_type})` : ""}`}
        </span>
      </div>

      {reconstructed && (
        <p className="hint" style={{ marginTop: -8 }}>
          No original PDF on file for this invoice — &quot;Regenerate PDF&quot; produces a reconstructed copy from
          the amount on record, not a byte-identical reprint of what was originally issued.
        </p>
      )}

      {pdfUrl && (
        <div className="panel">
          <div className="panel-h">
            <span className="n">—</span>
            <h2>Document</h2>
          </div>
          <iframe src={pdfUrl} title={`Invoice ${doc.number}`} style={{ width: "100%", height: 560, border: "1px solid var(--line-2)", borderRadius: 12 }} />
        </div>
      )}

      <div className="panel">
        <div className="panel-h">
          <span className="n">—</span>
          <h2>Financial summary</h2>
        </div>
        <div className="outstanding-rows">
          <div className="outstanding-row">
            <span className="outstanding-row-name">Invoice total</span>
            <span className="outstanding-row-value">
              {symbol} {fmt(Number(doc.amount))}
            </span>
          </div>
          <div className="outstanding-row">
            <span className="outstanding-row-name">Paid</span>
            <span className="outstanding-row-value">
              {symbol} {fmt(paidTotal)}
            </span>
          </div>
          <div className="outstanding-row">
            <span className="outstanding-row-name">Outstanding</span>
            <span className="outstanding-row-value">
              {symbol} {fmt(balance)}
            </span>
          </div>
        </div>
      </div>

      {(installments ?? []).length > 0 && (
        <div className="panel">
          <div className="panel-h">
            <span className="n">—</span>
            <h2>Installment schedule</h2>
          </div>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Amount</th>
                  <th>Due date</th>
                </tr>
              </thead>
              <tbody>
                {(installments ?? []).map((inst) => (
                  <tr key={inst.installment_number}>
                    <td>{inst.installment_number}</td>
                    <td>
                      {symbol} {fmt(Number(inst.amount))}
                    </td>
                    <td>{inst.due_date}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="panel">
        <div className="panel-h">
          <span className="n">—</span>
          <h2>Payment history</h2>
        </div>
        {(receipts ?? []).length === 0 ? (
          <p className="empty-note">No receipts recorded against this invoice yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Receipt #</th>
                  <th>Amount</th>
                  <th>Payment method</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {(receipts ?? []).map((r) => (
                  <tr key={r.id}>
                    <td>{r.number}</td>
                    <td>
                      {CURRENCY_SYMBOLS[r.currency as Currency] || r.currency} {fmt(Number(r.amount))}
                    </td>
                    <td>{r.payment_method || "—"}</td>
                    <td>{new Date(r.created_at).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

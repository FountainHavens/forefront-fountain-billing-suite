import { notFound } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/PageHeader";
import StatusPill, { type DocumentStatus } from "@/components/StatusPill";
import DeleteDocumentButton from "@/components/DeleteDocumentButton";
import RegeneratePdfButton from "@/components/RegeneratePdfButton";
import EmailDocumentButton from "@/components/EmailDocumentButton";
import { DownloadIcon } from "@/components/icons";
import { BRANDS, CURRENCY_SYMBOLS, fmt, type Company, type Currency } from "@/lib/billing-format";
import { buildReconstructedBillingData } from "@/lib/reconstruct-document";

export default async function InvoiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: viewerProfile } = await supabase.from("profiles").select("role").eq("id", user!.id).single();
  const isAdmin = viewerProfile?.role === "admin";

  const { data: developerDoc } = await supabase
    .from("documents")
    .select(
      "id, company, number, customer, amount_minor, currency, created_at, pdf_path, staff_id, unit_id, customer_ref_id, billing_period"
    )
    .eq("id", id)
    .eq("doc_type", "invoice")
    .maybeSingle();

  const isMayvees = !developerDoc;
  const doc = developerDoc
    ? developerDoc
    : await supabase
        .from("mayvees_documents")
        .select(
          "id, number, customer, amount_minor, currency, created_at, pdf_path, staff_id, unit_id, customer_ref_id, billing_period, due_date"
        )
        .eq("id", id)
        .eq("doc_type", "invoice")
        .maybeSingle()
        .then((r) => (r.data ? { ...r.data, company: "mayvees" as const } : null));

  if (!doc) notFound();

  const [{ data: statusRow }, { data: receipts }, { data: installments }, { data: staffProfile }, { data: unit }, { data: customerRow }] =
    await Promise.all([
    supabase.from(isMayvees ? "mayvees_invoice_status" : "invoice_status").select("*").eq("invoice_id", doc.id).single(),
    isMayvees
      ? supabase
          .from("mayvees_documents")
          .select("id, number, amount_minor, currency, payment_method, created_at, staff_id")
          .eq("doc_type", "receipt")
          .eq("invoice_id", doc.id)
          .order("created_at", { ascending: false })
      : supabase
          .from("documents")
          .select("id, number, amount_minor, currency, payment_method, created_at, staff_id")
          .eq("doc_type", "receipt")
          .eq("invoice_id", doc.id)
          .order("created_at", { ascending: false }),
    supabase
      .from(isMayvees ? "mayvees_invoice_installments" : "invoice_installments")
      .select("installment_number, amount_minor, due_date")
      .eq("invoice_id", doc.id)
      .order("installment_number", { ascending: true }),
    supabase.from("profiles").select("full_name").eq("id", doc.staff_id).single(),
    supabase.from(isMayvees ? "mayvees_units" : "units").select("unit_code, unit_type").eq("id", doc.unit_id ?? "").maybeSingle(),
    doc.customer_ref_id
      ? supabase
          .from(isMayvees ? "mayvees_customers" : "customers")
          .select("email")
          .eq("id", doc.customer_ref_id)
          .maybeSingle()
      : Promise.resolve({ data: null as { email: string | null } | null }),
  ]);

  const paidTotal = (statusRow?.amount_paid_minor ?? 0) / 100;
  const balance = (statusRow?.balance_minor ?? doc.amount_minor) / 100;
  const status: DocumentStatus = (statusRow?.status as DocumentStatus) ?? "unpaid";
  const planMatchesTotal = statusRow?.plan_matches_total ?? true;
  const onTrack = statusRow?.on_track ?? true;
  const shortBy = (statusRow?.short_by_minor ?? 0) / 100;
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
            <EmailDocumentButton
              source={
                pdfUrl
                  ? { kind: "url", url: pdfUrl, filename: `${doc.number.replace(/\//g, "-")}.pdf` }
                  : { kind: "reconstruct", data: reconstructed! }
              }
              defaultTo={customerRow?.email || ""}
              defaultSubject={`Invoice ${doc.number} for ${doc.customer} — ${BRANDS[doc.company as Company].account}`}
              customerName={doc.customer}
            />
            {balance > 0 && (
              <Link href={`/generate?receiptFor=${doc.id}`} className="btn-primary" style={{ width: "auto" }}>
                Create Receipt
              </Link>
            )}
            {isAdmin && (
              <Link href={`/generate?edit=${doc.id}`} className="btn-secondary">
                Edit
              </Link>
            )}
            <DeleteDocumentButton
              documentId={doc.id}
              number={doc.number}
              redirectTo="/invoices"
              table={isMayvees ? "mayvees_documents" : "documents"}
            />
          </>
        }
      />

      <div className="panel" style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
        <StatusPill status={status} paid={paidTotal} total={doc.amount_minor / 100} />
        <span className="hint" style={{ marginTop: 0 }}>
          Raised {new Date(doc.created_at).toLocaleDateString()} by {staffProfile?.full_name || "—"}
          {unit && ` · ${isMayvees ? "Unit Number" : "Project Code"} ${unit.unit_code}${unit.unit_type ? ` (${unit.unit_type})` : ""}`}
        </span>
      </div>

      {reconstructed && (
        <p className="hint" style={{ marginTop: -8 }}>
          No original PDF on file for this invoice — &quot;Regenerate PDF&quot; produces a reconstructed copy from
          the amount on record, not a byte-identical reprint of what was originally issued.
        </p>
      )}

      {!planMatchesTotal && (
        <p className="err" style={{ display: "block" }}>
          The installment plan doesn&apos;t add up to the invoice total — worth double-checking the schedule.
        </p>
      )}
      {!onTrack && (
        <p className="err" style={{ display: "block" }}>
          Behind schedule — short by {symbol} {fmt(shortBy)} against what the plan expected by today.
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
              {symbol} {fmt(doc.amount_minor / 100)}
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
                      {symbol} {fmt(inst.amount_minor / 100)}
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
                      {CURRENCY_SYMBOLS[r.currency as Currency] || r.currency} {fmt(r.amount_minor / 100)}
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

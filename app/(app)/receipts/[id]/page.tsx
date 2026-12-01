import { notFound } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/PageHeader";
import DeleteDocumentButton from "@/components/DeleteDocumentButton";
import RegeneratePdfButton from "@/components/RegeneratePdfButton";
import EmailDocumentButton from "@/components/EmailDocumentButton";
import { DownloadIcon } from "@/components/icons";
import { BRANDS, CURRENCY_SYMBOLS, fmt, type Company, type Currency } from "@/lib/billing-format";
import { buildReconstructedBillingData } from "@/lib/reconstruct-document";

export default async function ReceiptDetailPage({ params }: { params: Promise<{ id: string }> }) {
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
      "id, company, number, customer, invoice_ref, invoice_id, amount_minor, currency, payment_method, relationship_manager_id, unit_id, staff_id, created_at, pdf_path, customer_ref_id"
    )
    .eq("id", id)
    .eq("doc_type", "receipt")
    .maybeSingle();

  const isMayvees = !developerDoc;
  const doc = developerDoc
    ? developerDoc
    : await supabase
        .from("mayvees_documents")
        .select(
          "id, number, customer, invoice_id, amount_minor, currency, payment_method, unit_id, staff_id, created_at, pdf_path, customer_ref_id"
        )
        .eq("id", id)
        .eq("doc_type", "receipt")
        .maybeSingle()
        .then((r) =>
          r.data ? { ...r.data, company: "mayvees" as const, invoice_ref: null, relationship_manager_id: null } : null
        );

  if (!doc) notFound();

  const [{ data: invoice }, { data: staffProfile }, { data: manager }, { data: unit }, { data: customerRow }] = await Promise.all([
    doc.invoice_id
      ? isMayvees
        ? supabase
            .from("mayvees_documents")
            .select("id, number, customer, amount_minor, currency, created_at, pdf_path, unit_id, customer_ref_id, billing_period, due_date")
            .eq("id", doc.invoice_id)
            .maybeSingle()
            .then((r) => ({ data: r.data ? { ...r.data, company: "mayvees" as const } : null }))
        : supabase
            .from("documents")
            .select("id, company, number, customer, amount_minor, currency, created_at, pdf_path, unit_id, customer_ref_id, billing_period")
            .eq("id", doc.invoice_id)
            .maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("profiles").select("full_name").eq("id", doc.staff_id).single(),
    !isMayvees && doc.relationship_manager_id
      ? supabase.from("relationship_managers").select("name").eq("id", doc.relationship_manager_id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from(isMayvees ? "mayvees_units" : "units").select("unit_code, unit_type").eq("id", doc.unit_id ?? "").maybeSingle(),
    doc.customer_ref_id
      ? supabase
          .from(isMayvees ? "mayvees_customers" : "customers")
          .select("email")
          .eq("id", doc.customer_ref_id)
          .maybeSingle()
      : Promise.resolve({ data: null as { email: string | null } | null }),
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

  let invoicePdfUrl: string | null = null;
  if (invoice?.pdf_path) {
    const { data: signed } = await supabase.storage.from("documents").createSignedUrl(invoice.pdf_path, 600);
    invoicePdfUrl = signed?.signedUrl ?? null;
  }
  const invoiceReconstructed =
    invoice && !invoicePdfUrl ? await buildReconstructedBillingData(supabase, { ...invoice, doc_type: "invoice" }) : null;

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
              defaultSubject={`Receipt ${doc.number} for ${doc.customer} — ${BRANDS[doc.company as Company].account}`}
              customerName={doc.customer}
              label="Email Receipt"
            />
            {invoice && (
              <EmailDocumentButton
                source={
                  invoicePdfUrl
                    ? { kind: "url", url: invoicePdfUrl, filename: `${invoice.number.replace(/\//g, "-")}.pdf` }
                    : { kind: "reconstruct", data: invoiceReconstructed! }
                }
                defaultTo={customerRow?.email || ""}
                defaultSubject={`Invoice ${invoice.number} for ${invoice.customer} — ${BRANDS[doc.company as Company].account}`}
                customerName={invoice.customer}
                label="Email Invoice"
              />
            )}
            {isAdmin && (
              <Link href={`/generate?edit=${doc.id}`} className="btn-secondary">
                Edit
              </Link>
            )}
            <DeleteDocumentButton
              documentId={doc.id}
              number={doc.number}
              redirectTo="/receipts"
              table={isMayvees ? "mayvees_documents" : "documents"}
            />
          </>
        }
      />

      <div className="panel" style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
        <span className="hint" style={{ marginTop: 0 }}>
          Recorded {new Date(doc.created_at).toLocaleDateString()} by {staffProfile?.full_name || "—"}
          {unit && ` · ${isMayvees ? "Unit Number" : "Project Code"} ${unit.unit_code}${unit.unit_type ? ` (${unit.unit_type})` : ""}`}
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
              {symbol} {fmt(doc.amount_minor / 100)}
            </span>
          </div>
          <div className="outstanding-row">
            <span className="outstanding-row-name">Invoice</span>
            <span className="outstanding-row-value">
              {invoice ? (
                <Link href={`/invoices/${invoice.id}`} className="section-link">
                  {invoice.number}
                </Link>
              ) : (
                doc.invoice_ref || "—"
              )}
            </span>
          </div>
          <div className="outstanding-row">
            <span className="outstanding-row-name">Payment method</span>
            <span className="outstanding-row-value">{doc.payment_method || "—"}</span>
          </div>
          {!isMayvees && (
            <div className="outstanding-row">
              <span className="outstanding-row-name">Relationship manager</span>
              <span className="outstanding-row-value">{manager?.name || "—"}</span>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

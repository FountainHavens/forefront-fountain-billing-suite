import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { sendInstantAlert } from "@/lib/email";
import { CURRENCY_CODES, COMPANY_LIST } from "@/lib/billing-format";

const COMPANIES = new Set<string>(COMPANY_LIST);
const DOC_TYPES = new Set(["invoice", "receipt"]);
const CURRENCY_SET = new Set<string>(CURRENCY_CODES);

function thresholdFor(currency: string): number | null {
  // One optional env var per currency, e.g. THRESHOLD_NGN, THRESHOLD_GBP --
  // unset means no instant-alert threshold for that currency.
  const raw = process.env[`THRESHOLD_${currency}`];
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

export async function POST(request: Request) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const {
    company,
    doc_type,
    number,
    customer,
    customer_ref_id,
    unit_id,
    amount,
    amount_minor,
    currency,
    invoice_ref,
    invoice_id,
    payment_method,
    relationship_manager_id,
    pdf_path,
    billing_period,
  } = body;

  const isOptionalString = (v: unknown) => v === null || v === undefined || typeof v === "string";

  if (
    !COMPANIES.has(company) ||
    !DOC_TYPES.has(doc_type) ||
    !CURRENCY_SET.has(currency) ||
    typeof number !== "string" ||
    !number.trim() ||
    typeof customer !== "string" ||
    !customer.trim() ||
    typeof amount !== "number" ||
    !Number.isFinite(amount) ||
    amount < 0 ||
    (amount_minor !== undefined && amount_minor !== null &&
      (typeof amount_minor !== "number" || !Number.isInteger(amount_minor) || amount_minor < 0)) ||
    !isOptionalString(invoice_ref) ||
    !isOptionalString(invoice_id) ||
    !isOptionalString(customer_ref_id) ||
    !isOptionalString(unit_id) ||
    !isOptionalString(payment_method) ||
    !isOptionalString(relationship_manager_id) ||
    !isOptionalString(pdf_path) ||
    !isOptionalString(billing_period) ||
    // A receipt must link to a real invoice -- enforced here at the app
    // layer already; the DB-level NOT NULL check lands once every write
    // path (this being the last one) is confirmed to always send it.
    (doc_type === "receipt" && !invoice_id) ||
    // Mayvees lives in its own table -- customer_ref_id is required there
    // (not optional/legacy the way the shared documents table allows).
    (company === "mayvees" && !customer_ref_id)
  ) {
    return NextResponse.json({ error: "Invalid document fields" }, { status: 400 });
  }

  const resolvedAmountMinor = typeof amount_minor === "number" ? amount_minor : Math.round(amount * 100);

  const { data: inserted, error: insertError } =
    company === "mayvees"
      ? await supabase
          .from("mayvees_documents")
          .insert({
            staff_id: user.id,
            doc_type,
            number,
            customer,
            customer_ref_id,
            unit_id: unit_id || null,
            amount_minor: resolvedAmountMinor,
            currency,
            invoice_id: invoice_id || null,
            payment_method: payment_method || null,
            billing_period: billing_period || null,
            pdf_path: pdf_path || null,
          })
          .select("id")
          .single()
      : await supabase
          .from("documents")
          .insert({
            staff_id: user.id,
            company,
            doc_type,
            number,
            customer,
            customer_ref_id: customer_ref_id || null,
            unit_id: unit_id || null,
            amount,
            amount_minor: resolvedAmountMinor,
            currency,
            invoice_ref: invoice_ref || null,
            invoice_id: invoice_id || null,
            payment_method: payment_method || null,
            relationship_manager_id: relationship_manager_id || null,
            pdf_path: pdf_path || null,
          })
          .select("id")
          .single();

  if (insertError) {
    return NextResponse.json({ error: insertError.message }, { status: 500 });
  }

  const threshold = thresholdFor(currency);
  if (threshold !== null && amount > threshold) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", user.id)
      .single();

    await sendInstantAlert({
      company,
      docType: doc_type,
      number,
      customer,
      amount,
      currency,
      staffName: profile?.full_name || user.email || user.id,
    }).catch((err) => {
      console.error("Failed to send instant alert email:", err);
    });
  }

  return NextResponse.json({ ok: true, id: inserted.id });
}

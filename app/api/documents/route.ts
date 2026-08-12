import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { sendInstantAlert } from "@/lib/email";
import { CURRENCY_CODES } from "@/lib/billing-format";

const COMPANIES = new Set(["forefront", "fountain"]);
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

  const { company, doc_type, number, customer, amount, currency, invoice_ref } = body;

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
    (invoice_ref !== null && invoice_ref !== undefined && typeof invoice_ref !== "string")
  ) {
    return NextResponse.json({ error: "Invalid document fields" }, { status: 400 });
  }

  const { data: inserted, error: insertError } = await supabase
    .from("documents")
    .insert({
      staff_id: user.id,
      company,
      doc_type,
      number,
      customer,
      amount,
      currency,
      invoice_ref: invoice_ref || null,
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

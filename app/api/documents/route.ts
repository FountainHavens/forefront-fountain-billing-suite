import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { sendInstantAlert } from "@/lib/email";

const COMPANIES = new Set(["forefront", "fountain"]);
const DOC_TYPES = new Set(["invoice", "receipt"]);
const CURRENCIES = new Set(["NGN", "USD"]);

function thresholdFor(currency: string): number | null {
  const raw = currency === "NGN" ? process.env.THRESHOLD_NGN : process.env.THRESHOLD_USD;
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

  const { company, doc_type, number, customer, amount, currency } = body;

  if (
    !COMPANIES.has(company) ||
    !DOC_TYPES.has(doc_type) ||
    !CURRENCIES.has(currency) ||
    typeof number !== "string" ||
    !number.trim() ||
    typeof customer !== "string" ||
    !customer.trim() ||
    typeof amount !== "number" ||
    !Number.isFinite(amount) ||
    amount < 0
  ) {
    return NextResponse.json({ error: "Invalid document fields" }, { status: 400 });
  }

  const { error: insertError } = await supabase.from("documents").insert({
    staff_id: user.id,
    company,
    doc_type,
    number,
    customer,
    amount,
    currency,
  });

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

  return NextResponse.json({ ok: true });
}

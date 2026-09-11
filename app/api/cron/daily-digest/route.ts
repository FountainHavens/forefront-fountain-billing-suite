import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendDailyDigest } from "@/lib/email";

const COMPANY_LABELS: Record<string, string> = {
  forefront: "Forefront Development Ltd",
  fountain: "Fountain Havens Ltd",
};

// Africa/Lagos is UTC+1 year-round (no DST), so the offset can be hardcoded.
const LAGOS_OFFSET_MS = 60 * 60 * 1000;

function lagosDayStart(now: Date): Date {
  const lagosNow = new Date(now.getTime() + LAGOS_OFFSET_MS);
  const y = lagosNow.getUTCFullYear();
  const m = lagosNow.getUTCMonth();
  const d = lagosNow.getUTCDate();
  return new Date(Date.UTC(y, m, d, 0, 0, 0) - LAGOS_OFFSET_MS);
}

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const dayStart = lagosDayStart(now);

  const supabase = createAdminClient();

  const { data: documents, error } = await supabase
    .from("documents")
    .select("id, staff_id, company, doc_type, number, customer, amount_minor, currency, created_at")
    .gte("created_at", dayStart.toISOString())
    .lte("created_at", now.toISOString())
    .order("created_at", { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const { data: profiles } = await supabase.from("profiles").select("id, full_name");
  const nameById = new Map((profiles ?? []).map((p) => [p.id, p.full_name]));

  const dateLabel = now.toLocaleDateString("en-GB", {
    timeZone: "Africa/Lagos",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  await sendDailyDigest(
    (documents ?? []).map((d) => ({
      company: COMPANY_LABELS[d.company] || d.company,
      docType: d.doc_type,
      number: d.number,
      customer: d.customer,
      amount: d.amount_minor / 100,
      currency: d.currency,
      staffName: nameById.get(d.staff_id) || d.staff_id,
      createdAt: new Date(d.created_at).toLocaleString("en-GB", {
        timeZone: "Africa/Lagos",
      }),
    })),
    dateLabel
  ).catch((err) => {
    console.error("Failed to send daily digest email:", err);
  });

  return NextResponse.json({ ok: true, count: documents?.length ?? 0 });
}

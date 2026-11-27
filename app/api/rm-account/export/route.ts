import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { toCsv, csvResponse } from "@/lib/csv";
import { dayBounds } from "@/lib/date-range";
import { BRANDS, fmt, type Company } from "@/lib/billing-format";

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const url = new URL(request.url);
  const company = url.searchParams.get("company") || undefined;
  const from = url.searchParams.get("from") || undefined;
  const to = url.searchParams.get("to") || undefined;
  // Optional, not required -- omitted (the default) exports every RM
  // combined in one file, same as before this filter existed. Set to a
  // real relationship_manager_id to export just that one, or to the
  // literal "unassigned" to export only receipts with no RM stamped.
  const rm = url.searchParams.get("rm") || undefined;
  const { gte, lte } = dayBounds(from, to);

  const [{ data: managers }, receiptsResult] = await Promise.all([
    supabase.from("relationship_managers").select("id, name"),
    (() => {
      let q = supabase
        .from("documents")
        .select("number, customer, company, amount_minor, currency, created_at, relationship_manager_id")
        .eq("doc_type", "receipt")
        .order("created_at", { ascending: false });
      if (company) q = q.eq("company", company);
      if (gte) q = q.gte("created_at", gte);
      if (lte) q = q.lte("created_at", lte);
      if (rm === "unassigned") q = q.is("relationship_manager_id", null);
      else if (rm) q = q.eq("relationship_manager_id", rm);
      return q;
    })(),
  ]);

  const nameById = new Map((managers ?? []).map((m) => [m.id, m.name]));
  const receipts = receiptsResult.data ?? [];

  const rows = receipts.map((r) => [
    r.relationship_manager_id ? nameById.get(r.relationship_manager_id) || "Unknown" : "Unassigned",
    r.number,
    r.customer,
    BRANDS[r.company as Company]?.account || r.company,
    r.currency,
    fmt(r.amount_minor / 100),
    new Date(r.created_at).toLocaleDateString(),
  ]);

  const csv = toCsv(
    ["Relationship Manager", "Receipt No.", "Customer", "Company", "Currency", "Amount", "Date"],
    rows
  );

  const stamp = new Date().toISOString().slice(0, 10);
  const rmSlug = rm === "unassigned" ? "unassigned" : rm ? (nameById.get(rm) || "rm").replace(/[^\w-]+/g, "_") : null;
  const filename = rmSlug ? `rm-account_${rmSlug}_${stamp}.csv` : `rm-account_${stamp}.csv`;
  return csvResponse(filename, csv);
}

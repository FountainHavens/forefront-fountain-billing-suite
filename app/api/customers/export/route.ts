import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { getInvoicesList } from "@/lib/invoice-balances";
import { toCsv, csvResponse } from "@/lib/csv";
import { BRANDS, CURRENCY_SYMBOLS, fmt, type Company, type Currency } from "@/lib/billing-format";

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const url = new URL(request.url);
  const q = url.searchParams.get("q") || undefined;
  const cookieStore = await cookies();
  const workspaceCompany = cookieStore.get("selected_company")?.value;
  const companyFilter =
    url.searchParams.has("company")
      ? url.searchParams.get("company") || undefined
      : workspaceCompany && workspaceCompany !== "all"
        ? workspaceCompany
        : undefined;

  let customersQuery = supabase
    .from("customers")
    .select("id, company, customer_id, customer_code, name, phone, email, created_at, starting_balance_minor, starting_balance_currency")
    .order("name");
  if (companyFilter) customersQuery = customersQuery.eq("company", companyFilter);
  if (q) {
    customersQuery = customersQuery.or(
      `name.ilike.%${q}%,customer_id.ilike.%${q}%,customer_code.ilike.%${q}%`
    );
  }

  let unitsQuery = supabase.from("units").select("customer_id, unit_code");
  if (companyFilter) unitsQuery = unitsQuery.eq("company", companyFilter);

  const [{ data: customers }, invoices, { data: units }] = await Promise.all([
    customersQuery,
    getInvoicesList(supabase, { company: companyFilter }),
    unitsQuery,
  ]);

  const unitCodesByCustomerId = new Map<string, string[]>();
  for (const u of units ?? []) {
    const list = unitCodesByCustomerId.get(u.customer_id) || [];
    list.push(u.unit_code);
    unitCodesByCustomerId.set(u.customer_id, list);
  }

  const statsByCustomerId = new Map<
    string,
    { count: number; outstandingByCurrency: Map<string, number>; lastActivity: string }
  >();
  for (const inv of invoices) {
    if (!inv.customerRefId) continue;
    const s = statsByCustomerId.get(inv.customerRefId) || {
      count: 0,
      outstandingByCurrency: new Map<string, number>(),
      lastActivity: inv.createdAt,
    };
    s.count += 1;
    if (inv.balance > 0) {
      s.outstandingByCurrency.set(inv.currency, (s.outstandingByCurrency.get(inv.currency) || 0) + inv.balance);
    }
    if (inv.createdAt > s.lastActivity) s.lastActivity = inv.createdAt;
    statsByCustomerId.set(inv.customerRefId, s);
  }

  const rows = (customers ?? []).map((c) => {
    const s = statsByCustomerId.get(c.id);
    const outstanding = s
      ? Array.from(s.outstandingByCurrency.entries())
          .map(([cur, amt]) => `${CURRENCY_SYMBOLS[cur as Currency] || cur} ${fmt(amt)}`)
          .join(" / ")
      : "";
    return [
      c.name,
      c.starting_balance_minor > 0
        ? `${CURRENCY_SYMBOLS[c.starting_balance_currency as Currency] || c.starting_balance_currency} ${fmt(c.starting_balance_minor / 100)}`
        : "",
      c.customer_id,
      c.customer_code,
      BRANDS[c.company as Company]?.account || c.company,
      c.phone || "",
      c.email || "",
      (unitCodesByCustomerId.get(c.id) ?? []).join(", "),
      s?.count ?? 0,
      outstanding,
      s?.lastActivity ? new Date(s.lastActivity).toLocaleDateString() : "",
      new Date(c.created_at).toLocaleDateString(),
    ];
  });

  const csv = toCsv(
    [
      "Name",
      "Starting Balance",
      "Customer ID",
      "Customer Code",
      "Company",
      "Phone",
      "Email",
      "Project Code(s)",
      "Invoices",
      "Outstanding",
      "Last Activity",
      "Added On",
    ],
    rows
  );

  const stamp = new Date().toISOString().slice(0, 10);
  return csvResponse(`customers_${stamp}.csv`, csv);
}

import { cookies } from "next/headers";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/PageHeader";
import EmptyState from "@/components/EmptyState";
import { FilterIcon, DownloadIcon } from "@/components/icons";
import { BRANDS, COMPANY_LIST, fmt, type Company } from "@/lib/billing-format";
import { getInvoicesList } from "@/lib/invoice-balances";
import { buildQuery } from "@/lib/query-string";
import Pagination from "@/components/Pagination";

const PAGE_SIZE = 10;

interface SearchParams {
  q?: string;
  company?: string;
  page?: string;
}

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const supabase = await createClient();

  const cookieStore = await cookies();
  const workspaceCompany = cookieStore.get("selected_company")?.value;
  // "company" is only present in params once the on-page filter form has been
  // submitted -- distinguish "submitted with All selected" (present, empty)
  // from "never touched" (absent, so fall back to the sidebar's workspace company).
  const companyFilter =
    "company" in params
      ? params.company || undefined
      : workspaceCompany && workspaceCompany !== "all"
        ? workspaceCompany
        : undefined;

  const wantsDeveloperRows = companyFilter !== "mayvees";
  const wantsMayveesRows = !companyFilter || companyFilter === "mayvees";

  let customersQuery = supabase
    .from("customers")
    .select("id, company, customer_id, customer_code, name, created_at")
    .order("name");
  if (companyFilter) customersQuery = customersQuery.eq("company", companyFilter);
  if (params.q) {
    customersQuery = customersQuery.or(
      `name.ilike.%${params.q}%,customer_id.ilike.%${params.q}%,customer_code.ilike.%${params.q}%`
    );
  }

  let unitsQuery = supabase.from("units").select("customer_id, unit_code");
  if (companyFilter) unitsQuery = unitsQuery.eq("company", companyFilter);

  // Mayvees lives in its own tables entirely -- normalized into the same
  // row shape below (client_id doubles as both customer_id and customer_code,
  // since Mayvees has no separate "customer code" concept).
  let mayveesCustomersQuery = supabase.from("mayvees_customers").select("id, client_id, name, created_at").order("name");
  if (params.q) {
    mayveesCustomersQuery = mayveesCustomersQuery.or(`name.ilike.%${params.q}%,client_id.ilike.%${params.q}%`);
  }

  interface DeveloperCustomerRow {
    id: string;
    company: string;
    customer_id: string;
    customer_code: string;
    name: string;
    created_at: string;
  }

  const [{ data: customers }, invoices, { data: units }, mayveesCustomersResult, mayveesUnitsResult] =
    await Promise.all([
      wantsDeveloperRows ? customersQuery : Promise.resolve({ data: [] as DeveloperCustomerRow[] }),
      getInvoicesList(supabase, { company: companyFilter }),
      wantsDeveloperRows ? unitsQuery : Promise.resolve({ data: [] as { customer_id: string; unit_code: string }[] }),
      wantsMayveesRows ? mayveesCustomersQuery : Promise.resolve({ data: [] as { id: string; client_id: string; name: string; created_at: string }[] }),
      wantsMayveesRows ? supabase.from("mayvees_units").select("occupant_customer_id, unit_code") : Promise.resolve({ data: [] as { occupant_customer_id: string | null; unit_code: string }[] }),
    ]);

  const unitCodesByCustomerId = new Map<string, string[]>();
  for (const u of units ?? []) {
    const list = unitCodesByCustomerId.get(u.customer_id) || [];
    list.push(u.unit_code);
    unitCodesByCustomerId.set(u.customer_id, list);
  }
  for (const u of mayveesUnitsResult.data ?? []) {
    if (!u.occupant_customer_id) continue;
    const list = unitCodesByCustomerId.get(u.occupant_customer_id) || [];
    list.push(u.unit_code);
    unitCodesByCustomerId.set(u.occupant_customer_id, list);
  }

  const mayveesCustomers = (mayveesCustomersResult.data ?? []).map((c) => ({
    id: c.id,
    company: "mayvees" as const,
    customer_id: c.client_id,
    customer_code: c.client_id,
    name: c.name,
    created_at: c.created_at,
  }));
  const allCustomers = [...(customers ?? []), ...mayveesCustomers];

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

  const allRows = allCustomers
    .map((c) => {
      const s = statsByCustomerId.get(c.id);
      return {
        ...c,
        invoiceCount: s?.count ?? 0,
        outstanding: s ? Array.from(s.outstandingByCurrency.entries()) : [],
        lastActivity: s?.lastActivity ?? null,
        units: unitCodesByCustomerId.get(c.id) ?? [],
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const totalPages = Math.max(1, Math.ceil(allRows.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, Number(params.page) || 1), totalPages);
  const rows = allRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const buildPageHref = (p: number) => `/customers${buildQuery({ q: params.q, company: params.company, page: String(p) })}`;

  const hasFilters = Boolean(params.q || params.company);

  return (
    <>
      <PageHeader
        title="Customers"
        description="Every customer on file, across both companies."
        actions={
          <>
            <Link href={`/api/customers/export${buildQuery({ q: params.q, company: params.company })}`} className="btn-secondary">
              <DownloadIcon />
              Export CSV
            </Link>
            <Link href="/generate" className="btn-secondary">
              + New document
            </Link>
          </>
        }
      />

      <div className="panel">
        <form method="get" style={{ display: "flex", flexWrap: "wrap", gap: 13, alignItems: "end" }}>
          <div className="field" style={{ width: 220 }}>
            <label htmlFor="q">Search</label>
            <input id="q" name="q" placeholder="Name or customer ID" defaultValue={params.q || ""} />
          </div>
          <div className="field" style={{ width: 200 }}>
            <label htmlFor="company">Company</label>
            <select id="company" name="company" defaultValue={params.company || ""}>
              <option value="">All</option>
              {COMPANY_LIST.map((c) => (
                <option key={c} value={c}>
                  {BRANDS[c].account}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn-secondary">
            <FilterIcon />
            Filter
          </button>
          {hasFilters && (
            <Link href="/customers" className="hint" style={{ marginBottom: 11 }}>
              Clear
            </Link>
          )}
        </form>
      </div>

      {allRows.length === 0 ? (
        <EmptyState
          title="No customers yet"
          description="Customers are added automatically the first time you generate a document for them — or add one directly from the invoice form."
        />
      ) : (
        <>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Customer</th>
                <th>Customer Code</th>
                <th>Company</th>
                <th>{companyFilter === "mayvees" ? "Unit Number(s)" : "Project Code(s)"}</th>
                <th>Invoices</th>
                <th>Outstanding</th>
                <th>Last activity</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link href={`/customers/${c.id}`} className="section-link">
                      {c.name}
                    </Link>
                    <div style={{ fontSize: 11, color: "var(--muted)" }}>{c.customer_id}</div>
                  </td>
                  <td>{c.customer_code}</td>
                  <td>{BRANDS[c.company as Company].account}</td>
                  <td>{c.units.length === 0 ? "—" : c.units.join(", ")}</td>
                  <td>{c.invoiceCount}</td>
                  <td>
                    {c.outstanding.length === 0
                      ? "—"
                      : c.outstanding.map(([cur, amt]: [string, number]) => `${cur} ${fmt(amt)}`).join(", ")}
                  </td>
                  <td>{c.lastActivity ? new Date(c.lastActivity).toLocaleDateString() : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination page={page} totalPages={totalPages} buildHref={buildPageHref} />
        </>
      )}
    </>
  );
}

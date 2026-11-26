import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/PageHeader";
import EmptyState from "@/components/EmptyState";
import { FilterIcon } from "@/components/icons";
import { BRANDS, COMPANY_LIST, type Company } from "@/lib/billing-format";
import { buildQuery } from "@/lib/query-string";
import Pagination from "@/components/Pagination";

const PAGE_SIZE = 10;

const SUPPORTED_COMPANIES: Company[] = ["fountain", "forefront", "mayvees"];

interface SearchParams {
  q?: string;
  company?: string;
  page?: string;
}

export default async function StatementsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const supabase = await createClient();

  const companyFilter = (params.company || "fountain") as Company;
  const isSupported = SUPPORTED_COMPANIES.includes(companyFilter);
  const isMayvees = companyFilter === "mayvees";

  let customersQuery = isMayvees
    ? supabase.from("mayvees_customers").select("id, client_id, name").order("name")
    : supabase.from("customers").select("id, customer_id, customer_code, name").eq("company", companyFilter).order("name");
  if (params.q) {
    customersQuery = isMayvees
      ? customersQuery.or(`name.ilike.%${params.q}%,client_id.ilike.%${params.q}%`)
      : customersQuery.or(`name.ilike.%${params.q}%,customer_id.ilike.%${params.q}%,customer_code.ilike.%${params.q}%`);
  }

  const [{ data: rawCustomers }, { data: rawUnits }] = isSupported
    ? await Promise.all([
        customersQuery,
        isMayvees
          ? supabase.from("mayvees_units").select("occupant_customer_id, unit_code")
          : supabase.from("units").select("customer_id, unit_code").eq("company", companyFilter),
      ])
    : [{ data: [] as { id: string; name: string }[] }, { data: [] as { customer_id?: string | null; occupant_customer_id?: string | null; unit_code: string }[] }];

  // Mayvees customers carry a single client_id as both display id and code;
  // the developer tables keep the two separate.
  const customers = isMayvees
    ? (rawCustomers as unknown as { id: string; client_id: string; name: string }[] | null)?.map((c) => ({
        id: c.id,
        customer_id: c.client_id,
        customer_code: c.client_id,
        name: c.name,
      }))
    : (rawCustomers as { id: string; customer_id: string; customer_code: string; name: string }[] | null);

  const units = (rawUnits ?? []).map((u) => ({
    customerId: ("occupant_customer_id" in u ? u.occupant_customer_id : u.customer_id) ?? null,
    unitCode: u.unit_code,
  }));

  const unitCodesByCustomerId = new Map<string, string[]>();
  for (const u of units) {
    if (!u.customerId) continue;
    const list = unitCodesByCustomerId.get(u.customerId) || [];
    list.push(u.unitCode);
    unitCodesByCustomerId.set(u.customerId, list);
  }

  const allRows = (customers ?? []).map((c) => ({
    ...c,
    units: unitCodesByCustomerId.get(c.id) ?? [],
  }));

  const totalPages = Math.max(1, Math.ceil(allRows.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, Number(params.page) || 1), totalPages);
  const rows = allRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const buildPageHref = (p: number) => `/statements${buildQuery({ q: params.q, company: params.company, page: String(p) })}`;

  const hasFilters = Boolean(params.q || params.company);

  return (
    <>
      <PageHeader title="Statements" description="Generate a customer account statement, filtered by company." />

      <div className="panel">
        <form method="get" style={{ display: "flex", flexWrap: "wrap", gap: 13, alignItems: "end" }}>
          <div className="field" style={{ width: 220 }}>
            <label htmlFor="q">Search</label>
            <input id="q" name="q" placeholder="Name or customer ID" defaultValue={params.q || ""} />
          </div>
          <div className="field" style={{ width: 200 }}>
            <label htmlFor="company">Company</label>
            <select id="company" name="company" defaultValue={companyFilter}>
              {COMPANY_LIST.map((c) => (
                <option key={c} value={c}>
                  {BRANDS[c].account}
                  {SUPPORTED_COMPANIES.includes(c) ? "" : " (coming soon)"}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn-secondary">
            <FilterIcon />
            Filter
          </button>
          {hasFilters && (
            <Link href="/statements" className="hint" style={{ marginBottom: 11 }}>
              Clear
            </Link>
          )}
        </form>
      </div>

      {!isSupported ? (
        <EmptyState
          title="Statements aren't available for this company yet"
          description={`${BRANDS[companyFilter].account}'s statement design hasn't been built yet — switch the company filter above to Fountain Havens for now.`}
        />
      ) : allRows.length === 0 ? (
        <EmptyState
          title="No customers yet"
          description="Customers are added automatically the first time you generate a document for them."
        />
      ) : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Customer Code</th>
                  <th>Project Code(s)</th>
                  <th></th>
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
                    <td>{c.units.length === 0 ? "—" : c.units.join(", ")}</td>
                    <td>
                      <Link href={`/customers/${c.id}/statement`} className="btn-secondary">
                        Statement
                      </Link>
                    </td>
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

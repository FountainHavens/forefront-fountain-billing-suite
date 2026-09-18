import { cookies } from "next/headers";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/PageHeader";
import EmptyState from "@/components/EmptyState";
import { FilterIcon } from "@/components/icons";
import { BRANDS, COMPANY_LIST, CURRENCY_SYMBOLS, fmt, type Company, type Currency } from "@/lib/billing-format";
import { buildQuery } from "@/lib/query-string";
import Pagination from "@/components/Pagination";

const PAGE_SIZE = 10;

interface SearchParams {
  q?: string;
  company?: string;
  from?: string;
  to?: string;
  page?: string;
}

export default async function ReceiptsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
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

  let query = supabase
    .from("documents")
    .select("id, staff_id, company, number, customer, invoice_ref, amount_minor, currency, payment_method, created_at")
    .eq("doc_type", "receipt")
    .order("created_at", { ascending: false });

  if (companyFilter) query = query.eq("company", companyFilter);
  if (params.q) query = query.or(`customer.ilike.%${params.q}%,number.ilike.%${params.q}%`);
  if (params.from) query = query.gte("created_at", params.from);
  if (params.to) query = query.lte("created_at", `${params.to}T23:59:59`);

  let mayveesQuery = supabase
    .from("mayvees_documents")
    .select("id, staff_id, number, customer, invoice_id, amount_minor, currency, payment_method, created_at")
    .eq("doc_type", "receipt")
    .order("created_at", { ascending: false });
  if (params.q) mayveesQuery = mayveesQuery.or(`customer.ilike.%${params.q}%,number.ilike.%${params.q}%`);
  if (params.from) mayveesQuery = mayveesQuery.gte("created_at", params.from);
  if (params.to) mayveesQuery = mayveesQuery.lte("created_at", `${params.to}T23:59:59`);

  const [{ data: developerReceipts, error }, { data: mayveesReceiptsRaw }] = await Promise.all([
    wantsDeveloperRows ? query : Promise.resolve({ data: [], error: null }),
    wantsMayveesRows ? mayveesQuery : Promise.resolve({ data: [] }),
  ]);

  const staffIds = Array.from(
    new Set([...(developerReceipts ?? []), ...(mayveesReceiptsRaw ?? [])].map((r) => r.staff_id))
  );
  const { data: profiles } = staffIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", staffIds)
    : { data: [] };
  const nameById = new Map((profiles ?? []).map((p) => [p.id, p.full_name]));

  const invoiceKeys = Array.from(
    new Set((developerReceipts ?? []).filter((r) => r.invoice_ref).map((r) => `${r.company}::${r.invoice_ref}`))
  );
  let invoiceIdByKey = new Map<string, string>();
  if (invoiceKeys.length > 0) {
    const { data: invoices } = await supabase
      .from("documents")
      .select("id, company, number")
      .eq("doc_type", "invoice")
      .in(
        "number",
        (developerReceipts ?? []).filter((r) => r.invoice_ref).map((r) => r.invoice_ref as string)
      );
    invoiceIdByKey = new Map((invoices ?? []).map((inv) => [`${inv.company}::${inv.number}`, inv.id]));
  }

  const mayveesInvoiceIds = Array.from(
    new Set((mayveesReceiptsRaw ?? []).map((r) => r.invoice_id).filter((v): v is string => !!v))
  );
  const { data: mayveesInvoices } = mayveesInvoiceIds.length
    ? await supabase.from("mayvees_documents").select("id, number").in("id", mayveesInvoiceIds)
    : { data: [] as { id: string; number: string }[] };
  const mayveesInvoiceNumberById = new Map((mayveesInvoices ?? []).map((inv) => [inv.id, inv.number]));

  const receipts = [
    ...(developerReceipts ?? []).map((r) => ({ ...r, isMayvees: false as const })),
    ...(mayveesReceiptsRaw ?? []).map((r) => ({
      ...r,
      company: "mayvees" as const,
      invoice_ref: r.invoice_id ? mayveesInvoiceNumberById.get(r.invoice_id) ?? null : null,
      isMayvees: true as const,
    })),
  ].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  const totalPages = Math.max(1, Math.ceil(receipts.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, Number(params.page) || 1), totalPages);
  const pageRows = receipts.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const buildPageHref = (p: number) =>
    `/receipts${buildQuery({ q: params.q, company: params.company, from: params.from, to: params.to, page: String(p) })}`;

  const hasFilters = Boolean(params.q || params.company || params.from || params.to);

  return (
    <>
      <PageHeader
        title="Receipts"
        description="Every payment recorded, linked back to the invoice it settles."
        actions={
          <Link href="/generate" className="btn-primary" style={{ width: "auto" }}>
            + New Receipt
          </Link>
        }
      />

      <div className="panel">
        <form method="get" style={{ display: "flex", flexWrap: "wrap", gap: 13, alignItems: "end" }}>
          <div className="field" style={{ width: 200 }}>
            <label htmlFor="q">Search</label>
            <input id="q" name="q" placeholder="Customer or number" defaultValue={params.q || ""} />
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
          <div className="field" style={{ width: 150 }}>
            <label htmlFor="from">From</label>
            <input id="from" type="date" name="from" defaultValue={params.from || ""} />
          </div>
          <div className="field" style={{ width: 150 }}>
            <label htmlFor="to">To</label>
            <input id="to" type="date" name="to" defaultValue={params.to || ""} />
          </div>
          <button type="submit" className="btn-secondary">
            <FilterIcon />
            Filter
          </button>
          {hasFilters && (
            <Link href="/receipts" className="hint" style={{ marginBottom: 11 }}>
              Clear
            </Link>
          )}
        </form>
      </div>

      {error && <p className="err" style={{ display: "block" }}>{error.message}</p>}

      {receipts.length === 0 ? (
        <EmptyState
          title="No receipts yet"
          description="Receipts will appear here once a payment is recorded against an invoice."
        />
      ) : (
        <>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Receipt #</th>
                <th>Customer</th>
                <th>Invoice</th>
                <th>Company</th>
                <th>Amount</th>
                <th>Payment method</th>
                <th>Date</th>
                <th>Created by</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((r) => {
                const invoiceId = r.isMayvees
                  ? r.invoice_id
                  : r.invoice_ref
                    ? invoiceIdByKey.get(`${r.company}::${r.invoice_ref}`)
                    : null;
                return (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/receipts/${r.id}`} className="section-link">
                        {r.number}
                      </Link>
                    </td>
                    <td>{r.customer}</td>
                    <td>
                      {r.invoice_ref ? (
                        invoiceId ? (
                          <Link href={`/invoices/${invoiceId}`} className="section-link">
                            {r.invoice_ref}
                          </Link>
                        ) : (
                          r.invoice_ref
                        )
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>{BRANDS[r.company as Company].account}</td>
                    <td>
                      {CURRENCY_SYMBOLS[r.currency as Currency] || r.currency} {fmt(r.amount_minor / 100)}
                    </td>
                    <td>{r.payment_method || "—"}</td>
                    <td>{new Date(r.created_at).toLocaleDateString()}</td>
                    <td>{nameById.get(r.staff_id) || r.staff_id}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination page={page} totalPages={totalPages} buildHref={buildPageHref} />
        </>
      )}
    </>
  );
}

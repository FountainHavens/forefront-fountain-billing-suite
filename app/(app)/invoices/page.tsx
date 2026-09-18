import { cookies } from "next/headers";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/PageHeader";
import EmptyState from "@/components/EmptyState";
import StatusPill, { type DocumentStatus } from "@/components/StatusPill";
import { FilterIcon } from "@/components/icons";
import { BRANDS, COMPANY_LIST, CURRENCY_SYMBOLS, fmt, type Company, type Currency } from "@/lib/billing-format";
import { getInvoicesList } from "@/lib/invoice-balances";
import { buildQuery } from "@/lib/query-string";
import Pagination from "@/components/Pagination";

const PAGE_SIZE = 10;

interface SearchParams {
  q?: string;
  company?: string;
  status?: string;
  from?: string;
  to?: string;
  page?: string;
}

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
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

  const allInvoices = await getInvoicesList(supabase, { company: companyFilter });

  const q = (params.q || "").trim().toLowerCase();
  const fromTime = params.from ? new Date(params.from).getTime() : null;
  const toTime = params.to ? new Date(`${params.to}T23:59:59`).getTime() : null;

  const filteredRows = allInvoices.filter((inv) => {
    if (q && !inv.customer.toLowerCase().includes(q) && !inv.number.toLowerCase().includes(q)) return false;
    if (params.status && inv.status !== params.status) return false;
    const t = new Date(inv.createdAt).getTime();
    if (fromTime !== null && t < fromTime) return false;
    if (toTime !== null && t > toTime) return false;
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, Number(params.page) || 1), totalPages);
  const rows = filteredRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const buildPageHref = (p: number) =>
    `/invoices${buildQuery({ q: params.q, company: params.company, status: params.status, from: params.from, to: params.to, page: String(p) })}`;

  const hasFilters = Boolean(params.q || params.company || params.status || params.from || params.to);

  return (
    <>
      <PageHeader
        title="Invoices"
        description="Every invoice raised, with live paid/outstanding balances."
        actions={
          <Link href="/generate" className="btn-primary" style={{ width: "auto" }}>
            + New Invoice
          </Link>
        }
      />

      <div className="panel">
        <form method="get" style={{ display: "flex", flexWrap: "wrap", gap: 13, alignItems: "end" }}>
          <div className="field" style={{ width: 200 }}>
            <label htmlFor="q">Search</label>
            <input id="q" name="q" placeholder="Customer or number" defaultValue={params.q || ""} />
          </div>
          <div className="field" style={{ width: 190 }}>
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
          <div className="field" style={{ width: 160 }}>
            <label htmlFor="status">Status</label>
            <select id="status" name="status" defaultValue={params.status || ""}>
              <option value="">All</option>
              <option value="unpaid">Unpaid</option>
              <option value="partly_paid">Partly paid</option>
              <option value="paid">Paid</option>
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
            <Link href="/invoices" className="hint" style={{ marginBottom: 11 }}>
              Clear
            </Link>
          )}
        </form>
      </div>

      {filteredRows.length === 0 ? (
        <EmptyState
          title="No invoices yet"
          description="Your invoices will appear here once you create your first one."
          action={
            <Link href="/generate" className="btn-primary" style={{ width: "auto" }}>
              Create invoice
            </Link>
          }
        />
      ) : (
        <>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Invoice #</th>
                <th>Customer</th>
                <th>Company</th>
                <th>Date</th>
                <th>Amount</th>
                <th>Paid</th>
                <th>Balance</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((inv) => {
                const symbol = CURRENCY_SYMBOLS[inv.currency as Currency] || inv.currency;
                // Mayvees bills a service period ("01 Sep - 30 Sep 2026");
                // the two sales companies bill a specific unit -- never
                // both, so one caption line covers either language.
                const caption =
                  inv.company === "mayvees"
                    ? inv.billingPeriod || (inv.unitCode ? `Unit ${inv.unitCode}` : null)
                    : inv.unitCode
                      ? `Unit ${inv.unitCode}`
                      : null;
                return (
                  <tr key={inv.id}>
                    <td>
                      <Link href={`/invoices/${inv.id}`} className="section-link">
                        {inv.number}
                      </Link>
                      {caption && <div className="row-caption">{caption}</div>}
                    </td>
                    <td>{inv.customer}</td>
                    <td>{BRANDS[inv.company as Company].account}</td>
                    <td>{new Date(inv.createdAt).toLocaleDateString()}</td>
                    <td>
                      {symbol} {fmt(inv.amount)}
                    </td>
                    <td>
                      {symbol} {fmt(inv.paid)}
                    </td>
                    <td>
                      {symbol} {fmt(inv.balance)}
                    </td>
                    <td>
                      <StatusPill status={inv.status as DocumentStatus} paid={inv.paid} total={inv.amount} />
                    </td>
                    <td>
                      {inv.balance > 0 && (
                        <a href={`/generate?receiptFor=${inv.id}`} className="section-link">
                          Generate receipt
                        </a>
                      )}
                    </td>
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

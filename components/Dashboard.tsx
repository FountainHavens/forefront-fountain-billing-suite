import type { SupabaseClient } from "@supabase/supabase-js";
import Link from "next/link";
import { getOutstandingInvoices, getRecentDocuments } from "@/lib/invoice-balances";
import { BRANDS, COMPANY_LIST, CURRENCY_SYMBOLS, fmt, type Company, type Currency } from "@/lib/billing-format";
import { buildQuery } from "@/lib/query-string";
import StatusPill from "./StatusPill";
import Pagination from "./Pagination";

const OUTSTANDING_PAGE_SIZE = 5;

function startOfMonthISO(): string {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString();
}

export default async function Dashboard({
  supabase,
  company,
  isAdmin,
  page = 1,
}: {
  supabase: SupabaseClient;
  company?: string;
  isAdmin: boolean;
  page?: number;
}) {
  const wantsDeveloperCounts = company !== "mayvees";
  const wantsMayveesCounts = !company || company === "mayvees";

  let invoicesThisMonthQuery = supabase
    .from("documents")
    .select("id", { count: "exact", head: true })
    .eq("doc_type", "invoice")
    .gte("created_at", startOfMonthISO());
  let receiptsThisMonthQuery = supabase
    .from("documents")
    .select("id", { count: "exact", head: true })
    .eq("doc_type", "receipt")
    .gte("created_at", startOfMonthISO());
  if (company) {
    invoicesThisMonthQuery = invoicesThisMonthQuery.eq("company", company);
    receiptsThisMonthQuery = receiptsThisMonthQuery.eq("company", company);
  }

  const mayveesInvoicesThisMonthQuery = supabase
    .from("mayvees_documents")
    .select("id", { count: "exact", head: true })
    .eq("doc_type", "invoice")
    .gte("created_at", startOfMonthISO());
  const mayveesReceiptsThisMonthQuery = supabase
    .from("mayvees_documents")
    .select("id", { count: "exact", head: true })
    .eq("doc_type", "receipt")
    .gte("created_at", startOfMonthISO());

  const [
    recentDocs,
    outstanding,
    { data: profiles },
    invoicesThisMonth,
    receiptsThisMonth,
    mayveesInvoicesThisMonth,
    mayveesReceiptsThisMonth,
  ] = await Promise.all([
    getRecentDocuments(supabase, 5, { company }),
    getOutstandingInvoices(supabase, { company }),
    supabase.from("profiles").select("id, full_name"),
    wantsDeveloperCounts ? invoicesThisMonthQuery : Promise.resolve({ count: 0 }),
    wantsDeveloperCounts ? receiptsThisMonthQuery : Promise.resolve({ count: 0 }),
    wantsMayveesCounts ? mayveesInvoicesThisMonthQuery : Promise.resolve({ count: 0 }),
    wantsMayveesCounts ? mayveesReceiptsThisMonthQuery : Promise.resolve({ count: 0 }),
  ]);
  const invoiceCountThisMonth = (invoicesThisMonth.count ?? 0) + (mayveesInvoicesThisMonth.count ?? 0);
  const receiptCountThisMonth = (receiptsThisMonth.count ?? 0) + (mayveesReceiptsThisMonth.count ?? 0);

  const nameById = new Map((profiles ?? []).map((p) => [p.id, p.full_name]));

  // Can't blend currencies into one number, so total outstanding is grouped
  // by company AND currency.
  const totalsByCompanyCurrency = new Map<string, number>();
  // Same totals again, but summed across companies -- one headline figure
  // per currency (e.g. NGN and USD kept fully separate, never added together).
  const totalsByCurrency = new Map<string, number>();
  for (const inv of outstanding) {
    const key = `${inv.company}::${inv.currency}`;
    totalsByCompanyCurrency.set(key, (totalsByCompanyCurrency.get(key) || 0) + inv.balance);
    totalsByCurrency.set(inv.currency, (totalsByCurrency.get(inv.currency) || 0) + inv.balance);
  }

  const outstandingTotalPages = Math.max(1, Math.ceil(outstanding.length / OUTSTANDING_PAGE_SIZE));
  const outstandingPage = Math.min(Math.max(1, page), outstandingTotalPages);
  const outstandingPageRows = outstanding.slice(
    (outstandingPage - 1) * OUTSTANDING_PAGE_SIZE,
    outstandingPage * OUTSTANDING_PAGE_SIZE
  );
  const buildOutstandingPageHref = (p: number) => `/${buildQuery({ page: String(p) })}`;

  const companiesToShow: Company[] = company ? [company as Company] : COMPANY_LIST;

  return (
    <div className="wrap" style={{ gridTemplateColumns: "minmax(0, 1fr)" }}>
      <section>
        <div className="stat-row">
          <div className="stat-tile">
            <div className="label">Invoices this month</div>
            <div className="value">{invoiceCountThisMonth}</div>
          </div>
          <div className="stat-tile">
            <div className="label">Receipts this month</div>
            <div className="value">{receiptCountThisMonth}</div>
          </div>
          <div className="stat-tile">
            <div className="label">Outstanding invoices</div>
            <div className="value">{outstanding.length}</div>
          </div>
          {Array.from(totalsByCurrency.entries()).map(([currency, total]) => (
            <div className="stat-tile" key={currency}>
              <div className="label">{currency} Outstanding</div>
              <div className="value">
                {CURRENCY_SYMBOLS[currency as Currency] || currency} {fmt(total)}
              </div>
            </div>
          ))}
        </div>

        <div className="panel">
          <div className="panel-h">
            <span className="n">—</span>
            <h2>Outstanding</h2>
          </div>
          <div className="outstanding-rows">
            {companiesToShow.map((c) => {
              const entries = Array.from(totalsByCompanyCurrency.entries()).filter(([key]) =>
                key.startsWith(`${c}::`)
              );
              if (entries.length === 0) {
                return (
                  <div className="outstanding-row" key={c}>
                    <span className="outstanding-row-name">{BRANDS[c].account}</span>
                    <span className="outstanding-row-value">
                      <span style={{ color: "var(--muted)", fontWeight: 500 }}>None</span>
                    </span>
                  </div>
                );
              }
              // One row per currency -- NGN and USD (or any other mix) never
              // share a line, so they can't be misread as a combined total.
              return entries.map(([key, total], i) => {
                const currency = key.split("::")[1] as Currency;
                return (
                  <div className="outstanding-row" key={key}>
                    <span className="outstanding-row-name">
                      {i === 0 ? BRANDS[c].account : ""}
                      <span style={{ marginLeft: 8, color: "var(--muted)", fontWeight: 500 }}>{currency}</span>
                    </span>
                    <span className="outstanding-row-value">
                      {CURRENCY_SYMBOLS[currency] || currency} {fmt(total)}
                    </span>
                  </div>
                );
              });
            })}
          </div>
        </div>

        <div style={{ display: "flex", gap: 10, marginBottom: 17, flexWrap: "wrap" }}>
          <Link href="/generate" className="btn-primary" style={{ width: "auto" }}>
            Generate a document
          </Link>
          {isAdmin && (
            <>
              <Link href="/admin" className="btn-secondary">
                Full activity log
              </Link>
              <Link href="/admin/team" className="btn-secondary">
                Team members
              </Link>
              <Link href="/admin/settings" className="btn-secondary">
                Settings
              </Link>
            </>
          )}
        </div>

        <div className="panel">
          <div className="panel-h">
            <span className="n">—</span>
            <h2>Outstanding invoices</h2>
          </div>
          {outstanding.length === 0 ? (
            <p className="empty-note">Nothing outstanding right now.</p>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Company</th>
                    <th>Number</th>
                    <th>Customer</th>
                    <th>Balance</th>
                    <th>Age</th>
                    <th>Status</th>
                    <th>Plan</th>
                    <th>Staff</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {outstandingPageRows.map((inv) => {
                    const caption =
                      inv.company === "mayvees"
                        ? inv.billingPeriod || (inv.unitCode ? `Unit ${inv.unitCode}` : null)
                        : inv.unitCode
                          ? `Unit ${inv.unitCode}`
                          : null;
                    return (
                      <tr key={inv.id}>
                        <td>{BRANDS[inv.company].account}</td>
                        <td>
                          {inv.number}
                          {caption && <div className="row-caption">{caption}</div>}
                        </td>
                        <td>{inv.customer}</td>
                        <td>
                          {CURRENCY_SYMBOLS[inv.currency as Currency] || inv.currency} {fmt(inv.balance)}
                        </td>
                        <td>{inv.ageDays}d</td>
                        <td>
                          <StatusPill status={inv.status} paid={inv.paid} total={inv.amount} />
                        </td>
                        <td style={{ fontSize: 11.5, color: "var(--muted)" }}>
                          {inv.nextInstallment
                            ? `#${inv.nextInstallment.number}/${inv.installmentTotal} due ${inv.nextInstallment.dueDate}`
                            : "—"}
                        </td>
                        <td>{nameById.get(inv.staffId) || inv.staffId}</td>
                        <td>
                          <a href={`/generate?receiptFor=${inv.id}`} className="section-link">
                            Generate receipt
                          </a>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <Pagination page={outstandingPage} totalPages={outstandingTotalPages} buildHref={buildOutstandingPageHref} />

        <div className="panel">
          <div className="panel-h">
            <span className="n">—</span>
            <h2>Last 5 documents</h2>
          </div>
          {recentDocs.length === 0 ? (
            <p className="empty-note">Nothing generated yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Company</th>
                    <th>Type</th>
                    <th>Number</th>
                    <th>Customer</th>
                    <th>Amount</th>
                    <th>Staff</th>
                  </tr>
                </thead>
                <tbody>
                  {recentDocs.map((d) => (
                    <tr key={d.id}>
                      <td>{new Date(d.created_at).toLocaleString()}</td>
                      <td>{BRANDS[d.company as Company].account}</td>
                      <td style={{ textTransform: "capitalize" }}>{d.doc_type}</td>
                      <td>{d.number}</td>
                      <td>{d.customer}</td>
                      <td>
                        {d.currency} {Number(d.amount).toLocaleString()}
                      </td>
                      <td>{nameById.get(d.staff_id) || d.staff_id}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

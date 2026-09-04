import type { SupabaseClient } from "@supabase/supabase-js";
import Link from "next/link";
import { getOutstandingInvoices, getRecentDocuments } from "@/lib/invoice-balances";
import { BRANDS, CURRENCY_SYMBOLS, fmt, type Currency } from "@/lib/billing-format";
import StatusPill from "./StatusPill";

function startOfMonthISO(): string {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString();
}

export default async function StaffDashboard({
  supabase,
  company,
}: {
  supabase: SupabaseClient;
  company?: string;
}) {
  let docsThisMonthQuery = supabase
    .from("documents")
    .select("id", { count: "exact", head: true })
    .gte("created_at", startOfMonthISO());
  let invoicesThisMonthQuery = supabase
    .from("documents")
    .select("id", { count: "exact", head: true })
    .eq("doc_type", "invoice")
    .gte("created_at", startOfMonthISO());
  if (company) {
    docsThisMonthQuery = docsThisMonthQuery.eq("company", company);
    invoicesThisMonthQuery = invoicesThisMonthQuery.eq("company", company);
  }

  const [recentDocs, outstanding, docsThisMonth, invoicesThisMonth] = await Promise.all([
    getRecentDocuments(supabase, 5, { company }),
    getOutstandingInvoices(supabase, false, { company }),
    docsThisMonthQuery,
    invoicesThisMonthQuery,
  ]);

  return (
    <div className="wrap" style={{ gridTemplateColumns: "1fr" }}>
      <section>
        <div className="stat-row">
          <div className="stat-tile">
            <div className="label">Documents this month</div>
            <div className="value">{docsThisMonth.count ?? 0}</div>
          </div>
          <div className="stat-tile">
            <div className="label">Invoices this month</div>
            <div className="value">{invoicesThisMonth.count ?? 0}</div>
          </div>
          <div className="stat-tile">
            <div className="label">Outstanding invoices</div>
            <div className="value">{outstanding.length}</div>
          </div>
        </div>

        <Link href="/generate" className="btn-primary" style={{ display: "block", textAlign: "center", marginBottom: 17 }}>
          Generate a document
        </Link>

        <div className="panel">
          <div className="panel-h">
            <span className="n">—</span>
            <h2>Your outstanding invoices</h2>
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
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {outstanding.map((inv) => (
                    <tr key={inv.id}>
                      <td>{BRANDS[inv.company].account}</td>
                      <td>{inv.number}</td>
                      <td>{inv.customer}</td>
                      <td>
                        {CURRENCY_SYMBOLS[inv.currency as Currency] || inv.currency} {fmt(inv.balance)}
                      </td>
                      <td>{inv.ageDays}d</td>
                      <td>
                        <StatusPill status={inv.status} />
                      </td>
                      <td style={{ fontSize: 11.5, color: "var(--muted)" }}>
                        {inv.nextInstallment
                          ? `#${inv.nextInstallment.number}/${inv.installmentTotal} due ${inv.nextInstallment.dueDate}`
                          : "—"}
                      </td>
                      <td>
                        <a href={`/generate?receiptFor=${inv.id}`} className="section-link">
                          Generate receipt
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="panel">
          <div className="panel-h">
            <span className="n">—</span>
            <h2>Your last 5 documents</h2>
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
                  </tr>
                </thead>
                <tbody>
                  {recentDocs.map((d) => (
                    <tr key={d.id}>
                      <td>{new Date(d.created_at).toLocaleString()}</td>
                      <td>{BRANDS[d.company as "forefront" | "fountain"].account}</td>
                      <td style={{ textTransform: "capitalize" }}>{d.doc_type}</td>
                      <td>{d.number}</td>
                      <td>{d.customer}</td>
                      <td>
                        {d.currency} {Number(d.amount).toLocaleString()}
                      </td>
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

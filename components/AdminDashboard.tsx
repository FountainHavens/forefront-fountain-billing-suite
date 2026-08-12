import type { SupabaseClient } from "@supabase/supabase-js";
import Link from "next/link";
import { getOutstandingInvoices, getRecentDocuments } from "@/lib/invoice-balances";
import { BRANDS, CURRENCY_SYMBOLS, fmt, type Currency } from "@/lib/billing-format";

export default async function AdminDashboard({ supabase }: { supabase: SupabaseClient }) {
  const [recentDocs, outstanding, { data: profiles }] = await Promise.all([
    getRecentDocuments(supabase, 5),
    getOutstandingInvoices(supabase, true),
    supabase.from("profiles").select("id, full_name"),
  ]);

  const nameById = new Map((profiles ?? []).map((p) => [p.id, p.full_name]));

  // Can't blend currencies into one number, so total outstanding is grouped
  // by company AND currency.
  const totalsByCompanyCurrency = new Map<string, number>();
  for (const inv of outstanding) {
    const key = `${inv.company}::${inv.currency}`;
    totalsByCompanyCurrency.set(key, (totalsByCompanyCurrency.get(key) || 0) + inv.balance);
  }

  const companies: ("forefront" | "fountain")[] = ["forefront", "fountain"];

  return (
    <div className="wrap" style={{ gridTemplateColumns: "1fr" }}>
      <section>
        <div className="stat-row">
          {companies.map((company) => {
            const entries = Array.from(totalsByCompanyCurrency.entries()).filter(([key]) =>
              key.startsWith(`${company}::`)
            );
            return (
              <div className="stat-tile" key={company}>
                <div className="label">{BRANDS[company].account} — outstanding</div>
                {entries.length === 0 ? (
                  <div className="value" style={{ fontSize: 15 }}>
                    None
                  </div>
                ) : (
                  entries.map(([key, total]) => {
                    const currency = key.split("::")[1] as Currency;
                    return (
                      <div className="value" style={{ fontSize: 18 }} key={key}>
                        {CURRENCY_SYMBOLS[currency] || currency} {fmt(total)}
                      </div>
                    );
                  })
                )}
              </div>
            );
          })}
          <div className="stat-tile">
            <div className="label">Outstanding invoices</div>
            <div className="value">{outstanding.length}</div>
          </div>
        </div>

        <div style={{ display: "flex", gap: 10, marginBottom: 17, flexWrap: "wrap" }}>
          <Link href="/generate" className="btn-secondary">
            Generate a document
          </Link>
          <Link href="/admin" className="btn-secondary">
            Full activity log
          </Link>
          <Link href="/admin/team" className="btn-secondary">
            Team members
          </Link>
          <Link href="/admin/settings" className="btn-secondary">
            Settings
          </Link>
        </div>

        <div className="panel">
          <div className="panel-h">
            <span className="n">—</span>
            <h2>All outstanding invoices</h2>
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
                        <span className={inv.status === "unpaid" ? "pill pill-unpaid" : "pill pill-partly"}>
                          {inv.status === "unpaid" ? "Unpaid" : "Partly paid"}
                        </span>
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
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="panel">
          <div className="panel-h">
            <span className="n">—</span>
            <h2>Last 5 documents from anyone</h2>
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
                      <td>{BRANDS[d.company as "forefront" | "fountain"].account}</td>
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

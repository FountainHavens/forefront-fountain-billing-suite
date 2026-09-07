import { notFound } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/PageHeader";
import StatusPill from "@/components/StatusPill";
import CustomerEditClient from "@/components/CustomerEditClient";
import { BRANDS, CURRENCY_SYMBOLS, fmt, type Company, type Currency } from "@/lib/billing-format";
import { getInvoicesList } from "@/lib/invoice-balances";

export default async function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user!.id).single();
  const isAdmin = profile?.role === "admin";

  const { data: customer } = await supabase
    .from("customers")
    .select("id, company, customer_id, customer_code, name, also_known_as, phone, email, created_at")
    .eq("id", id)
    .single();

  if (!customer) notFound();

  const [allInvoices, { data: receipts }, { data: units }] = await Promise.all([
    getInvoicesList(supabase, isAdmin, { company: customer.company }),
    supabase
      .from("documents")
      .select("id, number, invoice_ref, amount, currency, payment_method, created_at")
      .eq("doc_type", "receipt")
      .eq("customer_ref_id", id)
      .order("created_at", { ascending: false }),
    supabase.from("units").select("id, unit_code, unit_type").eq("customer_id", id).order("unit_code"),
  ]);

  const invoices = allInvoices.filter((inv) => inv.customerRefId === id);

  const totalsByCurrency = new Map<string, { billed: number; paid: number; outstanding: number }>();
  for (const inv of invoices) {
    const t = totalsByCurrency.get(inv.currency) || { billed: 0, paid: 0, outstanding: 0 };
    t.billed += inv.amount;
    t.paid += inv.paid;
    t.outstanding += inv.balance;
    totalsByCurrency.set(inv.currency, t);
  }

  return (
    <>
      <PageHeader
        title={customer.name}
        description={`${customer.customer_id} · ${customer.customer_code} · ${BRANDS[customer.company as Company].account}`}
      />

      <CustomerEditClient customer={customer} isAdmin={isAdmin} />

      <div className="panel">
        <div className="panel-h">
          <span className="n">—</span>
          <h2>Summary</h2>
        </div>
        {totalsByCurrency.size === 0 ? (
          <p className="empty-note">No invoices for this customer yet.</p>
        ) : (
          <div className="outstanding-rows">
            {Array.from(totalsByCurrency.entries()).map(([currency, t]) => {
              const symbol = CURRENCY_SYMBOLS[currency as Currency] || currency;
              return (
                <div className="outstanding-row" key={currency}>
                  <span className="outstanding-row-name">{currency}</span>
                  <span className="outstanding-row-value" style={{ fontSize: 12.5, fontWeight: 600 }}>
                    Billed {symbol} {fmt(t.billed)} · Paid {symbol} {fmt(t.paid)} · Outstanding {symbol}{" "}
                    {fmt(t.outstanding)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="panel">
        <div className="panel-h">
          <span className="n">—</span>
          <h2>Project Codes</h2>
        </div>
        {(units ?? []).length === 0 ? (
          <p className="empty-note">No units on file for this customer.</p>
        ) : (
          <div className="outstanding-rows">
            {(units ?? []).map((u) => (
              <div className="outstanding-row" key={u.id}>
                <span className="outstanding-row-name">{u.unit_code}</span>
                <span style={{ fontSize: 12.5, color: "var(--muted)" }}>{u.unit_type || "—"}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="panel">
        <div className="panel-h">
          <span className="n">—</span>
          <h2>Invoices</h2>
        </div>
        {invoices.length === 0 ? (
          <p className="empty-note">None yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Number</th>
                  <th>Date</th>
                  <th>Amount</th>
                  <th>Balance</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td>
                      <Link href={`/invoices/${inv.id}`} className="section-link">
                        {inv.number}
                      </Link>
                    </td>
                    <td>{new Date(inv.createdAt).toLocaleDateString()}</td>
                    <td>
                      {CURRENCY_SYMBOLS[inv.currency as Currency] || inv.currency} {fmt(inv.amount)}
                    </td>
                    <td>
                      {CURRENCY_SYMBOLS[inv.currency as Currency] || inv.currency} {fmt(inv.balance)}
                    </td>
                    <td>
                      <StatusPill status={inv.status} />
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
          <h2>Receipts</h2>
        </div>
        {(receipts ?? []).length === 0 ? (
          <p className="empty-note">None yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Number</th>
                  <th>Invoice</th>
                  <th>Amount</th>
                  <th>Payment method</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {(receipts ?? []).map((r) => (
                  <tr key={r.id}>
                    <td>{r.number}</td>
                    <td>{r.invoice_ref || "—"}</td>
                    <td>
                      {CURRENCY_SYMBOLS[r.currency as Currency] || r.currency} {fmt(Number(r.amount))}
                    </td>
                    <td>{r.payment_method || "—"}</td>
                    <td>{new Date(r.created_at).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

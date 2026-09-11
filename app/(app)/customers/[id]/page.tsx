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

  const { data: customer } = await supabase
    .from("customers")
    .select("id, company, customer_id, customer_code, name, phone, email, created_at, starting_balance_minor, starting_balance_currency")
    .eq("id", id)
    .single();

  if (!customer) notFound();

  const [allInvoices, { data: receipts }, { data: units }] = await Promise.all([
    getInvoicesList(supabase, { company: customer.company }),
    supabase
      .from("documents")
      .select("id, number, invoice_ref, amount_minor, currency, payment_method, created_at")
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

  // Starting balance nets against invoice balance/status now (oldest
  // invoice first, same currency only) -- inv.paid above already reflects
  // whatever got applied. What's left here is only the part that hasn't
  // been absorbed by an invoice yet, so it's never shown twice.
  const sameCurrencyInvoiceTotal = invoices
    .filter((inv) => inv.currency === customer.starting_balance_currency)
    .reduce((sum, inv) => sum + inv.amount, 0);
  const startingBalanceMajor = customer.starting_balance_minor / 100;
  const unappliedStartingBalance = Math.max(startingBalanceMajor - sameCurrencyInvoiceTotal, 0);

  return (
    <>
      <PageHeader
        title={customer.name}
        description={`${customer.customer_id} · ${customer.customer_code} · ${BRANDS[customer.company as Company].account}`}
      />

      <CustomerEditClient customer={customer} />

      <div className="panel">
        <div className="panel-h">
          <span className="n">—</span>
          <h2>Summary</h2>
        </div>
        {totalsByCurrency.size === 0 && unappliedStartingBalance === 0 ? (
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
            {unappliedStartingBalance > 0 && (
              <div className="outstanding-row">
                <span className="outstanding-row-name">Starting balance not yet applied</span>
                <span className="outstanding-row-value" style={{ fontSize: 12.5, fontWeight: 600 }}>
                  {CURRENCY_SYMBOLS[customer.starting_balance_currency as Currency] || customer.starting_balance_currency}{" "}
                  {fmt(unappliedStartingBalance)} — will apply to their next invoice in this currency
                </span>
              </div>
            )}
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
                      {CURRENCY_SYMBOLS[r.currency as Currency] || r.currency} {fmt(r.amount_minor / 100)}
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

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

  const { data: developerCustomer } = await supabase
    .from("customers")
    .select("id, company, customer_id, customer_code, name, phone, email, created_at, starting_balance_minor, starting_balance_currency")
    .eq("id", id)
    .maybeSingle();

  // Mayvees lives in its own table entirely -- an id that isn't a developer
  // customer might be one of theirs instead.
  const { data: mayveesCustomerRow } = developerCustomer
    ? {
        data: null as {
          id: string;
          client_id: string;
          name: string;
          phone: string | null;
          email: string | null;
          address: string | null;
          created_at: string;
        } | null,
      }
    : await supabase
        .from("mayvees_customers")
        .select("id, client_id, name, phone, email, address, created_at")
        .eq("id", id)
        .maybeSingle();

  if (!developerCustomer && !mayveesCustomerRow) notFound();

  const customer = developerCustomer
    ? developerCustomer
    : {
        id: mayveesCustomerRow!.id,
        company: "mayvees" as const,
        customer_id: mayveesCustomerRow!.client_id,
        customer_code: mayveesCustomerRow!.client_id,
        name: mayveesCustomerRow!.name,
        phone: mayveesCustomerRow!.phone,
        email: mayveesCustomerRow!.email,
        address: mayveesCustomerRow!.address,
        created_at: mayveesCustomerRow!.created_at,
        starting_balance_minor: 0,
        starting_balance_currency: "NGN",
      };
  const isMayvees = customer.company === "mayvees";

  const [allInvoices, receiptsResult, unitsResult] = await Promise.all([
    getInvoicesList(supabase, { company: customer.company }),
    isMayvees
      ? supabase
          .from("mayvees_documents")
          .select("id, number, currency, amount_minor, payment_method, created_at, invoice_id")
          .eq("doc_type", "receipt")
          .eq("customer_ref_id", id)
          .order("created_at", { ascending: false })
      : supabase
          .from("documents")
          .select("id, number, invoice_ref, amount_minor, currency, payment_method, created_at")
          .eq("doc_type", "receipt")
          .eq("customer_ref_id", id)
          .order("created_at", { ascending: false }),
    isMayvees
      ? supabase.from("mayvees_units").select("id, unit_code, unit_type").eq("occupant_customer_id", id).order("unit_code")
      : supabase.from("units").select("id, unit_code, unit_type").eq("customer_id", id).order("unit_code"),
  ]);
  const receipts = receiptsResult.data;

  // The cross-company link is a live join by unit code -- never a stored
  // pointer, so it can't go stale. A Mayvees occupant's counterpart is the
  // Fountain owner of the same physical building; a Fountain owner's
  // counterpart is the Mayvees occupant, if that building is managed.
  const unitCodes = (unitsResult.data ?? []).map((u) => u.unit_code);
  const counterpartByUnitCode = new Map<string, { name: string; refId: string }>();
  if (unitCodes.length) {
    if (isMayvees) {
      const { data: fountainUnits } = await supabase
        .from("units")
        .select("unit_code, customer_id")
        .eq("company", "fountain")
        .in("unit_code", unitCodes);
      const ownerIds = [...new Set((fountainUnits ?? []).map((u) => u.customer_id).filter((v): v is string => !!v))];
      const { data: owners } = ownerIds.length
        ? await supabase.from("customers").select("id, name, customer_id").in("id", ownerIds)
        : { data: [] as { id: string; name: string; customer_id: string }[] };
      const ownerById = new Map((owners ?? []).map((o) => [o.id, o]));
      for (const u of fountainUnits ?? []) {
        const owner = u.customer_id ? ownerById.get(u.customer_id) : null;
        if (owner) counterpartByUnitCode.set(u.unit_code, { name: owner.name, refId: owner.customer_id });
      }
    } else {
      const { data: mayveesUnits } = await supabase
        .from("mayvees_units")
        .select("unit_code, occupant_customer_id")
        .in("unit_code", unitCodes);
      const occupantIds = [...new Set((mayveesUnits ?? []).map((u) => u.occupant_customer_id).filter((v): v is string => !!v))];
      const { data: occupants } = occupantIds.length
        ? await supabase.from("mayvees_customers").select("id, name, client_id").in("id", occupantIds)
        : { data: [] as { id: string; name: string; client_id: string }[] };
      const occupantById = new Map((occupants ?? []).map((o) => [o.id, o]));
      for (const u of mayveesUnits ?? []) {
        const occupant = u.occupant_customer_id ? occupantById.get(u.occupant_customer_id) : null;
        if (occupant) counterpartByUnitCode.set(u.unit_code, { name: occupant.name, refId: occupant.client_id });
      }
    }
  }
  const units = (unitsResult.data ?? []).map((u) => ({
    ...u,
    counterpart: counterpartByUnitCode.get(u.unit_code) ?? null,
  }));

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
        actions={
          customer.company === "fountain" || customer.company === "forefront" || customer.company === "mayvees" ? (
            <Link href={`/customers/${customer.id}/statement`} className="btn-secondary">
              Statement of Account
            </Link>
          ) : undefined
        }
      />

      <CustomerEditClient customer={customer} table={isMayvees ? "mayvees_customers" : "customers"} />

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
          <h2>{isMayvees ? "Unit Numbers" : "Project Codes"}</h2>
        </div>
        {(units ?? []).length === 0 ? (
          <p className="empty-note">No units on file for this customer.</p>
        ) : (
          <div className="outstanding-rows">
            {units.map((u) => (
              <div className="outstanding-row" key={u.id}>
                <span className="outstanding-row-name">{u.unit_code}</span>
                <span style={{ fontSize: 12.5, color: "var(--muted)" }}>
                  {u.unit_type || "—"}
                  {u.counterpart &&
                    (isMayvees
                      ? ` · Owner: ${u.counterpart.name} (${u.counterpart.refId})`
                      : ` · Managed by Mayvees · Occupant: ${u.counterpart.name} (${u.counterpart.refId})`)}
                </span>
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
                      <StatusPill status={inv.status} paid={inv.paid} total={inv.amount} />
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
                    <td>
                      {"invoice_ref" in r
                        ? r.invoice_ref || "—"
                        : invoices.find((inv) => inv.id === r.invoice_id)?.number || "—"}
                    </td>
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

import { BRANDS, CURRENCY_SYMBOLS, fmt, type Company, type Currency } from "@/lib/billing-format";

interface ReceiptRow {
  id: string;
  number: string;
  customer: string;
  company: string;
  amount: number;
  currency: string;
  created_at: string;
  relationship_manager_id: string | null;
}

interface Manager {
  id: string;
  name: string;
}

/**
 * Income here is receipts only, not invoices -- relationship_manager_id is
 * only ever stamped on a receipt (the moment money is actually collected),
 * never on an invoice. So "total collected" falls out of the existing data
 * with no new column needed.
 */
export default function RelationshipManagerIncome({
  managers,
  receipts,
}: {
  managers: Manager[];
  receipts: ReceiptRow[];
}) {
  const byManager = new Map<string, ReceiptRow[]>();
  for (const r of receipts) {
    const key = r.relationship_manager_id ?? "unassigned";
    const list = byManager.get(key) || [];
    list.push(r);
    byManager.set(key, list);
  }

  const rows = [
    ...managers.map((m) => ({ id: m.id, name: m.name, receipts: byManager.get(m.id) || [] })),
    ...(byManager.has("unassigned")
      ? [{ id: "unassigned", name: "Unassigned", receipts: byManager.get("unassigned")! }]
      : []),
  ];

  return (
    <div className="panel">
      <div className="panel-h">
        <span className="n">—</span>
        <h2>Relationship manager income</h2>
      </div>
      <p className="empty-note" style={{ marginBottom: 13 }}>
        Total amount collected on receipts attributed to each relationship manager.
      </p>
      {rows.length === 0 ? (
        <p className="empty-note">No receipts recorded yet.</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {rows.map((row) => {
            const totalsByCurrency = new Map<string, number>();
            for (const r of row.receipts) {
              totalsByCurrency.set(r.currency, (totalsByCurrency.get(r.currency) || 0) + Number(r.amount));
            }
            return (
              <details key={row.id} className="panel" style={{ padding: "13px 17px" }}>
                <summary style={{ cursor: "pointer", display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                  <span style={{ fontWeight: 600 }}>{row.name}</span>
                  <span style={{ fontSize: 12.5, color: "var(--muted)" }}>
                    {row.receipts.length === 0
                      ? "No receipts yet"
                      : Array.from(totalsByCurrency.entries())
                          .map(([cur, amt]) => `${CURRENCY_SYMBOLS[cur as Currency] || cur} ${fmt(amt)}`)
                          .join(" · ")}
                    {row.receipts.length > 0 ? ` · ${row.receipts.length} receipt${row.receipts.length === 1 ? "" : "s"}` : ""}
                  </span>
                </summary>
                {row.receipts.length > 0 && (
                  <div className="table-wrap" style={{ marginTop: 11 }}>
                    <table className="data">
                      <thead>
                        <tr>
                          <th>Receipt No.</th>
                          <th>Customer</th>
                          <th>Company</th>
                          <th>Amount</th>
                          <th>Date</th>
                        </tr>
                      </thead>
                      <tbody>
                        {row.receipts
                          .slice()
                          .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
                          .map((r) => (
                            <tr key={r.id}>
                              <td>{r.number}</td>
                              <td>{r.customer}</td>
                              <td>{BRANDS[r.company as Company]?.account || r.company}</td>
                              <td>
                                {CURRENCY_SYMBOLS[r.currency as Currency] || r.currency} {fmt(Number(r.amount))}
                              </td>
                              <td>{new Date(r.created_at).toLocaleDateString()}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </details>
            );
          })}
        </div>
      )}
    </div>
  );
}

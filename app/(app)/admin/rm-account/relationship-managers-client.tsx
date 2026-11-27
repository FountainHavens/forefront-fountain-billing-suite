"use client";

import { useState, type FormEvent, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { BRANDS, CURRENCY_SYMBOLS, fmt, type Company, type Currency } from "@/lib/billing-format";
import { buildQuery } from "@/lib/query-string";
import { DownloadIcon } from "@/components/icons";

interface RelationshipManager {
  id: string;
  name: string;
}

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

export default function RelationshipManagersClient({
  managers,
  receipts,
  exportFilters,
}: {
  managers: RelationshipManager[];
  receipts: ReceiptRow[];
  /** The page's current company/date filters, carried into each row's own
   *  export link so exporting one RM doesn't silently drop them. */
  exportFilters: { company?: string; from?: string; to?: string };
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);

    const supabase = createClient();
    const { error: insertError } = await supabase.from("relationship_managers").insert({ name: name.trim() });

    setBusy(false);
    if (insertError) {
      setError(insertError.message);
      return;
    }
    setName("");
    router.refresh();
  }

  async function handleDelete(e: MouseEvent, id: string) {
    e.preventDefault();
    e.stopPropagation();
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const { error: deleteError } = await supabase.from("relationship_managers").delete().eq("id", id);
    setBusy(false);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    router.refresh();
  }

  const byManager = new Map<string, ReceiptRow[]>();
  for (const r of receipts) {
    const key = r.relationship_manager_id ?? "unassigned";
    const list = byManager.get(key) || [];
    list.push(r);
    byManager.set(key, list);
  }

  const rows = [
    ...managers.map((m) => ({ id: m.id, name: m.name, receipts: byManager.get(m.id) || [], deletable: true })),
    ...(byManager.has("unassigned")
      ? [{ id: "unassigned", name: "Unassigned", receipts: byManager.get("unassigned")!, deletable: false }]
      : []),
  ];

  return (
    <div className="panel">
      <div className="panel-h">
        <span className="n">—</span>
        <h2>Relationship managers</h2>
      </div>
      <form onSubmit={handleAdd} style={{ display: "flex", gap: 10, alignItems: "end", marginBottom: 17 }}>
        <div className="field" style={{ flex: 1 }}>
          <label htmlFor="rmName">Name</label>
          <input id="rmName" required value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <button type="submit" className="btn-primary" disabled={busy} style={{ width: "auto", padding: "11px 20px" }}>
          Add
        </button>
      </form>
      {error && (
        <p className="err" style={{ display: "block" }}>
          {error}
        </p>
      )}
      {rows.length === 0 ? (
        <p className="empty-note">No relationship managers added yet.</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {rows.map((row) => {
            const totalsByCurrency = new Map<string, number>();
            for (const r of row.receipts) {
              totalsByCurrency.set(r.currency, (totalsByCurrency.get(r.currency) || 0) + Number(r.amount));
            }
            return (
              <details key={row.id} className="panel" style={{ padding: "13px 17px" }}>
                <summary style={{ cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <span style={{ fontWeight: 600 }}>{row.name}</span>
                  <span style={{ display: "flex", alignItems: "center", gap: 14 }}>
                    <span style={{ fontSize: 12.5, color: "var(--muted)" }}>
                      {row.receipts.length === 0
                        ? "No receipts yet"
                        : Array.from(totalsByCurrency.entries())
                            .map(([cur, amt]) => `${CURRENCY_SYMBOLS[cur as Currency] || cur} ${fmt(amt)}`)
                            .join(" · ")}
                      {row.receipts.length > 0 ? ` · ${row.receipts.length} receipt${row.receipts.length === 1 ? "" : "s"}` : ""}
                    </span>
                    {row.receipts.length > 0 && (
                      <Link
                        href={`/api/rm-account/export${buildQuery({ ...exportFilters, rm: row.id })}`}
                        className="btn-secondary"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <DownloadIcon />
                        Export
                      </Link>
                    )}
                    {row.deletable && (
                      <button type="button" className="btn-secondary" disabled={busy} onClick={(e) => handleDelete(e, row.id)}>
                        Delete
                      </button>
                    )}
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

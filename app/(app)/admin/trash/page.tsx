import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/PageHeader";
import RestoreButton from "@/components/RestoreButton";
import { BRANDS, CURRENCY_SYMBOLS, fmt, type Company, type Currency } from "@/lib/billing-format";

export default async function TrashPage() {
  const supabase = await createClient();

  const [
    { data: docs },
    { data: mvDocs },
    { data: customers },
    { data: mvCustomers },
    { data: profiles },
  ] = await Promise.all([
    supabase
      .from("documents_all")
      .select("id, number, doc_type, company, customer, amount_minor, currency, deleted_at, deleted_by")
      .not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false }),
    supabase
      .from("mayvees_documents_all")
      .select("id, number, doc_type, customer, amount_minor, currency, deleted_at, deleted_by")
      .not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false }),
    supabase
      .from("customers_all")
      .select("id, company, name, customer_id, deleted_at, deleted_by")
      .not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false }),
    supabase
      .from("mayvees_customers_all")
      .select("id, name, client_id, deleted_at, deleted_by")
      .not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false }),
    supabase.from("profiles").select("id, full_name"),
  ]);

  const nameById = new Map((profiles ?? []).map((p) => [p.id, p.full_name]));

  const documentRows = [
    ...(docs ?? []).map((d) => ({ ...d, table: "documents" as const, companyLabel: BRANDS[d.company as Company]?.account || d.company })),
    ...(mvDocs ?? []).map((d) => ({ ...d, table: "mayvees_documents" as const, companyLabel: BRANDS.mayvees.account })),
  ].sort((a, b) => new Date(b.deleted_at!).getTime() - new Date(a.deleted_at!).getTime());

  const customerRows = [
    ...(customers ?? []).map((c) => ({
      ...c,
      table: "customers" as const,
      companyLabel: BRANDS[c.company as Company]?.account || c.company,
      code: c.customer_id,
    })),
    ...(mvCustomers ?? []).map((c) => ({
      ...c,
      table: "mayvees_customers" as const,
      companyLabel: BRANDS.mayvees.account,
      code: c.client_id,
    })),
  ].sort((a, b) => new Date(b.deleted_at!).getTime() - new Date(a.deleted_at!).getTime());

  return (
    <>
      <PageHeader
        title="Trash"
        description="Deleted documents and customers land here first -- nothing is destroyed until it's restored, or forever, whichever comes never."
      />

      <div className="panel">
        <div className="panel-h">
          <span className="n">—</span>
          <h2>Documents</h2>
        </div>
        {documentRows.length === 0 ? (
          <p className="empty-note">Nothing in the trash.</p>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Number</th>
                  <th>Company</th>
                  <th>Customer</th>
                  <th>Amount</th>
                  <th>Deleted</th>
                  <th>Deleted by</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {documentRows.map((d) => (
                  <tr key={d.id}>
                    <td style={{ textTransform: "capitalize" }}>
                      {d.number} <span style={{ color: "var(--muted)", fontSize: 11.5 }}>({d.doc_type})</span>
                    </td>
                    <td>{d.companyLabel}</td>
                    <td>{d.customer}</td>
                    <td>
                      {CURRENCY_SYMBOLS[d.currency as Currency] || d.currency} {fmt(d.amount_minor / 100)}
                    </td>
                    <td>{new Date(d.deleted_at!).toLocaleString()}</td>
                    <td>{nameById.get(d.deleted_by ?? "") || "—"}</td>
                    <td>
                      <RestoreButton id={d.id} table={d.table} label={d.number} />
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
          <h2>Customers</h2>
        </div>
        {customerRows.length === 0 ? (
          <p className="empty-note">Nothing in the trash.</p>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>ID</th>
                  <th>Company</th>
                  <th>Deleted</th>
                  <th>Deleted by</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {customerRows.map((c) => (
                  <tr key={c.id}>
                    <td>{c.name}</td>
                    <td>{c.code}</td>
                    <td>{c.companyLabel}</td>
                    <td>{new Date(c.deleted_at!).toLocaleString()}</td>
                    <td>{nameById.get(c.deleted_by ?? "") || "—"}</td>
                    <td>
                      <RestoreButton id={c.id} table={c.table} label={c.name} />
                    </td>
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

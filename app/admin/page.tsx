import { createClient } from "@/lib/supabase/server";
import Masthead from "@/components/Masthead";
import { APP_NAME } from "@/lib/billing-format";
import { FilterIcon } from "@/components/icons";
import ExportCsvButton from "./export-csv-button";

const COMPANY_LABELS: Record<string, string> = {
  forefront: "Forefront Development Ltd",
  fountain: "Fountain Havens Ltd",
};

interface SearchParams {
  staff?: string;
  company?: string;
  from?: string;
  to?: string;
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const supabase = await createClient();

  const { data: staffList } = await supabase
    .from("profiles")
    .select("id, full_name")
    .order("full_name");

  let query = supabase
    .from("documents")
    .select("id, staff_id, company, doc_type, number, customer, amount, currency, created_at")
    .order("created_at", { ascending: false });

  if (params.staff) query = query.eq("staff_id", params.staff);
  if (params.company) query = query.eq("company", params.company);
  if (params.from) query = query.gte("created_at", params.from);
  if (params.to) query = query.lte("created_at", `${params.to}T23:59:59`);

  const { data: documents, error } = await query;

  const nameById = new Map((staffList ?? []).map((s) => [s.id, s.full_name]));

  const rows = (documents ?? []).map((d) => ({
    ...d,
    staffName: nameById.get(d.staff_id) || d.staff_id,
    companyLabel: COMPANY_LABELS[d.company] || d.company,
  }));

  const hasFilters = Boolean(params.staff || params.company || params.from || params.to);

  return (
    <div className="theme">
      <Masthead title={APP_NAME} subtitle="Admin · document log" />
      <div className="wrap" style={{ gridTemplateColumns: "1fr" }}>
        <section>
          <div className="panel">
            <div className="panel-h" style={{ justifyContent: "space-between", display: "flex", width: "100%" }}>
              <div style={{ display: "flex", gap: 9, alignItems: "baseline" }}>
                <span className="n">—</span>
                <h2>Filters</h2>
              </div>
              <ExportCsvButton rows={rows} />
            </div>
            <form method="get" style={{ display: "flex", flexWrap: "wrap", gap: 13, alignItems: "end" }}>
              <div className="field" style={{ width: 200 }}>
                <label htmlFor="staff">Staff</label>
                <select id="staff" name="staff" defaultValue={params.staff || ""}>
                  <option value="">All</option>
                  {(staffList ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field" style={{ width: 220 }}>
                <label htmlFor="company">Company</label>
                <select id="company" name="company" defaultValue={params.company || ""}>
                  <option value="">All</option>
                  <option value="forefront">Forefront Development Ltd</option>
                  <option value="fountain">Fountain Havens Ltd</option>
                </select>
              </div>

              <div className="field" style={{ width: 160 }}>
                <label htmlFor="from">From</label>
                <input id="from" type="date" name="from" defaultValue={params.from || ""} />
              </div>

              <div className="field" style={{ width: 160 }}>
                <label htmlFor="to">To</label>
                <input id="to" type="date" name="to" defaultValue={params.to || ""} />
              </div>

              <button type="submit" className="btn-secondary">
                <FilterIcon />
                Filter
              </button>
              {hasFilters && (
                <a href="/admin" className="hint" style={{ marginBottom: 11 }}>
                  Clear
                </a>
              )}
            </form>
          </div>

          {error && <p className="err" style={{ display: "block" }}>{error.message}</p>}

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
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td>{new Date(row.created_at).toLocaleString()}</td>
                    <td>{row.companyLabel}</td>
                    <td style={{ textTransform: "capitalize" }}>{row.doc_type}</td>
                    <td>{row.number}</td>
                    <td>{row.customer}</td>
                    <td>
                      {row.currency} {Number(row.amount).toLocaleString()}
                    </td>
                    <td>{row.staffName}</td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={7} style={{ textAlign: "center", color: "var(--muted)", padding: "28px 14px" }}>
                      No documents match these filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}

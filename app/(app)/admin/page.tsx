import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/PageHeader";
import DeleteDocumentButton from "@/components/DeleteDocumentButton";
import { BRANDS, type Company } from "@/lib/billing-format";
import { FilterIcon } from "@/components/icons";
import ExportCsvButton from "./export-csv-button";

interface SearchParams {
  staff?: string;
  company?: string;
  type?: string;
  customer?: string;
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

  const wantsDeveloperRows = params.company !== "mayvees";
  const wantsMayveesRows = !params.company || params.company === "mayvees";

  let query = supabase
    .from("documents")
    .select("id, staff_id, company, doc_type, number, customer, amount_minor, currency, created_at, pdf_path")
    .order("created_at", { ascending: false });

  if (params.staff) query = query.eq("staff_id", params.staff);
  if (params.company) query = query.eq("company", params.company);
  if (params.type) query = query.eq("doc_type", params.type);
  if (params.customer) query = query.ilike("customer", `%${params.customer}%`);
  if (params.from) query = query.gte("created_at", params.from);
  if (params.to) query = query.lte("created_at", `${params.to}T23:59:59`);

  // Mayvees lives in its own table entirely.
  let mayveesQuery = supabase
    .from("mayvees_documents")
    .select("id, staff_id, doc_type, number, customer, amount_minor, currency, created_at, pdf_path")
    .order("created_at", { ascending: false });
  if (params.staff) mayveesQuery = mayveesQuery.eq("staff_id", params.staff);
  if (params.type) mayveesQuery = mayveesQuery.eq("doc_type", params.type);
  if (params.customer) mayveesQuery = mayveesQuery.ilike("customer", `%${params.customer}%`);
  if (params.from) mayveesQuery = mayveesQuery.gte("created_at", params.from);
  if (params.to) mayveesQuery = mayveesQuery.lte("created_at", `${params.to}T23:59:59`);

  const [{ data: documents, error }, mayveesResult] = await Promise.all([
    wantsDeveloperRows ? query : Promise.resolve({ data: [], error: null }),
    wantsMayveesRows ? mayveesQuery : Promise.resolve({ data: [], error: null }),
  ]);

  const nameById = new Map((staffList ?? []).map((s) => [s.id, s.full_name]));

  const developerRows = (documents ?? []).map((d) => ({
    ...d,
    amount: d.amount_minor / 100,
    staffName: nameById.get(d.staff_id) || d.staff_id,
    companyLabel: BRANDS[d.company as Company]?.account || d.company,
    table: "documents" as const,
  }));
  const mayveesRows = (mayveesResult.data ?? []).map((d) => ({
    ...d,
    company: "mayvees" as const,
    amount: d.amount_minor / 100,
    staffName: nameById.get(d.staff_id) || d.staff_id,
    companyLabel: BRANDS.mayvees.account,
    table: "mayvees_documents" as const,
  }));
  const rows = [...developerRows, ...mayveesRows].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  const hasFilters = Boolean(
    params.staff || params.company || params.type || params.customer || params.from || params.to
  );

  return (
    <div className="theme">
      <PageHeader title="Audit Log" description="Every generated invoice and receipt, in one append-only log." />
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
                  <option value="mayvees">Mayvees Facility Management Company</option>
                </select>
              </div>

              <div className="field" style={{ width: 200 }}>
                <label htmlFor="type">Type</label>
                <select id="type" name="type" defaultValue={params.type || ""}>
                  <option value="">All</option>
                  <option value="invoice">Invoice</option>
                  <option value="receipt">Receipt</option>
                </select>
              </div>

              <div className="field" style={{ width: 200 }}>
                <label htmlFor="customer">Customer name</label>
                <input
                  id="customer"
                  type="text"
                  name="customer"
                  placeholder="Search name"
                  defaultValue={params.customer || ""}
                />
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
                <Link href="/admin" className="hint" style={{ marginBottom: 11 }}>
                  Clear
                </Link>
              )}
            </form>
          </div>

          {error && <p className="err" style={{ display: "block" }}>{error.message}</p>}

          <div className="panel">
            {rows.length === 0 ? (
              <p className="empty-note">No documents match these filters.</p>
            ) : (
              <div className="timeline">
                {rows.map((row) => (
                  <div className="timeline-item" key={row.id}>
                    <div className="timeline-rail">
                      <span className="timeline-dot" />
                    </div>
                    <div className="timeline-body">
                      <div className="timeline-row">
                        <p className="timeline-title">
                          <strong>{row.staffName}</strong>{" "}
                          {row.doc_type === "invoice" ? "generated an invoice" : "recorded a receipt"}
                        </p>
                        <span className="timeline-time">{new Date(row.created_at).toLocaleString()}</span>
                      </div>
                      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 10 }}>
                        <p className="timeline-meta">
                          <Link href={`/${row.doc_type === "invoice" ? "invoices" : "receipts"}/${row.id}`} className="section-link">
                            {row.number}
                          </Link>{" "}
                          · {row.companyLabel} · {row.customer} · {row.currency} {Number(row.amount).toLocaleString()}
                        </p>
                        <DeleteDocumentButton documentId={row.id} pdfPath={row.pdf_path} number={row.number} table={row.table} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

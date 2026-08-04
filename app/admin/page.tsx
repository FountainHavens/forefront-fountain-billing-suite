import { createClient } from "@/lib/supabase/server";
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

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">
          Document log
        </h1>
        <ExportCsvButton rows={rows} />
      </div>

      <form method="get" className="flex flex-wrap items-end gap-3 rounded-md border border-zinc-200 p-4 dark:border-zinc-800">
        <label className="space-y-1 text-sm">
          <span className="block font-medium text-zinc-700 dark:text-zinc-300">Staff</span>
          <select name="staff" defaultValue={params.staff || ""} className={selectClass}>
            <option value="">All</option>
            {(staffList ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.full_name}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1 text-sm">
          <span className="block font-medium text-zinc-700 dark:text-zinc-300">Company</span>
          <select name="company" defaultValue={params.company || ""} className={selectClass}>
            <option value="">All</option>
            <option value="forefront">Forefront Development Ltd</option>
            <option value="fountain">Fountain Havens Ltd</option>
          </select>
        </label>

        <label className="space-y-1 text-sm">
          <span className="block font-medium text-zinc-700 dark:text-zinc-300">From</span>
          <input type="date" name="from" defaultValue={params.from || ""} className={selectClass} />
        </label>

        <label className="space-y-1 text-sm">
          <span className="block font-medium text-zinc-700 dark:text-zinc-300">To</span>
          <input type="date" name="to" defaultValue={params.to || ""} className={selectClass} />
        </label>

        <button
          type="submit"
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white dark:bg-zinc-50 dark:text-zinc-900"
        >
          Filter
        </button>
        {(params.staff || params.company || params.from || params.to) && (
          <a href="/admin" className="text-sm text-zinc-500 underline dark:text-zinc-400">
            Clear
          </a>
        )}
      </form>

      {error && (
        <p className="text-sm text-red-600 dark:text-red-400">{error.message}</p>
      )}

      <div className="overflow-x-auto rounded-md border border-zinc-200 dark:border-zinc-800">
        <table className="w-full text-left text-sm">
          <thead className="bg-zinc-50 dark:bg-zinc-900">
            <tr>
              <Th>Time</Th>
              <Th>Company</Th>
              <Th>Type</Th>
              <Th>Number</Th>
              <Th>Customer</Th>
              <Th>Amount</Th>
              <Th>Staff</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-zinc-200 dark:border-zinc-800">
                <Td>{new Date(row.created_at).toLocaleString()}</Td>
                <Td>{row.companyLabel}</Td>
                <Td className="capitalize">{row.doc_type}</Td>
                <Td>{row.number}</Td>
                <Td>{row.customer}</Td>
                <Td>
                  {row.currency} {Number(row.amount).toLocaleString()}
                </Td>
                <Td>{row.staffName}</Td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-zinc-500 dark:text-zinc-400">
                  No documents match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const selectClass =
  "rounded-md border border-zinc-300 px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900";

function Th({ children }: { children: React.ReactNode }) {
  return <th className="px-3 py-2 font-medium text-zinc-600 dark:text-zinc-400">{children}</th>;
}

function Td({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <td className={`px-3 py-2 ${className}`}>{children}</td>;
}

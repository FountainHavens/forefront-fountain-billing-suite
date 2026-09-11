import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/PageHeader";
import RelationshipManagerIncome from "@/components/RelationshipManagerIncome";
import RelationshipManagersClient from "./relationship-managers-client";
import { FilterIcon, DownloadIcon } from "@/components/icons";
import { BRANDS, COMPANY_LIST } from "@/lib/billing-format";
import { currentMonthRange, currentQuarterRange, dayBounds } from "@/lib/date-range";
import { buildQuery } from "@/lib/query-string";

interface SearchParams {
  company?: string;
  from?: string;
  to?: string;
}

export default async function RmAccountPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const supabase = await createClient();

  const { gte, lte } = dayBounds(params.from, params.to);

  let receiptsQuery = supabase
    .from("documents")
    .select("id, number, customer, company, amount_minor, currency, created_at, relationship_manager_id")
    // Income is receipts only -- relationship_manager_id is only ever
    // stamped on a receipt (the moment money is collected), never on an
    // invoice, so doc_type is pinned to "receipt" here on purpose. A
    // customer's starting balance never creates a receipt row either, so
    // it can never leak into this total.
    .eq("doc_type", "receipt");
  if (params.company) receiptsQuery = receiptsQuery.eq("company", params.company);
  if (gte) receiptsQuery = receiptsQuery.gte("created_at", gte);
  if (lte) receiptsQuery = receiptsQuery.lte("created_at", lte);

  const [{ data: managers }, { data: receipts }] = await Promise.all([
    supabase.from("relationship_managers").select("id, name").order("name"),
    receiptsQuery,
  ]);

  const hasFilters = Boolean(params.company || params.from || params.to);
  const monthRange = currentMonthRange();
  const quarterRange = currentQuarterRange();

  return (
    <div className="theme">
      <PageHeader
        title="RM Account"
        description="Everything relationship-manager-related: the team list and the income they've brought in."
        actions={
          <Link
            href={`/api/rm-account/export${buildQuery({ company: params.company, from: params.from, to: params.to })}`}
            className="btn-secondary"
          >
            <DownloadIcon />
            Export CSV
          </Link>
        }
      />

      <RelationshipManagersClient managers={managers ?? []} />

      <div className="panel">
        <form method="get" style={{ display: "flex", flexWrap: "wrap", gap: 13, alignItems: "end" }}>
          <div className="field" style={{ width: 200 }}>
            <label htmlFor="company">Company</label>
            <select id="company" name="company" defaultValue={params.company || ""}>
              <option value="">All companies</option>
              {COMPANY_LIST.map((c) => (
                <option key={c} value={c}>
                  {BRANDS[c].account}
                </option>
              ))}
            </select>
          </div>
          <div className="field" style={{ width: 160 }}>
            <label htmlFor="from">From</label>
            <input id="from" name="from" type="date" defaultValue={params.from || ""} />
          </div>
          <div className="field" style={{ width: 160 }}>
            <label htmlFor="to">To</label>
            <input id="to" name="to" type="date" defaultValue={params.to || ""} />
          </div>
          <button type="submit" className="btn-secondary">
            <FilterIcon />
            Filter
          </button>
          {hasFilters && (
            <Link href="/admin/rm-account" className="hint" style={{ marginBottom: 11 }}>
              Clear
            </Link>
          )}
        </form>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 15, marginTop: 15, fontSize: 12.5 }}>
          <Link href={`/admin/rm-account${buildQuery({ company: params.company })}`} className="section-link">
            All time
          </Link>
          <Link
            href={`/admin/rm-account${buildQuery({ company: params.company, from: monthRange.from, to: monthRange.to })}`}
            className="section-link"
          >
            This month
          </Link>
          <Link
            href={`/admin/rm-account${buildQuery({ company: params.company, from: quarterRange.from, to: quarterRange.to })}`}
            className="section-link"
          >
            This quarter
          </Link>
        </div>
      </div>

      <RelationshipManagerIncome
        managers={managers ?? []}
        receipts={(receipts ?? []).map((r) => ({ ...r, amount: r.amount_minor / 100 }))}
      />
    </div>
  );
}

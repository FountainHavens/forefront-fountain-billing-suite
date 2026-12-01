import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getInvoicesList } from "@/lib/invoice-balances";
import { buildStatementGroups, type StatementEntry, type StatementCurrencyGroup } from "@/lib/statement";
import { CURRENCY_SYMBOLS, documentFilename, fmt, formatShortDate, type Currency } from "@/lib/billing-format";
import StatementToolbar from "@/components/StatementToolbar";

/**
 * The browser's "Save as PDF" dialog (this page's only PDF path, via
 * window.print()) defaults the save filename to the document title. The
 * root layout's static `metadata.title` (APP_NAME) otherwise wins on every
 * page, so this per-page `generateMetadata` is what actually lets the
 * statement carry the customer's name, the same `{Brand}_{Type}_
 * {CustomerName}...` naming the real invoice/receipt downloads use -- a
 * plain `<title>` rendered in the page body (tried first) does not override
 * it; only the Metadata API does.
 */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const supabase = await createClient();

  const { data: developerCustomer } = await supabase.from("customers").select("company, name").eq("id", id).maybeSingle();
  if (developerCustomer) {
    return {
      title: documentFilename({
        company: developerCustomer.company,
        type: "statement",
        customerName: developerCustomer.name,
        number: "",
      }),
    };
  }

  const { data: mayveesCustomer } = await supabase.from("mayvees_customers").select("name").eq("id", id).maybeSingle();
  if (mayveesCustomer) {
    return { title: documentFilename({ company: "mayvees", type: "statement", customerName: mayveesCustomer.name, number: "" }) };
  }

  return {};
}

/**
 * The info box / ledger table / totals block are identical content across
 * every company's statement -- only the surrounding letterhead chrome
 * (sidebar vs. banner, footer text vs. footer image) differs. Shared here
 * so the two templates can never drift apart on what data they show.
 */
function StatementBody({
  customer,
  property,
  unitCode,
  group,
  creditClassName,
  thirdLabel = "Purchase Price",
}: {
  customer: { name: string; customer_id: string };
  property: string;
  unitCode: string;
  group: StatementCurrencyGroup;
  creditClassName?: string;
  thirdLabel?: string;
}) {
  const symbol = CURRENCY_SYMBOLS[group.currency as Currency] || group.currency;
  return (
    <>
      <div className="statement-info">
        <div className="row single">
          <span className="k">Customer Name</span>
          <span className="v">{customer.name}</span>
        </div>
        <div className="row">
          <span className="k">Property</span>
          <span className="v">{property}</span>
          <span className="k">Customer ID</span>
          <span className="v">{customer.customer_id}</span>
        </div>
        <div className="row">
          <span className="k">Unit No.</span>
          <span className="v">{unitCode}</span>
          <span className="k">{thirdLabel}</span>
          <span className="v">
            {symbol}
            {fmt(group.totalDebitMinor / 100)}
          </span>
        </div>
      </div>

      <table className="statement-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Description</th>
            <th>Ref.</th>
            <th className="num">Debit</th>
            <th className="num">Credit</th>
            <th className="num">Balance</th>
          </tr>
        </thead>
        <tbody>
          {group.showOpeningBalanceRow && (
            <tr>
              <td>{formatShortDate(group.periodFrom)}</td>
              <td>Balance brought forward</td>
              <td>—</td>
              <td className="num">—</td>
              <td className="num">—</td>
              <td className="num balance">
                {symbol}
                {fmt(group.openingBalanceMinor / 100)}
              </td>
            </tr>
          )}
          {group.rows.map((row, i) => (
            <tr key={i}>
              <td>{formatShortDate(row.date)}</td>
              <td>{row.description}</td>
              <td>{row.ref}</td>
              <td className="num">{row.debitMinor > 0 ? `${symbol}${fmt(row.debitMinor / 100)}` : "—"}</td>
              <td className={`num${row.creditMinor > 0 && creditClassName ? ` ${creditClassName}` : ""}`}>
                {row.creditMinor > 0 ? `${symbol}${fmt(row.creditMinor / 100)}` : "—"}
              </td>
              <td className="num balance">
                {symbol}
                {fmt(row.balanceMinor / 100)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="statement-foot-row">
        <p className="statement-note">
          NB: Please review this statement and report any discrepancy within 14 days. Kindly quote your Customer ID
          on all payments. Thank you for doing business with us.
        </p>

        <div className="statement-totals">
          <div className="line">
            <span>Total Invoice</span>
            <span>
              {symbol}
              {fmt(group.totalDebitMinor / 100)}
            </span>
          </div>
          <div className="line">
            <span>Total Receipt</span>
            <span>
              {symbol}
              {fmt(group.totalCreditMinor / 100)}
            </span>
          </div>
          <div className="due">
            <span>Balance Due</span>
            <span>
              {symbol}
              {fmt(group.closingBalanceMinor / 100)}
            </span>
          </div>
        </div>
      </div>
    </>
  );
}

/**
 * Rendered twice per company: once as an invisible `<tfoot>` spacer (so the
 * browser's table pagination reserves this exact height at the bottom of
 * every printed page, not just the last) and once as the real, visible
 * `position: fixed` footer (so it's glued to the true bottom edge of every
 * page, including a short last page). Sharing this markup keeps the two in
 * sync automatically -- no hand-measured height to keep up to date.
 */
function MayveesFooterLines() {
  return (
    <>
      <span>Mayvees Facility Management Company</span>
      <span>37b Landbridge Avenue, Oniru, Victoria Island, Lagos</span>
      <span>mayveesfmcl@gmail.com &nbsp;·&nbsp; +234 805 581 6370</span>
    </>
  );
}

function FountainFooterLines() {
  return (
    <>
      <span>Fountain Havens</span>
      <span>Thank you for your business ◆ Please retain for your records</span>
    </>
  );
}

export default async function CustomerStatementPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string; to?: string; project?: string }>;
}) {
  const { id } = await params;
  const { from, to, project: projectFilter } = await searchParams;
  const supabase = await createClient();

  const SUPPORTED_COMPANIES = ["fountain", "forefront", "mayvees"];

  // Mayvees lives in its own table entirely (see customers/[id]/page.tsx) --
  // an id that isn't a developer customer might be one of theirs instead.
  const { data: developerCustomer } = await supabase
    .from("customers")
    .select("id, company, customer_id, customer_code, name, email, starting_balance_minor, starting_balance_currency, created_at")
    .eq("id", id)
    .maybeSingle();

  const { data: mayveesCustomerRow } = developerCustomer
    ? { data: null as { id: string; client_id: string; name: string; email: string | null; created_at: string } | null }
    : await supabase.from("mayvees_customers").select("id, client_id, name, email, created_at").eq("id", id).maybeSingle();

  if (!developerCustomer && !mayveesCustomerRow) notFound();

  const customer = developerCustomer
    ? developerCustomer
    : {
        id: mayveesCustomerRow!.id,
        company: "mayvees" as const,
        customer_id: mayveesCustomerRow!.client_id,
        customer_code: mayveesCustomerRow!.client_id,
        name: mayveesCustomerRow!.name,
        email: mayveesCustomerRow!.email,
        starting_balance_minor: 0,
        starting_balance_currency: "NGN",
        created_at: mayveesCustomerRow!.created_at,
      };

  if (!SUPPORTED_COMPANIES.includes(customer.company)) notFound();
  const isMayvees = customer.company === "mayvees";

  const [allInvoices, receiptsResult, unitsResult] = await Promise.all([
    getInvoicesList(supabase, { company: customer.company }),
    isMayvees
      ? supabase
          .from("mayvees_documents")
          .select("id, number, amount_minor, currency, payment_method, created_at, unit_id")
          .eq("doc_type", "receipt")
          .eq("customer_ref_id", id)
          .order("created_at", { ascending: true })
      : supabase
          .from("documents")
          .select("id, number, amount_minor, currency, payment_method, created_at, unit_id")
          .eq("doc_type", "receipt")
          .eq("customer_ref_id", id)
          .order("created_at", { ascending: true }),
    isMayvees
      ? supabase.from("mayvees_units").select("id, unit_code, unit_type, project_id").eq("occupant_customer_id", id).order("unit_code")
      : supabase.from("units").select("id, unit_code, unit_type, project_id").eq("customer_id", id).order("unit_code"),
  ]);

  const allCustomerInvoices = allInvoices.filter((inv) => inv.customerRefId === id);
  const allReceipts = receiptsResult.data ?? [];
  const unitsRaw = unitsResult.data ?? [];
  const unitCodeById = new Map(unitsRaw.map((u) => [u.id, u.unit_code]));

  // Both companies' units point at a project by id now (mayvees_projects
  // for Mayvees, see 0028_mayvees_projects.sql; projects for the other two)
  // -- same shape either way, just a different table to resolve it from.
  const projectIds = [...new Set((unitsRaw as { project_id?: string | null }[]).map((u) => u.project_id).filter((v): v is string => !!v))];
  const { data: projects } = projectIds.length
    ? await supabase
        .from(isMayvees ? "mayvees_projects" : "projects")
        .select("id, name, prefix")
        .in("id", projectIds)
    : { data: [] as { id: string; name: string; prefix: string | null }[] };
  const projectNameById = new Map((projects ?? []).map((p) => [p.id, p.name]));
  // The short code (e.g. "TRT", "TOA") shown wherever "project code"
  // matters -- falls back to the full name for a project with none set.
  const projectCodeById = new Map((projects ?? []).map((p) => [p.id, p.prefix || p.name]));

  const units = unitsRaw.map((u) => ({
    id: u.id,
    unit_code: u.unit_code,
    unit_type: u.unit_type,
    projectLabel: projectNameById.get((u as { project_id?: string | null }).project_id || "") ?? null,
    projectCode: projectCodeById.get((u as { project_id?: string | null }).project_id || "") ?? null,
  }));

  // Filtering by project (not by individual unit) because some customers
  // own more than one unit in the same project -- a unit-only filter could
  // never show "everything in Project X" for them, only one unit at a time.
  const projectCodes = [...new Set(units.map((u) => u.projectCode).filter((v): v is string => !!v))];
  const activeProjectFilter = projectFilter && projectCodes.includes(projectFilter) ? projectFilter : null;
  const unitCodesInProject = activeProjectFilter
    ? new Set(units.filter((u) => u.projectCode === activeProjectFilter).map((u) => u.unit_code))
    : null;

  const invoices = unitCodesInProject
    ? allCustomerInvoices.filter((inv) => !!inv.unitCode && unitCodesInProject.has(inv.unitCode))
    : allCustomerInvoices;
  const receipts = unitCodesInProject
    ? allReceipts.filter((r) => {
        const code = r.unit_id ? unitCodeById.get(r.unit_id) : null;
        return !!code && unitCodesInProject.has(code);
      })
    : allReceipts;

  // Real persisted line-item descriptions -- mayvees_document_items for
  // Mayvees (see 0023_mayvees_line_items_address_due_date.sql), document_items
  // for Fountain/Forefront (see 0027_document_items.sql). A document created
  // before its respective migration, or with no items recorded, falls back
  // to the generic text below.
  const itemDescByDocId = new Map<string, string>();
  const docIds = [...invoices.map((inv) => inv.id), ...receipts.map((r) => r.id)];
  if (docIds.length) {
    const { data: items } = await supabase
      .from(isMayvees ? "mayvees_document_items" : "document_items")
      .select("document_id, description")
      .in("document_id", docIds)
      .order("sort_order", { ascending: true });
    for (const it of items ?? []) {
      const prev = itemDescByDocId.get(it.document_id);
      itemDescByDocId.set(it.document_id, prev ? `${prev}; ${it.description}` : it.description);
    }
  }

  const entries: StatementEntry[] = [];

  for (const inv of invoices) {
    entries.push({
      date: inv.createdAt,
      description: itemDescByDocId.get(inv.id) || (inv.unitCode ? `Invoice — ${inv.unitCode}` : "Invoice"),
      ref: inv.number,
      debitMinor: Math.round(inv.amount * 100),
      creditMinor: 0,
      currency: inv.currency,
    });
  }
  for (const r of receipts) {
    entries.push({
      date: r.created_at,
      description: itemDescByDocId.get(r.id) || (r.payment_method ? `Payment received — ${r.payment_method}` : "Payment received"),
      ref: r.number,
      debitMinor: 0,
      creditMinor: r.amount_minor,
      currency: r.currency,
    });
  }

  // Starting balance is a customer-level carryover, not tied to any one
  // property -- only folded in when viewing the combined, unfiltered statement.
  if (!activeProjectFilter && customer.starting_balance_minor > 0) {
    const earliestTime = entries.length
      ? Math.min(...entries.map((e) => new Date(e.date).getTime()))
      : new Date(customer.created_at).getTime();
    const createdTime = new Date(customer.created_at).getTime();
    const openingDate = new Date(Math.min(createdTime, earliestTime - 1)).toISOString();
    entries.push({
      date: openingDate,
      description: "Opening balance brought forward",
      ref: "—",
      debitMinor: customer.starting_balance_minor,
      creditMinor: 0,
      currency: customer.starting_balance_currency,
    });
  }

  const groups = buildStatementGroups(entries, { from, to });

  // The property/unit header shows a specific unit whenever there's exactly
  // one to show -- either across the whole customer, or within the active
  // project filter (which can still be more than one, for a customer with
  // several units in that same project). Otherwise it falls back to a
  // "multiple" label rather than disappearing -- these fields are always
  // on the statement.
  const relevantUnits = activeProjectFilter ? units.filter((u) => u.projectCode === activeProjectFilter) : units;
  const singleUnit = relevantUnits.length === 1 ? relevantUnits[0] : null;
  const property = singleUnit
    ? [singleUnit.projectLabel, singleUnit.unit_type].filter(Boolean).join(" — ") || "—"
    : relevantUnits.length > 1
      ? activeProjectFilter
        ? relevantUnits[0].projectLabel || activeProjectFilter
        : // Unfiltered and spanning more than one project -- list which ones
          // by their short code (e.g. "TRT, TOA") rather than the vague
          // "Multiple Properties", which told you nothing about which units
          // were actually included.
          [...new Set(relevantUnits.map((u) => u.projectCode).filter((v): v is string => !!v))].join(", ") || "Multiple Properties"
      : "—";
  const unitCode = singleUnit ? singleUnit.unit_code : relevantUnits.length > 1 ? relevantUnits.map((u) => u.unit_code).join(", ") : "—";

  const defaultFrom = groups[0]?.periodFrom ? groups[0].periodFrom.slice(0, 10) : "";
  const defaultTo = groups[0]?.periodTo ? groups[0].periodTo.slice(0, 10) : "";

  return (
    <>
      <style>{STATEMENT_CSS}</style>
      <StatementToolbar
        from={from || defaultFrom}
        to={to || defaultTo}
        projects={projectCodes.sort()}
        project={activeProjectFilter || ""}
        customerEmail={customer.email || ""}
        customerName={customer.name}
        emailSubject={`Account Statement for ${customer.name}`}
        emailFilename={documentFilename({ company: customer.company, type: "statement", customerName: customer.name, number: "" })}
      />

      {groups.length === 0 ? (
        <p className="empty-note">This customer has no invoices or receipts yet — nothing to statement.</p>
      ) : customer.company === "forefront" ? (
        groups.map((group) => (
          // The top banner needs to repeat on every printed page, same as the
          // inner ledger table's own <thead> -- wrapping it in a <table> with
          // <thead> reuses that same native, proven repeat mechanism instead
          // of `position: fixed`, which would otherwise paint directly over
          // the inner table's own repeated header on page 2+ (both anchor to
          // the exact top of the page when the banner spans full width,
          // unlike Fountain's left-column sidebar, which never competes for
          // that space). The footer gets the same tfoot-spacer + fixed-div
          // pair as Mayvees below: the invisible <tfoot> reserves this exact
          // height on every page break so body rows never render under the
          // real, visible `position: fixed` footer glued to the true bottom
          // edge, including a short last page.
          <div className="statement-sheet stmt-ff" key={group.currency}>
            <div className="statement-page-bg" />
            <table className="ff-table">
              <thead>
                <tr>
                  <td>
                    <div className="ff-banner">
                      <img src="/generator-assets/ffLogo.png" alt="" className="ff-banner-logo" />
                      <div className="ff-banner-left">
                        FOREFRONT
                        <br />
                        DEVELOPMENT
                      </div>
                      <div className="ff-banner-divider" />
                      <div className="ff-banner-right">
                        <span className="ff-banner-title">CUSTOMER ACCOUNT</span>
                        <span className="ff-banner-sub">S T A T E M E N T</span>
                      </div>
                    </div>
                  </td>
                </tr>
              </thead>
              <tfoot>
                <tr>
                  <td>
                    <div className="ff-footer ff-footer-spacer" aria-hidden="true" />
                  </td>
                </tr>
              </tfoot>
              <tbody>
                <tr>
                  <td>
                    <div className="statement-main ff-main">
                      <div className="statement-period ff-period">
                        <span className="label">Statement Period</span>
                        <span>
                          {formatShortDate(group.rows[0]?.date || group.periodFrom)} –{" "}
                          {formatShortDate(group.rows[group.rows.length - 1]?.date || group.periodTo)}
                        </span>
                      </div>
                      <StatementBody customer={customer} property={property} unitCode={unitCode} group={group} creditClassName="ff-credit" />
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
            <div className="ff-footer ff-footer-fixed" />
          </div>
        ))
      ) : customer.company === "mayvees" ? (
        groups.map((group) => (
          // Mayvees' real invoice/receipt letterhead is a plain logo +
          // wordmark + thin rule, not a colored band -- but it still sits at
          // the exact top of the page, so it gets the same <thead>-repeat
          // treatment as Forefront's banner for the same collision reason.
          <div className="statement-sheet stmt-mv" key={group.currency}>
            <div className="statement-page-bg" />
            <table className="mv-table">
              <thead>
                <tr>
                  <td>
                    <div className="mv-banner">
                      <div className="mv-brand">
                        <img src="/generator-assets/mvLogo.png" alt="" className="mv-logo" />
                        <div className="mv-wordmark">
                          <span className="mv-name">Mayvees</span>
                          <span className="mv-tagline">FACILITY MANAGEMENT COMPANY</span>
                        </div>
                      </div>
                      <div className="mv-title">
                        <span className="mv-title-main">CUSTOMER ACCOUNT</span>
                        <span className="mv-title-sub">S T A T E M E N T</span>
                      </div>
                    </div>
                    <div className="mv-rule" />
                  </td>
                </tr>
              </thead>
              {/*
                This `<tfoot>` is a SPACER, not the visible footer (that's
                the `.mv-footer-fixed` div right after `</table>` below). A
                `position: fixed` footer alone only reserves space at the
                very end of the whole multi-page flow (one `padding-bottom`
                on `.mv-main`), not on every individual page break -- so on a
                statement long enough to paginate, interior pages had no
                actual gap and the last ledger row before each page boundary
                rendered right under it. `<tfoot>` is table content, so the
                browser's own table-pagination algorithm treats it like
                `<thead>`: it repeats at the bottom of every page and the
                table reflows body rows to leave room for it, page by page.
                It's rendered `visibility: hidden` (not `display: none`, which
                wouldn't reserve any space) so it never shows its own text
                twice -- the fixed footer below paints the real, visible
                copy, glued to the true bottom edge of every page.
              */}
              <tfoot>
                <tr>
                  <td>
                    <div className="mv-footer mv-footer-spacer" aria-hidden="true">
                      <MayveesFooterLines />
                    </div>
                  </td>
                </tr>
              </tfoot>
              <tbody>
                <tr>
                  <td>
                    <div className="statement-main mv-main">
                      <div className="statement-period mv-period">
                        <span className="label">Statement Period</span>
                        <span>
                          {formatShortDate(group.rows[0]?.date || group.periodFrom)} –{" "}
                          {formatShortDate(group.rows[group.rows.length - 1]?.date || group.periodTo)}
                        </span>
                      </div>
                      <StatementBody
                        customer={customer}
                        property={property}
                        unitCode={unitCode}
                        group={group}
                        creditClassName="mv-credit"
                        thirdLabel="Total Billed"
                      />
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
            <div className="mv-footer mv-footer-fixed">
              <MayveesFooterLines />
            </div>
          </div>
        ))
      ) : (
        groups.map((group) => (
          // Same tfoot-spacer + fixed-div footer pair as Forefront/Mayvees
          // below: the body content has to move inside a <table> to get the
          // native per-page spacer, so the sidebar's 46.6mm offset moves from
          // `.statement-main`'s own margin onto the `.fh-table` wrapper
          // instead (see `.fh-table` in STATEMENT_CSS) -- otherwise it would
          // be applied twice.
          <div className="statement-sheet stmt-fh" key={group.currency}>
            <div className="statement-page-bg" />
            <div className="statement-sidebar" />
            <table className="fh-table">
              <tfoot>
                <tr>
                  <td>
                    <div className="statement-footer statement-footer-spacer" aria-hidden="true">
                      <FountainFooterLines />
                    </div>
                  </td>
                </tr>
              </tfoot>
              <tbody>
                <tr>
                  <td>
                    <div className="statement-main">
                      <div className="statement-head">
                        <div>
                          <h1>Customer Account Statement</h1>
                        </div>
                        <div className="statement-period">
                          <span className="label">Statement Period</span>
                          <span>
                            {formatShortDate(group.rows[0]?.date || group.periodFrom)} –{" "}
                            {formatShortDate(group.rows[group.rows.length - 1]?.date || group.periodTo)}
                          </span>
                        </div>
                      </div>
                      <StatementBody customer={customer} property={property} unitCode={unitCode} group={group} />
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
            <div className="statement-footer statement-footer-fixed">
              <FountainFooterLines />
            </div>
          </div>
        ))
      )}
    </>
  );
}

const STATEMENT_CSS = `
.statement-toolbar {
  display: flex;
  align-items: flex-end;
  gap: 12px;
  margin-bottom: 20px;
  flex-wrap: wrap;
}
.statement-sheet {
  position: relative;
  width: 297mm;
  min-height: 210mm;
  margin: 0 auto 24px;
  box-shadow: 0 0 0 1px rgba(10, 10, 82, 0.08), 0 10px 30px rgba(10, 10, 82, 0.12);
  font-family: Georgia, "Times New Roman", Times, serif;
}
.statement-page-bg {
  display: none;
}
.stmt-fh {
  --stmt-deep: #0a0a52;
  --stmt-accent: #c6952a;
  --stmt-paper: #fdf9ef;
  background: var(--stmt-paper);
  color: var(--stmt-deep);
}
.stmt-ff {
  --stmt-deep: #101b3d;
  --stmt-accent: #1fa14d;
  --stmt-paper: #f4f6f9;
  background: var(--stmt-paper);
  color: var(--stmt-deep);
}
.ff-table {
  width: 100%;
  border-collapse: collapse;
  border-spacing: 0;
}
.ff-table td {
  padding: 0;
  margin: 0;
}
.stmt-mv {
  --stmt-deep: #2e0e5c;
  --stmt-accent: #6e19eb;
  --stmt-paper: #ffffff;
  background: var(--stmt-paper);
  color: var(--stmt-deep);
}
.mv-table {
  width: 100%;
  border-collapse: collapse;
  border-spacing: 0;
}
.mv-table td {
  padding: 0;
  margin: 0;
}
.statement-sidebar {
  position: absolute;
  top: 0;
  left: 0;
  width: 46.6mm;
  min-height: 210mm;
  background: var(--stmt-deep) url("/generator-assets/fhSidebar.png") center / cover no-repeat;
}
.fh-table {
  width: calc(100% - 46.6mm);
  margin-left: 46.6mm;
  border-collapse: collapse;
  border-spacing: 0;
}
.fh-table td {
  padding: 0;
  margin: 0;
}
.statement-main {
  padding: 12mm 14mm 6mm;
}
.statement-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 4mm 14mm;
  background: var(--stmt-deep);
  color: var(--stmt-paper);
  font-size: 9.5px;
}
.statement-footer-spacer {
  visibility: hidden;
}
.statement-footer-fixed {
  margin-left: 46.6mm;
}
.statement-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  border-bottom: 2px solid var(--stmt-deep);
  padding-bottom: 10px;
  margin-bottom: 14px;
}
.statement-head h1 {
  font-size: 26px;
  margin: 0;
  color: var(--stmt-deep);
}
.statement-period {
  text-align: right;
  font-size: 11px;
}
.statement-period .label {
  display: block;
  font-weight: 700;
  color: var(--stmt-deep);
}
.statement-info {
  border: 1px solid #e5e0d0;
  border-radius: 6px;
  background: #fff;
  padding: 10px 16px;
  margin-bottom: 14px;
}
.statement-info .row {
  display: grid;
  grid-template-columns: 110px 1fr 110px 1fr;
  gap: 6px;
  padding: 6px 0;
  border-bottom: 1px dashed #e5e0d0;
  font-size: 11px;
}
.statement-info .row.single {
  grid-template-columns: 110px 1fr;
}
.statement-info .row:last-child {
  border-bottom: none;
}
.statement-info .k {
  font-weight: 700;
  color: var(--stmt-deep);
}
.statement-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 10.5px;
}
.statement-table thead tr {
  background: var(--stmt-deep);
  color: #fff;
}
.statement-table th,
.statement-table td {
  padding: 7px 8px;
  text-align: left;
}
.statement-table th.num,
.statement-table td.num {
  text-align: right;
}
.statement-table tbody tr:nth-child(even) {
  background: rgba(10, 10, 82, 0.04);
}
.statement-table td.balance {
  font-weight: 700;
}
.statement-table td.ff-credit,
.statement-table td.mv-credit {
  color: var(--stmt-accent);
  font-weight: 600;
}
.statement-table tr {
  break-inside: avoid;
}
.statement-foot-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 24px;
  margin-top: 16px;
  break-inside: avoid;
}
.statement-note {
  font-size: 9.5px;
  font-style: italic;
  color: #555;
  margin: 0;
  max-width: 55%;
}
.statement-totals {
  width: 260px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.statement-totals .line {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
}
.statement-totals .due {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: var(--stmt-deep);
  color: var(--stmt-accent);
  font-weight: 700;
  border-radius: 8px;
  padding: 10px 14px;
  margin-top: 6px;
  font-size: 14px;
}

/* Forefront's letterhead is a diagonal top banner (its existing invoice/
   receipt brand treatment), not a sidebar -- same ledger content as
   Fountain Havens' statement, different chrome. */
.ff-banner {
  position: relative;
  height: 24mm;
  background: var(--stmt-deep);
  display: flex;
  align-items: center;
  overflow: hidden;
  padding-left: 14mm;
  color: #fff;
}
.ff-banner-logo {
  position: relative;
  z-index: 2;
  height: 15mm;
  width: auto;
  margin-right: 10px;
  flex-shrink: 0;
}
.ff-banner-left {
  position: relative;
  z-index: 2;
  font-size: 14px;
  font-weight: 800;
  line-height: 1.2;
  letter-spacing: 0.3px;
}
.ff-banner-divider {
  position: absolute;
  top: -15%;
  bottom: -15%;
  left: 45%;
  width: 3px;
  background: #fff;
  transform: skewX(-20deg);
  z-index: 3;
}
.ff-banner-right {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 58%;
  background: var(--stmt-accent);
  clip-path: polygon(10% 0, 100% 0, 100% 100%, 0 100%);
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: center;
  padding-right: 14mm;
}
.ff-banner-title {
  font-size: 15px;
  font-weight: 800;
  letter-spacing: 0.3px;
}
.ff-banner-sub {
  font-size: 10px;
  letter-spacing: 3px;
  margin-top: 3px;
  opacity: 0.92;
}
.ff-main {
  margin-left: 0;
  padding: 10mm 14mm 6mm;
}
.ff-period {
  margin-bottom: 14px;
}
.ff-footer {
  margin-left: 0;
  height: 19mm;
  background: var(--stmt-deep) url("/generator-assets/ffFooter.png") center / cover no-repeat;
}
.ff-footer-spacer {
  visibility: hidden;
}

/* Mayvees' real invoice/receipt letterhead is a plain logo + wordmark + thin
   deep rule on a white page -- no colored band or sidebar -- reused here
   as-is rather than inventing a new brand treatment. */
.mv-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8mm 14mm 5mm;
}
.mv-brand {
  display: flex;
  align-items: center;
  gap: 12px;
}
.mv-logo {
  height: 15mm;
  width: auto;
}
.mv-wordmark {
  display: flex;
  flex-direction: column;
}
.mv-name {
  font-size: 17px;
  font-weight: 800;
  color: var(--stmt-deep);
}
.mv-tagline {
  font-size: 9px;
  letter-spacing: 2px;
  color: var(--stmt-accent);
  font-weight: 600;
  margin-top: 2px;
}
.mv-title {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  text-align: right;
}
.mv-title-main {
  font-size: 15px;
  font-weight: 800;
  color: var(--stmt-deep);
}
.mv-title-sub {
  font-size: 10px;
  letter-spacing: 3px;
  color: var(--stmt-accent);
  margin-top: 3px;
}
.mv-rule {
  height: 1.5px;
  margin: 0 14mm;
  background: var(--stmt-deep);
}
.mv-main {
  margin-left: 0;
  padding: 8mm 14mm 6mm;
}
.mv-period {
  margin-bottom: 14px;
}
.mv-footer {
  margin-left: 0;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 4mm 14mm;
  border-top: 1px solid #e8e4f2;
  background: var(--stmt-paper);
  color: #5a5670;
  font-size: 9px;
  white-space: nowrap;
}
.mv-footer span:first-child {
  color: var(--stmt-deep);
  font-weight: 700;
}
.mv-footer span:last-child {
  color: var(--stmt-accent);
}
.mv-footer-spacer {
  visibility: hidden;
}
.statement-sheet,
.statement-sheet * {
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
  color-adjust: exact;
}
@media print {
  .no-print {
    display: none !important;
  }
  @page {
    size: 297mm 210mm;
    margin: 0;
  }
  html,
  body {
    margin: 0;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
    color-adjust: exact;
  }
  .statement-sheet {
    box-shadow: none;
    margin: 0;
    overflow: visible;
  }
  .statement-sheet + .statement-sheet {
    page-break-before: always;
  }
  .statement-page-bg {
    display: block;
    position: fixed;
    inset: 0;
    background: var(--stmt-paper);
    z-index: -1;
  }
  .statement-sidebar {
    position: fixed;
  }
  .statement-footer-fixed {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
  }
  .ff-footer-fixed {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
  }
  .mv-footer-fixed {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
  }
}
`;

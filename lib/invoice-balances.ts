import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Company } from "./billing-format";

export interface InvoiceRow {
  id: string;
  staffId: string;
  company: Company;
  number: string;
  customer: string;
  customerRefId: string | null;
  amount: number;
  currency: string;
  createdAt: string;
  paid: number;
  balance: number;
  status: "unpaid" | "partly_paid" | "paid";
  ageDays: number;
  installmentTotal: number | null;
  nextInstallment: { number: number; dueDate: string } | null;
  /** false only when a plan exists and its total doesn't match the invoice total -- a warning, never a block. */
  planMatchesTotal: boolean;
  /** false when amount paid is behind what the plan expected by today. */
  onTrack: boolean;
  /** > 0 only when !onTrack -- how much behind, in the invoice's own currency's major units. */
  shortBy: number;
  /** The unit this invoice is for, e.g. "TRT-016" -- null for legacy rows with no linked unit. */
  unitCode: string | null;
  /** Mayvees only (e.g. "01 Sep - 30 Sep 2026") -- the service period this invoice covers; null for a developer sale. */
  billingPeriod: string | null;
}

/** @deprecated kept as an alias -- outstanding rows never have status "paid" */
export type OutstandingInvoice = InvoiceRow;

interface RawInvoice {
  id: string;
  staff_id: string;
  number: string;
  customer: string;
  customer_ref_id: string | null;
  amount_minor: number;
  currency: string;
  created_at: string;
  unit_code?: string | null;
  billing_period?: string | null;
  /** Only present on developer-company rows, which share one table across two companies. */
  company?: string;
}

interface RawStatus {
  invoice_id: string;
  amount_paid_minor: number;
  balance_minor: number;
  status: string;
  plan_matches_total: boolean;
  on_track: boolean;
  short_by_minor: number;
}

interface RawInstallment {
  invoice_id: string;
  installment_number: number;
  amount_minor: number;
  due_date: string;
}

function buildInvoiceRows(
  company: Company,
  invoices: RawInvoice[],
  statusRows: RawStatus[],
  installments: RawInstallment[]
): InvoiceRow[] {
  const statusById = new Map(statusRows.map((s) => [s.invoice_id, s]));

  const installmentsByInvoiceId = new Map<string, RawInstallment[]>();
  for (const inst of installments) {
    const list = installmentsByInvoiceId.get(inst.invoice_id) || [];
    list.push(inst);
    installmentsByInvoiceId.set(inst.invoice_id, list);
  }

  const now = Date.now();

  return invoices.map((inv) => {
    const s = statusById.get(inv.id);
    const paidMinor = s?.amount_paid_minor ?? 0;
    const balanceMinor = s?.balance_minor ?? inv.amount_minor;
    const status = (s?.status as InvoiceRow["status"]) ?? "unpaid";
    const ageDays = Math.floor((now - new Date(inv.created_at).getTime()) / 86_400_000);
    const plan = installmentsByInvoiceId.get(inv.id) || [];

    let nextInstallment: InvoiceRow["nextInstallment"] = null;
    let cumulativeMinor = 0;
    for (const inst of plan) {
      cumulativeMinor += inst.amount_minor;
      if (paidMinor < cumulativeMinor) {
        nextInstallment = { number: inst.installment_number, dueDate: inst.due_date };
        break;
      }
    }

    return {
      id: inv.id,
      staffId: inv.staff_id,
      company,
      number: inv.number,
      customer: inv.customer,
      customerRefId: inv.customer_ref_id,
      amount: inv.amount_minor / 100,
      currency: inv.currency,
      createdAt: inv.created_at,
      paid: paidMinor / 100,
      balance: balanceMinor / 100,
      status,
      ageDays,
      installmentTotal: plan.length > 0 ? plan.length : null,
      nextInstallment,
      planMatchesTotal: s?.plan_matches_total ?? true,
      onTrack: s?.on_track ?? true,
      shortBy: (s?.short_by_minor ?? 0) / 100,
      unitCode: inv.unit_code ?? null,
      billingPeriod: inv.billing_period ?? null,
    };
  });
}

/**
 * amount_paid / balance / status / plan-vs-actual are all derived by the
 * `invoice_status` DB view (never stored as editable columns) -- this just
 * joins that against the display fields that live on the base row.
 */
async function getDeveloperInvoicesList(supabase: SupabaseClient, company?: string): Promise<InvoiceRow[]> {
  let invoicesQuery = supabase
    .from("documents")
    .select("id, staff_id, company, number, customer, customer_ref_id, unit_id, amount_minor, currency, created_at")
    .eq("doc_type", "invoice")
    .order("created_at", { ascending: false });

  if (company) invoicesQuery = invoicesQuery.eq("company", company);

  const { data: rawInvoices } = await invoicesQuery;
  if (!rawInvoices || rawInvoices.length === 0) return [];

  const unitIds = Array.from(new Set(rawInvoices.map((inv) => inv.unit_id).filter((v): v is string => !!v)));
  const { data: units } = unitIds.length
    ? await supabase.from("units").select("id, unit_code").in("id", unitIds)
    : { data: [] as { id: string; unit_code: string }[] };
  const unitCodeById = new Map((units ?? []).map((u) => [u.id, u.unit_code]));

  const invoices: RawInvoice[] = rawInvoices.map((inv) => ({
    ...inv,
    unit_code: inv.unit_id ? unitCodeById.get(inv.unit_id) ?? null : null,
  }));

  const ids = invoices.map((inv) => inv.id);

  const { data: statusRows } = await supabase
    .from("invoice_status")
    .select("invoice_id, amount_paid_minor, balance_minor, status, plan_matches_total, on_track, short_by_minor")
    .in("invoice_id", ids);

  const { data: installments } = await supabase
    .from("invoice_installments")
    .select("invoice_id, installment_number, amount_minor, due_date")
    .in("invoice_id", ids)
    .order("installment_number", { ascending: true });

  // Rows can carry either of the two developer companies -- group per row's
  // own `company` rather than assuming the caller's filter.
  const byCompany = new Map<string, RawInvoice[]>();
  for (const inv of invoices) {
    const list = byCompany.get(inv.company!) || [];
    list.push(inv);
    byCompany.set(inv.company!, list);
  }
  const rows: InvoiceRow[] = [];
  for (const [co, list] of byCompany) {
    rows.push(...buildInvoiceRows(co as Company, list, statusRows ?? [], installments ?? []));
  }
  return rows;
}

/** Mayvees lives in its own tables entirely -- separate from the developers'. */
async function getMayveesInvoicesList(supabase: SupabaseClient): Promise<InvoiceRow[]> {
  const { data: rawInvoices } = await supabase
    .from("mayvees_documents")
    .select("id, staff_id, number, customer, customer_ref_id, unit_id, billing_period, amount_minor, currency, created_at")
    .eq("doc_type", "invoice")
    .order("created_at", { ascending: false });

  if (!rawInvoices || rawInvoices.length === 0) return [];

  const unitIds = Array.from(new Set(rawInvoices.map((inv) => inv.unit_id).filter((v): v is string => !!v)));
  const { data: units } = unitIds.length
    ? await supabase.from("mayvees_units").select("id, unit_code").in("id", unitIds)
    : { data: [] as { id: string; unit_code: string }[] };
  const unitCodeById = new Map((units ?? []).map((u) => [u.id, u.unit_code]));

  const invoices: RawInvoice[] = rawInvoices.map((inv) => ({
    ...inv,
    unit_code: inv.unit_id ? unitCodeById.get(inv.unit_id) ?? null : null,
  }));

  const ids = invoices.map((inv) => inv.id);

  const { data: statusRows } = await supabase
    .from("mayvees_invoice_status")
    .select("invoice_id, amount_paid_minor, balance_minor, status, plan_matches_total, on_track, short_by_minor")
    .in("invoice_id", ids);

  const { data: installments } = await supabase
    .from("mayvees_invoice_installments")
    .select("invoice_id, installment_number, amount_minor, due_date")
    .in("invoice_id", ids)
    .order("installment_number", { ascending: true });

  return buildInvoiceRows("mayvees", invoices, statusRows ?? [], installments ?? []);
}

export async function getInvoicesList(
  supabase: SupabaseClient,
  opts: { company?: string } = {}
): Promise<InvoiceRow[]> {
  if (opts.company === "mayvees") return getMayveesInvoicesList(supabase);
  if (opts.company) return getDeveloperInvoicesList(supabase, opts.company);

  const [developerRows, mayveesRows] = await Promise.all([
    getDeveloperInvoicesList(supabase),
    getMayveesInvoicesList(supabase),
  ]);
  return [...developerRows, ...mayveesRows].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export async function getOutstandingInvoices(
  supabase: SupabaseClient,
  opts: { company?: string } = {}
): Promise<InvoiceRow[]> {
  const all = await getInvoicesList(supabase, opts);
  return all.filter((inv) => inv.balance > 0);
}

export interface RecentDocument {
  id: string;
  staff_id: string;
  company: string;
  doc_type: string;
  number: string;
  customer: string;
  amount: number;
  currency: string;
  created_at: string;
}

export async function getRecentDocuments(
  supabase: SupabaseClient,
  limit: number,
  opts: { company?: string } = {}
): Promise<RecentDocument[]> {
  async function fromDeveloperTable(): Promise<RecentDocument[]> {
    let query = supabase
      .from("documents")
      .select("id, staff_id, company, doc_type, number, customer, amount_minor, currency, created_at")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (opts.company) query = query.eq("company", opts.company);
    const { data } = await query;
    return (data ?? []).map((d) => ({
      id: d.id,
      staff_id: d.staff_id,
      company: d.company,
      doc_type: d.doc_type,
      number: d.number,
      customer: d.customer,
      amount: d.amount_minor / 100,
      currency: d.currency,
      created_at: d.created_at,
    }));
  }

  async function fromMayveesTable(): Promise<RecentDocument[]> {
    const { data } = await supabase
      .from("mayvees_documents")
      .select("id, staff_id, doc_type, number, customer, amount_minor, currency, created_at")
      .order("created_at", { ascending: false })
      .limit(limit);
    return (data ?? []).map((d) => ({
      id: d.id,
      staff_id: d.staff_id,
      company: "mayvees",
      doc_type: d.doc_type,
      number: d.number,
      customer: d.customer,
      amount: d.amount_minor / 100,
      currency: d.currency,
      created_at: d.created_at,
    }));
  }

  if (opts.company === "mayvees") return fromMayveesTable();
  if (opts.company) return fromDeveloperTable();

  const [developerRows, mayveesRows] = await Promise.all([fromDeveloperTable(), fromMayveesTable()]);
  return [...developerRows, ...mayveesRows]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, limit);
}

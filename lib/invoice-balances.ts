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
}

/** @deprecated kept as an alias -- outstanding rows never have status "paid" */
export type OutstandingInvoice = InvoiceRow;

/**
 * amount_paid / balance / status / plan-vs-actual are all derived by the
 * `invoice_status` DB view (never stored as editable columns) -- this just
 * joins that against the display fields that live on the base row.
 */
export async function getInvoicesList(
  supabase: SupabaseClient,
  opts: { company?: string } = {}
): Promise<InvoiceRow[]> {
  let invoicesQuery = supabase
    .from("documents")
    .select("id, staff_id, company, number, customer, customer_ref_id, amount_minor, currency, created_at")
    .eq("doc_type", "invoice")
    .order("created_at", { ascending: false });

  if (opts.company) invoicesQuery = invoicesQuery.eq("company", opts.company);

  const { data: invoices } = await invoicesQuery;

  if (!invoices || invoices.length === 0) return [];

  const ids = invoices.map((inv) => inv.id);

  const { data: statusRows } = await supabase
    .from("invoice_status")
    .select("invoice_id, amount_paid_minor, balance_minor, status, plan_matches_total, on_track, short_by_minor")
    .in("invoice_id", ids);

  const statusById = new Map((statusRows ?? []).map((s) => [s.invoice_id, s]));

  const { data: installments } = await supabase
    .from("invoice_installments")
    .select("invoice_id, installment_number, amount_minor, due_date")
    .in("invoice_id", ids)
    .order("installment_number", { ascending: true });

  const installmentsByInvoiceId = new Map<string, { installment_number: number; amount_minor: number; due_date: string }[]>();
  for (const inst of installments ?? []) {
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
      company: inv.company,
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
    };
  });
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

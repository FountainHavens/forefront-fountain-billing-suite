import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface InvoiceRow {
  id: string;
  staffId: string;
  company: "forefront" | "fountain";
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
}

/** @deprecated kept as an alias -- outstanding rows never have status "paid" */
export type OutstandingInvoice = InvoiceRow;

/**
 * Admins can read every document row directly (RLS: is_admin()), so the
 * paid total per invoice is computed with one grouped query. Staff can only
 * SELECT their own rows -- a colleague's receipt against their invoice
 * would be invisible to a direct query -- so for staff we go through the
 * invoice_paid_total() RPC instead, which is a security-definer aggregate
 * that returns just a sum, not rows (see migration 0003 for why).
 */
export async function getInvoicesList(
  supabase: SupabaseClient,
  isAdmin: boolean,
  opts: { company?: string } = {}
): Promise<InvoiceRow[]> {
  let invoicesQuery = supabase
    .from("documents")
    .select("id, staff_id, company, number, customer, customer_ref_id, amount, currency, created_at")
    .eq("doc_type", "invoice")
    .order("created_at", { ascending: false });

  if (opts.company) invoicesQuery = invoicesQuery.eq("company", opts.company);

  const { data: invoices } = await invoicesQuery;

  if (!invoices || invoices.length === 0) return [];

  const paidByKey = new Map<string, number>();

  if (isAdmin) {
    const { data: receipts } = await supabase
      .from("documents")
      .select("company, invoice_ref, amount")
      .eq("doc_type", "receipt")
      .not("invoice_ref", "is", null);

    for (const r of receipts ?? []) {
      const key = `${r.company}::${r.invoice_ref}`;
      paidByKey.set(key, (paidByKey.get(key) || 0) + Number(r.amount));
    }
  } else {
    await Promise.all(
      invoices.map(async (inv) => {
        const { data } = await supabase.rpc("invoice_paid_total", {
          p_company: inv.company,
          p_invoice_ref: inv.number,
        });
        paidByKey.set(`${inv.company}::${inv.number}`, Number(data) || 0);
      })
    );
  }

  const { data: installments } = await supabase
    .from("invoice_installments")
    .select("invoice_id, installment_number, amount, due_date")
    .in("invoice_id", invoices.map((inv) => inv.id))
    .order("installment_number", { ascending: true });

  const installmentsByInvoiceId = new Map<string, { installment_number: number; amount: number; due_date: string }[]>();
  for (const inst of installments ?? []) {
    const list = installmentsByInvoiceId.get(inst.invoice_id) || [];
    list.push(inst);
    installmentsByInvoiceId.set(inst.invoice_id, list);
  }

  const now = Date.now();

  return invoices.map((inv) => {
    const paid = paidByKey.get(`${inv.company}::${inv.number}`) || 0;
    const amount = Number(inv.amount);
    const balance = Math.max(amount - paid, 0);
    const ageDays = Math.floor((now - new Date(inv.created_at).getTime()) / 86_400_000);
    const plan = installmentsByInvoiceId.get(inv.id) || [];

    let nextInstallment: InvoiceRow["nextInstallment"] = null;
    let cumulative = 0;
    for (const inst of plan) {
      cumulative += Number(inst.amount);
      if (paid < cumulative - 0.01) {
        nextInstallment = { number: inst.installment_number, dueDate: inst.due_date };
        break;
      }
    }

    const status: InvoiceRow["status"] = balance <= 0 ? "paid" : paid > 0 ? "partly_paid" : "unpaid";

    return {
      id: inv.id,
      staffId: inv.staff_id,
      company: inv.company,
      number: inv.number,
      customer: inv.customer,
      customerRefId: inv.customer_ref_id,
      amount,
      currency: inv.currency,
      createdAt: inv.created_at,
      paid,
      balance,
      status,
      ageDays,
      installmentTotal: plan.length > 0 ? plan.length : null,
      nextInstallment,
    };
  });
}

export async function getOutstandingInvoices(
  supabase: SupabaseClient,
  isAdmin: boolean,
  opts: { company?: string } = {}
): Promise<InvoiceRow[]> {
  const all = await getInvoicesList(supabase, isAdmin, opts);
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
    .select("id, staff_id, company, doc_type, number, customer, amount, currency, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (opts.company) query = query.eq("company", opts.company);
  const { data } = await query;
  return data ?? [];
}

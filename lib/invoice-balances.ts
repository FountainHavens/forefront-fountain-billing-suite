import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface OutstandingInvoice {
  id: string;
  staffId: string;
  company: "forefront" | "fountain";
  number: string;
  customer: string;
  amount: number;
  currency: string;
  createdAt: string;
  paid: number;
  balance: number;
  status: "unpaid" | "partly_paid";
  ageDays: number;
}

/**
 * Admins can read every document row directly (RLS: is_admin()), so the
 * paid total per invoice is computed with one grouped query. Staff can only
 * SELECT their own rows -- a colleague's receipt against their invoice
 * would be invisible to a direct query -- so for staff we go through the
 * invoice_paid_total() RPC instead, which is a security-definer aggregate
 * that returns just a sum, not rows (see migration 0003 for why).
 */
export async function getOutstandingInvoices(
  supabase: SupabaseClient,
  isAdmin: boolean
): Promise<OutstandingInvoice[]> {
  const { data: invoices } = await supabase
    .from("documents")
    .select("id, staff_id, company, number, customer, amount, currency, created_at")
    .eq("doc_type", "invoice")
    .order("created_at", { ascending: false });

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

  const now = Date.now();

  return invoices
    .map((inv) => {
      const paid = paidByKey.get(`${inv.company}::${inv.number}`) || 0;
      const amount = Number(inv.amount);
      const balance = Math.max(amount - paid, 0);
      const ageDays = Math.floor((now - new Date(inv.created_at).getTime()) / 86_400_000);

      return {
        id: inv.id,
        staffId: inv.staff_id,
        company: inv.company,
        number: inv.number,
        customer: inv.customer,
        amount,
        currency: inv.currency,
        createdAt: inv.created_at,
        paid,
        balance,
        status: (paid > 0 ? "partly_paid" : "unpaid") as OutstandingInvoice["status"],
        ageDays,
      };
    })
    .filter((inv) => inv.balance > 0);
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
  limit: number
): Promise<RecentDocument[]> {
  const { data } = await supabase
    .from("documents")
    .select("id, staff_id, company, doc_type, number, customer, amount, currency, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  return data ?? [];
}

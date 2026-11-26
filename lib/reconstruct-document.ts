import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { GenerateDocumentInput } from "./generate-document";
import { amountToWords, CURRENCY_SYMBOLS, fmt, formatDateLabel, type Currency, type Company } from "./billing-format";

export interface ReconstructableDoc {
  id: string;
  company: Company;
  doc_type: "invoice" | "receipt";
  number: string;
  customer: string;
  amount_minor: number;
  currency: string;
  created_at: string;
  customer_ref_id: string | null;
  unit_id: string | null;
  invoice_ref?: string | null;
  payment_method?: string | null;
  relationship_manager_id?: string | null;
  billing_period?: string | null;
  due_date?: string | null;
}

/**
 * `documents` only ever kept a ledger row -- number/amount/currency/company/
 * customer -- never the line items, bank account, or signature that were
 * baked into the original PDF's bytes at generation time. So when a
 * document has no stored PDF (created before Storage upload existed, or
 * the upload silently failed), the best that can be done is a best-effort
 * reconstruction from what's actually on record: a single summarizing line
 * item, the company's current default bank account, and no signature.
 * Callers must make clear in the UI that this is a reconstruction, not a
 * byte-identical reprint of what was originally handed to the customer.
 */
export async function buildReconstructedBillingData(
  supabase: SupabaseClient,
  doc: ReconstructableDoc
): Promise<GenerateDocumentInput> {
  const isMayvees = doc.company === "mayvees";

  const [{ data: customer }, { data: unit }, { data: manager }, { data: bankAccount }, { data: mayveesItems }] = await Promise.all([
    doc.customer_ref_id
      ? isMayvees
        ? supabase
            .from("mayvees_customers")
            .select("client_id, phone, address")
            .eq("id", doc.customer_ref_id)
            .maybeSingle()
            .then((r) => ({
              data: r.data
                ? { customer_id: r.data.client_id, customer_code: r.data.client_id, phone: r.data.phone, address: r.data.address }
                : null,
            }))
        : supabase
            .from("customers")
            .select("customer_id, customer_code, phone")
            .eq("id", doc.customer_ref_id)
            .maybeSingle()
            .then((r) => ({ data: r.data ? { ...r.data, address: null as string | null } : null }))
      : Promise.resolve({ data: null as { customer_id: string; customer_code: string; phone: string | null; address: string | null } | null }),
    doc.unit_id
      ? isMayvees
        ? supabase
            .from("mayvees_units")
            .select("unit_code, project_id")
            .eq("id", doc.unit_id)
            .maybeSingle()
        : supabase
            .from("units")
            .select("unit_code")
            .eq("id", doc.unit_id)
            .maybeSingle()
            .then((r) => ({ data: r.data ? { ...r.data, project_id: null as string | null } : null }))
      : Promise.resolve({ data: null as { unit_code: string; project_id: string | null } | null }),
    // Mayvees never uses a relationship manager -- purely a sales-commission
    // concept for the two developers.
    !isMayvees && doc.relationship_manager_id
      ? supabase.from("relationship_managers").select("name").eq("id", doc.relationship_manager_id).maybeSingle()
      : Promise.resolve({ data: null as { name: string } | null }),
    supabase
      .from("bank_accounts")
      .select("bank_name, account_name, account_number")
      .eq("company", doc.company)
      .order("is_default", { ascending: false })
      .limit(1)
      .maybeSingle(),
    // Mayvees persists real Quantity/Price line items -- reconstruction can
    // show the genuine breakdown instead of a single summarizing line.
    isMayvees
      ? supabase
          .from("mayvees_document_items")
          .select("description, quantity, unit_price_minor, line_total_minor")
          .eq("document_id", doc.id)
          .order("sort_order", { ascending: true })
      : Promise.resolve({ data: null as { description: string; quantity: number; unit_price_minor: number; line_total_minor: number }[] | null }),
  ]);

  const projectName =
    isMayvees && unit?.project_id
      ? (await supabase.from("mayvees_projects").select("name").eq("id", unit.project_id).maybeSingle()).data?.name || null
      : null;

  const amount = doc.amount_minor / 100;
  const currency = doc.currency as Currency;
  const docLabel = doc.doc_type === "invoice" ? "Invoice" : "Receipt";

  return {
    company: doc.company,
    type: doc.doc_type,
    number: doc.number,
    date: formatDateLabel(doc.created_at.slice(0, 10)),
    customerId: customer?.customer_id || "",
    customerCode: unit?.unit_code || customer?.customer_code || "",
    customerName: doc.customer,
    customerPhone: customer?.phone || "",
    customerAddress: customer?.address || undefined,
    projectName: projectName || undefined,
    dueDate: doc.due_date ? formatDateLabel(doc.due_date) : undefined,
    billingPeriod: doc.billing_period || undefined,
    invoiceRef: doc.invoice_ref || "",
    relationshipManager: manager?.name || "",
    paymentMethod: doc.payment_method || "",
    items:
      mayveesItems && mayveesItems.length > 0
        ? mayveesItems.map((it) => ({
            description: it.description,
            quantity: it.quantity,
            unitPrice: fmt(it.unit_price_minor / 100),
            amount: fmt(it.line_total_minor / 100),
          }))
        : [
            {
              description: `${docLabel} #${doc.number} (reconstructed copy -- original line items not stored)`,
              amount: fmt(amount),
            },
          ],
    currencySymbol: CURRENCY_SYMBOLS[currency] || currency,
    total: fmt(amount),
    amountInWords: amountToWords(amount, currency),
    bank: {
      name: bankAccount?.bank_name || "",
      accountName: bankAccount?.account_name || "",
      accountNumber: bankAccount?.account_number || "",
    },
    signatureName: "",
    signatureImage: null,
  };
}

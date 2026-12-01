"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { generateDocumentPdf } from "@/lib/generate-document";
import { downloadBlob } from "@/lib/download-blob";
import {
  amountToWords,
  BRANDS,
  CURRENCIES,
  CURRENCY_CODES,
  CURRENCY_SYMBOLS,
  documentFilename,
  fmt,
  formatDateLabel,
  todayISO,
  unitProjectPrefixMismatch,
  type Company,
  type Currency,
} from "@/lib/billing-format";
import type { BillingLineItem } from "@/lib/generator2";
import PageHeader from "@/components/PageHeader";
import EmailDocumentButton from "@/components/EmailDocumentButton";
import { DownloadIcon } from "@/components/icons";
import { createClient } from "@/lib/supabase/client";
import { companyThemeVars } from "@/lib/company-theme";
import CustomerSelector, { type SelectedCustomer } from "@/components/CustomerSelector";

type DocType = "invoice" | "receipt";

interface ItemRow {
  description: string;
  rawAmount: string;
  /** Mayvees only -- real Quantity/Unit Price, rawAmount is derived from these. */
  rawQuantity: string;
  rawUnitPrice: string;
}

interface BankAccountOption {
  id: string;
  company: Company;
  bank_name: string;
  account_name: string;
  account_number: string;
  is_default: boolean;
}

interface RelationshipManagerOption {
  id: string;
  name: string;
}

interface UnitOption {
  id: string;
  unitCode: string;
  unitType: string | null;
  /** Mayvees only -- the unit's free-text project, e.g. "Trimnell Tower". */
  projectName: string | null;
}

function maxItemsFor(type: DocType, company: Company): number {
  // The approved Mayvees design has a fixed 4-row table (Quantity/Price
  // columns), for both invoice and receipt -- not the 3/2 split the other
  // two companies' templates use.
  if (company === "mayvees") return 4;
  return type === "receipt" ? 2 : 3;
}

function parseAmount(raw: string): number {
  return parseFloat(raw.replace(/[^\d.]/g, "")) || 0;
}

function resizeItems(items: ItemRow[], size: number): ItemRow[] {
  const next = items.slice(0, size);
  while (next.length < size) next.push({ description: "", rawAmount: "", rawQuantity: "", rawUnitPrice: "" });
  return next;
}

function defaultDueDate(installmentIndex: number): string {
  const d = new Date();
  d.setDate(d.getDate() + (installmentIndex + 1) * 30);
  return d.toISOString().slice(0, 10);
}

export default function GenerateForm({
  role,
  initialCompany = "forefront",
}: {
  role: "staff" | "admin";
  initialCompany?: Company;
}) {
  const searchParams = useSearchParams();
  const receiptForId = searchParams.get("receiptFor");
  const editId = role === "admin" ? searchParams.get("edit") : null;
  const [editTarget, setEditTarget] = useState<{
    id: string;
    table: "documents" | "mayvees_documents";
    pdfPath: string | null;
  } | null>(null);
  const isEditMode = Boolean(editTarget);
  const [placeholderItemNotice, setPlaceholderItemNotice] = useState(false);
  const [company, setCompany] = useState<Company>(initialCompany);
  const [docType, setDocType] = useState<DocType>("invoice");
  // Starts empty -- the real number is only assigned atomically at submit
  // time (see handleSubmit), not guessed/previewed beforehand.
  const [number, setNumber] = useState("");
  const [numberAuto, setNumberAuto] = useState(true);
  const [date, setDate] = useState(() => todayISO());
  const [customerId, setCustomerId] = useState("");
  const [customerCode, setCustomerCode] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<SelectedCustomer | null>(null);
  const [customerFallbackName, setCustomerFallbackName] = useState("");
  const [customerUnits, setCustomerUnits] = useState<UnitOption[]>([]);
  const [selectedUnitId, setSelectedUnitId] = useState("");
  const [receiptForUnitId, setReceiptForUnitId] = useState<string | null>(null);
  const [newProjectCodeInput, setNewProjectCodeInput] = useState("");
  const [addingUnit, setAddingUnit] = useState(false);
  const [addUnitError, setAddUnitError] = useState<string | null>(null);
  const [showAddUnit, setShowAddUnit] = useState(false);
  // A new unit is always for some project -- mayvees_projects for Mayvees,
  // the shared (company-scoped) projects table for the other two. Staff
  // can add a brand-new one on the spot for Mayvees; for Fountain/Forefront
  // only an admin can, matching that table's existing "admins can insert
  // projects" policy -- non-admin staff just pick from the existing list.
  const [projects, setProjects] = useState<{ id: string; name: string; prefix: string | null }[]>([]);
  const NEW_PROJECT_OPTION = "__new__";
  const canCreateProject = company === "mayvees" || role === "admin";
  const [selectedProjectForNewUnit, setSelectedProjectForNewUnit] = useState("");
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectPrefix, setNewProjectPrefix] = useState("");
  const [invoiceRef, setInvoiceRef] = useState("");
  const [billingPeriod, setBillingPeriod] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [customerInvoices, setCustomerInvoices] = useState<{ id: string; number: string; amount: number; currency: string }[]>([]);
  const [legacyReceiptInvoice, setLegacyReceiptInvoice] = useState<{ id: string; number: string; amount: number; currency: string } | null>(
    null
  );
  const [relationshipManagers, setRelationshipManagers] = useState<RelationshipManagerOption[]>([]);
  const [relationshipManagerId, setRelationshipManagerId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("Bank Transfer");
  const [currency, setCurrency] = useState<Currency>("NGN");
  const [items, setItems] = useState<ItemRow[]>(() => resizeItems([], maxItemsFor("invoice", initialCompany)));
  const [bankAccounts, setBankAccounts] = useState<BankAccountOption[]>([]);
  const [selectedBankAccountId, setSelectedBankAccountId] = useState("");
  const [signatureName, setSignatureName] = useState("");
  const [signatureFile, setSignatureFile] = useState<File | null>(null);
  const [amountWords, setAmountWords] = useState("");
  const [wordsTouched, setWordsTouched] = useState(false);
  const [installmentsEnabled, setInstallmentsEnabled] = useState(false);
  const [installmentCount, setInstallmentCount] = useState(2);
  const [installmentDueDates, setInstallmentDueDates] = useState<string[]>(() => [
    defaultDueDate(0),
    defaultDueDate(1),
  ]);

  const [status, setStatus] = useState<"idle" | "generating" | "error" | "done">("idle");
  // Holds the PDF just produced by a successful submit so "Email" beside the
  // success message can send those exact bytes straight away, with no need
  // to re-download or re-fetch the document from its own page afterward.
  const [lastGenerated, setLastGenerated] = useState<{ bytes: Uint8Array; filename: string; subject: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isReceipt = docType === "receipt";
  const total = useMemo(
    () => items.reduce((sum, it) => sum + parseAmount(it.rawAmount), 0),
    [items]
  );

  const [invoiceLookup, setInvoiceLookup] = useState<{ total: number; paid: number } | null>(null);
  useEffect(() => {
    if (!isReceipt || !invoiceRef.trim()) {
      setInvoiceLookup(null);
      return;
    }
    let active = true;
    const supabase = createClient();
    const handle = setTimeout(async () => {
      const { data: doc } = await supabase
        .from("documents")
        .select("id")
        .eq("company", company)
        .eq("doc_type", "invoice")
        .eq("number", invoiceRef.trim())
        .maybeSingle();
      if (!active) return;
      if (!doc) {
        setInvoiceLookup(null);
        return;
      }
      const { data: status } = await supabase
        .from("invoice_status")
        .select("invoice_total_minor, amount_paid_minor")
        .eq("invoice_id", doc.id)
        .single();
      if (!active) return;
      setInvoiceLookup({
        total: (status?.invoice_total_minor ?? 0) / 100,
        paid: (status?.amount_paid_minor ?? 0) / 100,
      });
    }, 350);
    return () => {
      active = false;
      clearTimeout(handle);
    };
  }, [isReceipt, company, invoiceRef]);

  const isOverpaying = invoiceLookup !== null && total > invoiceLookup.total - invoiceLookup.paid + 0.01;
  const currencySymbol = CURRENCY_SYMBOLS[currency];
  const totalLabel = isReceipt ? "Total Paid" : "Total Due";
  const numberLabel = isReceipt ? "Receipt No." : "Invoice No.";
  const filename = documentFilename({ company, type: docType, customerName, number });
  const companyBankAccounts = useMemo(
    () => bankAccounts.filter((a) => a.company === company),
    [bankAccounts, company]
  );
  const selectedBankAccount = companyBankAccounts.find((a) => a.id === selectedBankAccountId) || null;
  const selectedRelationshipManager = relationshipManagers.find((m) => m.id === relationshipManagerId) || null;
  const installmentAmounts = useMemo(() => {
    if (!installmentsEnabled || installmentCount < 2 || total <= 0) return [];
    const base = Math.floor((total / installmentCount) * 100) / 100;
    const amounts = new Array(installmentCount).fill(base);
    const remainder = Math.round((total - base * installmentCount) * 100) / 100;
    amounts[amounts.length - 1] = Math.round((amounts[amounts.length - 1] + remainder) * 100) / 100;
    return amounts;
  }, [installmentsEnabled, installmentCount, total]);

  // resize item rows when doc type or company changes, preserving content
  useEffect(() => {
    setItems((prev) => resizeItems(prev, maxItemsFor(docType, company)));
  }, [docType, company]);

  // resize the installment due-date list when the chosen count changes, preserving existing dates
  useEffect(() => {
    setInstallmentDueDates((prev) => {
      const next = prev.slice(0, installmentCount);
      while (next.length < installmentCount) next.push(defaultDueDate(next.length));
      return next;
    });
  }, [installmentCount]);

  // The real sequential number (FH/INV/2026/001, atomically assigned,
  // never guessed/duplicated) is only fetched at submit time -- see
  // handleSubmit -- so nothing to preview here while numberAuto is true;
  // just clear any leftover value when switching company/type so a stale
  // number from a different combination doesn't linger on screen.
  useEffect(() => {
    if (numberAuto) setNumber("");
  }, [company, docType, numberAuto]);

  // load admin-managed bank accounts and relationship managers once; RLS
  // allows any authenticated staff to read them
  useEffect(() => {
    const supabase = createClient();
    supabase
      .from("bank_accounts")
      .select("id, company, bank_name, account_name, account_number, is_default")
      .then(({ data }) => setBankAccounts(data ?? []));
    supabase
      .from("relationship_managers")
      .select("id, name")
      .order("name")
      .then(({ data }) => setRelationshipManagers(data ?? []));
  }, []);

  // switch to the selected company's default bank account (or its first one) when it changes
  useEffect(() => {
    const preferred = companyBankAccounts.find((a) => a.is_default) || companyBankAccounts[0];
    setSelectedBankAccountId(preferred?.id || "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [company, bankAccounts]);

  // This company's project list, for the "add a unit" project picker below.
  useEffect(() => {
    const supabase = createClient();
    const query =
      company === "mayvees"
        ? supabase.from("mayvees_projects").select("id, name, prefix").order("name")
        : supabase.from("projects").select("id, name, prefix").eq("company", company).order("name");
    query.then(({ data }) => setProjects(data ?? []));
  }, [company]);

  // A customer may own more than one unit -- the printed "customer code"
  // should be the specific unit's code, not just the customer's own ID, so
  // staff pick which unit this document is for whenever there's more than one.
  useEffect(() => {
    if (!selectedCustomer) {
      setCustomerUnits([]);
      setSelectedUnitId("");
      return;
    }
    let active = true;
    const supabase = createClient();
    const unitsQuery =
      company === "mayvees"
        ? supabase.from("mayvees_units").select("id, unit_code, unit_type, project_id").eq("occupant_customer_id", selectedCustomer.id)
        : supabase.from("units").select("id, unit_code, unit_type, project_id").eq("customer_id", selectedCustomer.id);
    unitsQuery
      .order("unit_code")
      .then(async ({ data }) => {
        if (!active) return;
        const rows = data ?? [];
        const projectIds = [...new Set(rows.map((u) => (u as { project_id?: string | null }).project_id).filter((v): v is string => !!v))];
        const projectNameById = new Map<string, string>();
        if (projectIds.length) {
          const { data: projects } = await supabase
            .from(company === "mayvees" ? "mayvees_projects" : "projects")
            .select("id, name")
            .in("id", projectIds);
          for (const p of projects ?? []) projectNameById.set(p.id, p.name);
        }
        if (!active) return;
        const units = rows.map((u) => ({
          id: u.id,
          unitCode: u.unit_code,
          unitType: u.unit_type,
          projectName: projectNameById.get((u as { project_id?: string | null }).project_id || "") ?? null,
        }));
        setCustomerUnits(units);
        const preselect =
          receiptForUnitId && units.some((u) => u.id === receiptForUnitId)
            ? receiptForUnitId
            : units.length === 1
              ? units[0].id
              : "";
        setSelectedUnitId(preselect);
      });
    return () => {
      active = false;
    };
  }, [selectedCustomer, receiptForUnitId, company]);

  const selectedUnit = customerUnits.find((u) => u.id === selectedUnitId) || null;
  const effectiveCustomerCode = selectedUnit ? selectedUnit.unitCode : customerCode;

  // A receipt can only ever record payment against a real invoice that was
  // actually generated -- no free-text invoice reference. The picker is
  // scoped to the selected customer's own invoices for the selected
  // company, same pattern as the project-code/unit picker above.
  useEffect(() => {
    if (!isReceipt) {
      setCustomerInvoices([]);
      return;
    }
    if (!selectedCustomer) {
      // A customerless receipt is only reachable via the "Generate receipt"
      // deep link on a legacy invoice raised before customer records
      // existed -- there's no customer to scope a picker to, so it's the
      // one invoice already known from that link, or nothing.
      setCustomerInvoices(legacyReceiptInvoice ? [legacyReceiptInvoice] : []);
      setInvoiceRef(legacyReceiptInvoice?.number ?? "");
      return;
    }
    let active = true;
    const supabase = createClient();
    const invoicesQuery =
      company === "mayvees"
        ? supabase
            .from("mayvees_documents")
            .select("id, number, amount_minor, currency")
            .eq("doc_type", "invoice")
            .eq("customer_ref_id", selectedCustomer.id)
        : supabase
            .from("documents")
            .select("id, number, amount_minor, currency")
            .eq("doc_type", "invoice")
            .eq("company", company)
            .eq("customer_ref_id", selectedCustomer.id);
    invoicesQuery
      .order("created_at", { ascending: false })
      .then(({ data }) => {
        if (!active) return;
        const invoices = (data ?? []).map((inv) => ({ id: inv.id, number: inv.number, amount: inv.amount_minor / 100, currency: inv.currency }));
        setCustomerInvoices(invoices);
        setInvoiceRef((prev) =>
          invoices.some((inv) => inv.number === prev) ? prev : invoices.length === 1 ? invoices[0].number : ""
        );
      });
    return () => {
      active = false;
    };
  }, [isReceipt, company, selectedCustomer, legacyReceiptInvoice]);

  // "Generate receipt" one-click flow from an outstanding invoice on a
  // dashboard: pre-fill everything already known about the invoice so the
  // staff member only has to fill in what's actually new (payment method,
  // relationship manager, signature, and the amount if it's a partial payment).
  useEffect(() => {
    if (!receiptForId) return;
    const supabase = createClient();
    (async () => {
      // Mayvees lives in its own table -- try the shared developer ledger
      // first, then fall back, since this deep link doesn't carry company.
      const { data: developerDoc } = await supabase
        .from("documents")
        .select("company, number, customer, customer_ref_id, unit_id, currency, amount_minor")
        .eq("id", receiptForId)
        .maybeSingle();
      const isMayveesDoc = !developerDoc;
      const doc = developerDoc
        ? developerDoc
        : await supabase
            .from("mayvees_documents")
            .select("number, customer, customer_ref_id, unit_id, currency, amount_minor")
            .eq("id", receiptForId)
            .single()
            .then((r) => (r.data ? { ...r.data, company: "mayvees" as const } : null));
      if (!doc) return;

      const { data: status } = await supabase
        .from(isMayveesDoc ? "mayvees_invoice_status" : "invoice_status")
        .select("balance_minor")
        .eq("invoice_id", receiptForId)
        .single();
      const balance = (status?.balance_minor ?? doc.amount_minor) / 100;

      setCompany(doc.company as Company);
      setDocType("receipt");
      setInvoiceRef(doc.number);
      setCurrency(doc.currency as Currency);
      setItems(
        resizeItems(
          [{ description: `Payment for Invoice #${doc.number}`, rawAmount: balance ? String(balance) : "", rawQuantity: "", rawUnitPrice: "" }],
          maxItemsFor("receipt", doc.company as Company)
        )
      );

      if (doc.customer_ref_id) {
        const { data: cust } = isMayveesDoc
          ? await supabase
              .from("mayvees_customers")
              .select("id, name, client_id, phone, email, address")
              .eq("id", doc.customer_ref_id)
              .single()
              .then((r) => ({ data: r.data ? { ...r.data, customer_id: r.data.client_id, customer_code: r.data.client_id } : null }))
          : await supabase
              .from("customers")
              .select("id, name, customer_id, customer_code, phone, email")
              .eq("id", doc.customer_ref_id)
              .single();
        if (cust) {
          const picked: SelectedCustomer = {
            id: cust.id,
            name: cust.name,
            customerId: cust.customer_id,
            customerCode: cust.customer_code,
            phone: cust.phone,
            email: cust.email,
            address: isMayveesDoc ? (cust as { address?: string | null }).address : undefined,
          };
          setSelectedCustomer(picked);
          setCustomerName(picked.name);
          setCustomerId(picked.customerId);
          setCustomerCode(picked.customerCode);
          setReceiptForUnitId(doc.unit_id || null);
          return;
        }
      }
      // Legacy invoice with no linked customer record -- fall back to the
      // free-text name it was raised under; the picker still requires a
      // real customer to be searched/created before this receipt can link one.
      setCustomerName(doc.customer);
      setCustomerFallbackName(doc.customer);
      setLegacyReceiptInvoice({ id: receiptForId, number: doc.number, amount: doc.amount_minor / 100, currency: doc.currency });
    })();
  }, [receiptForId]);

  // Admin editing an already-generated invoice/receipt in place -- loads
  // everything the same "documents-then-mayvees_documents" fallback the
  // receiptFor flow above already uses, then pre-fills every existing
  // piece of form state. Two real data gaps, disclosed in the UI rather
  // than silently guessed: Forefront/Fountain never persisted real line
  // items (only Mayvees did, in mayvees_document_items), and no company
  // ever persisted the signature name/image -- both only ever lived
  // inside the previously-generated PDF's bytes.
  useEffect(() => {
    if (!editId) return;
    const supabase = createClient();
    (async () => {
      const { data: developerDoc } = await supabase
        .from("documents")
        .select(
          "id, company, doc_type, number, customer, customer_ref_id, unit_id, currency, amount_minor, invoice_ref, invoice_id, payment_method, relationship_manager_id, pdf_path, created_at"
        )
        .eq("id", editId)
        .maybeSingle();
      const isMayveesDoc = !developerDoc;
      const doc = developerDoc
        ? developerDoc
        : await supabase
            .from("mayvees_documents")
            .select(
              "id, doc_type, number, customer, customer_ref_id, unit_id, currency, amount_minor, invoice_id, payment_method, pdf_path, billing_period, due_date, created_at"
            )
            .eq("id", editId)
            .maybeSingle()
            .then((r) => (r.data ? { ...r.data, company: "mayvees" as const } : null));
      if (!doc) return;

      setEditTarget({
        id: doc.id,
        table: isMayveesDoc ? "mayvees_documents" : "documents",
        pdfPath: doc.pdf_path,
      });
      setCompany(doc.company as Company);
      setDocType(doc.doc_type as DocType);
      setNumber(doc.number);
      setNumberAuto(false);
      setDate(doc.created_at.slice(0, 10));
      setCurrency(doc.currency as Currency);
      setPaymentMethod(doc.payment_method || "Bank Transfer");
      if (!isMayveesDoc) {
        setInvoiceRef(developerDoc!.invoice_ref || "");
        setRelationshipManagerId(developerDoc!.relationship_manager_id || "");
      }
      if (isMayveesDoc) {
        const mv = doc as typeof doc & { billing_period?: string | null; due_date?: string | null };
        setBillingPeriod(mv.billing_period || "");
        setDueDate(mv.due_date || "");
      }
      if (doc.doc_type === "receipt" && doc.invoice_id) {
        const { data: inv } = await supabase
          .from(isMayveesDoc ? "mayvees_documents" : "documents")
          .select("number")
          .eq("id", doc.invoice_id)
          .maybeSingle();
        if (inv) setInvoiceRef(inv.number);
      }

      if (doc.customer_ref_id) {
        const { data: cust } = isMayveesDoc
          ? await supabase
              .from("mayvees_customers")
              .select("id, name, client_id, phone, email, address")
              .eq("id", doc.customer_ref_id)
              .maybeSingle()
              .then((r) => ({
                data: r.data
                  ? { ...r.data, customer_id: r.data.client_id, customer_code: r.data.client_id }
                  : null,
              }))
          : await supabase
              .from("customers")
              .select("id, name, customer_id, customer_code, phone, email")
              .eq("id", doc.customer_ref_id)
              .maybeSingle();
        if (cust) {
          const picked: SelectedCustomer = {
            id: cust.id,
            name: cust.name,
            customerId: cust.customer_id,
            customerCode: cust.customer_code,
            phone: cust.phone,
            email: cust.email,
            address: isMayveesDoc ? (cust as { address?: string | null }).address : undefined,
          };
          setSelectedCustomer(picked);
          setCustomerName(picked.name);
          setCustomerId(picked.customerId);
          setCustomerCode(picked.customerCode);
        }
      } else {
        setCustomerName(doc.customer);
        setCustomerFallbackName(doc.customer);
      }
      setReceiptForUnitId(doc.unit_id || null);

      if (isMayveesDoc) {
        const { data: existingItems } = await supabase
          .from("mayvees_document_items")
          .select("description, quantity, unit_price_minor, line_total_minor")
          .eq("document_id", doc.id)
          .order("sort_order", { ascending: true });
        if (existingItems && existingItems.length > 0) {
          setItems(
            resizeItems(
              existingItems.map((it) => ({
                description: it.description,
                rawAmount: fmt(it.line_total_minor / 100),
                rawQuantity: String(it.quantity),
                rawUnitPrice: fmt(it.unit_price_minor / 100),
              })),
              maxItemsFor(doc.doc_type as DocType, "mayvees")
            )
          );
        }
      } else {
        // Same persistence Mayvees already gets (see document_items
        // migration) -- a document created or edited since that landed has
        // its real description here; one from before it (or a legacy
        // Storage-only row with nothing recovered yet) falls back to the
        // placeholder lib/reconstruct-document.ts also uses for the same gap.
        const { data: existingItems } = await supabase
          .from("document_items")
          .select("description, amount_minor")
          .eq("document_id", doc.id)
          .order("sort_order", { ascending: true });
        if (existingItems && existingItems.length > 0) {
          setItems(
            resizeItems(
              existingItems.map((it) => ({
                description: it.description,
                rawAmount: fmt(it.amount_minor / 100),
                rawQuantity: "",
                rawUnitPrice: "",
              })),
              maxItemsFor(doc.doc_type as DocType, doc.company as Company)
            )
          );
        } else {
          const docLabel = doc.doc_type === "invoice" ? "Invoice" : "Receipt";
          setItems(
            resizeItems(
              [
                {
                  description: `${docLabel} #${doc.number} (reconstructed copy -- original line items not stored)`,
                  rawAmount: fmt(doc.amount_minor / 100),
                  rawQuantity: "",
                  rawUnitPrice: "",
                },
              ],
              maxItemsFor(doc.doc_type as DocType, doc.company as Company)
            )
          );
          setPlaceholderItemNotice(true);
        }
      }

      if (doc.doc_type === "invoice") {
        const { data: existingInstallments } = await supabase
          .from(isMayveesDoc ? "mayvees_invoice_installments" : "invoice_installments")
          .select("amount_minor, due_date")
          .eq("invoice_id", doc.id)
          .order("installment_number", { ascending: true });
        if (existingInstallments && existingInstallments.length > 0) {
          setInstallmentsEnabled(true);
          setInstallmentCount(existingInstallments.length);
          setInstallmentDueDates(existingInstallments.map((i) => i.due_date));
        }
      }
    })();
  }, [editId]);

  // amount-in-words auto-fills from the total until the staff edits it manually
  useEffect(() => {
    if (!wordsTouched) setAmountWords(total ? amountToWords(total, currency) : "");
  }, [total, currency, wordsTouched]);

  function updateItem(index: number, patch: Partial<ItemRow>) {
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLastGenerated(null);

    if (!customerName.trim()) {
      setError("Search or add a customer before generating the document.");
      return;
    }
    if (!selectedUnitId) {
      setError(
        customerUnits.length === 0
          ? "Add a project code for this customer before generating the document."
          : "Select which unit this document is for."
      );
      return;
    }
    if (!numberAuto && !number.trim()) {
      setError("Enter a document number, or clear the field to auto-assign one.");
      return;
    }
    if (!items.some((it) => parseAmount(it.rawAmount) > 0)) {
      setError("Add at least one line item with an amount.");
      return;
    }
    if (company === "mayvees" && !isReceipt && !dueDate) {
      setError("Enter a due date before generating this invoice.");
      return;
    }

    setStatus("generating");
    try {
      // Real, atomically-assigned sequential number (FH/INV/2026/001) --
      // only consumed here at submit time, never just from viewing the
      // form, so browsing around never burns a number. Editing an existing
      // document never touches this at all -- its number is fixed.
      let resolvedNumber = number.trim();
      if (numberAuto && !isEditMode) {
        const supabaseForNumber = createClient();
        const { data: nextNumber, error: numberError } =
          company === "mayvees"
            ? await supabaseForNumber.rpc("next_mayvees_document_number", { p_doc_type: docType })
            : await supabaseForNumber.rpc("next_document_number", { p_company: company, p_doc_type: docType });
        if (numberError || !nextNumber) {
          throw new Error(numberError?.message || "Could not assign a document number.");
        }
        resolvedNumber = nextNumber;
        setNumber(resolvedNumber);
      }

      const billingItems: BillingLineItem[] = items.map((it) => {
        const num = parseAmount(it.rawAmount);
        const base: BillingLineItem = { description: it.description, amount: num ? fmt(num) : "" };
        if (company === "mayvees") {
          const qty = parseAmount(it.rawQuantity);
          const price = parseAmount(it.rawUnitPrice);
          if (qty) base.quantity = qty;
          if (price) base.unitPrice = fmt(price);
        }
        return base;
      });

      let signatureImage: { bytes: Uint8Array; mime: string } | null = null;
      if (signatureFile) {
        signatureImage = {
          bytes: new Uint8Array(await signatureFile.arrayBuffer()),
          mime: signatureFile.type,
        };
      }

      const { bytes, filename: outName } = await generateDocumentPdf({
        company,
        type: docType,
        number: resolvedNumber,
        date: formatDateLabel(date),
        customerId: customerId.trim(),
        customerCode: effectiveCustomerCode.trim(),
        customerName: customerName.trim(),
        customerPhone: selectedCustomer?.phone || "",
        customerAddress: selectedCustomer?.address || "",
        projectName: selectedUnit?.projectName || undefined,
        dueDate: company === "mayvees" && !isReceipt ? formatDateLabel(dueDate) || undefined : undefined,
        billingPeriod: company === "mayvees" && !isReceipt ? billingPeriod.trim() : undefined,
        invoiceRef: invoiceRef.trim(),
        relationshipManager: selectedRelationshipManager?.name || "",
        paymentMethod,
        items: billingItems,
        currencySymbol,
        total: fmt(total),
        amountInWords: amountWords.trim(),
        bank: {
          name: selectedBankAccount?.bank_name || "",
          accountName: selectedBankAccount?.account_name || "",
          accountNumber: selectedBankAccount?.account_number || "",
        },
        signatureName: signatureName.trim(),
        signatureImage,
      });
      downloadBlob(bytes, outName);
      setLastGenerated({
        bytes,
        filename: outName,
        subject: `${isReceipt ? "Receipt" : "Invoice"} ${resolvedNumber} for ${selectedCustomer?.name || "—"} — ${BRANDS[company].account}`,
      });

      const supabaseForUpload = createClient();
      const {
        data: { user },
      } = await supabaseForUpload.auth.getUser();

      let pdfPath: string | null = null;
      if (user) {
        // Editing overwrites the same Storage object the original PDF
        // lives at, rather than uploading a fresh one under today's
        // filename -- otherwise the old file would be silently orphaned
        // (never referenced again, never cleaned up) every time an edit
        // changed the filename-relevant fields (customer name, number).
        const storagePath = isEditMode && editTarget!.pdfPath ? editTarget!.pdfPath : `${user.id}/${company}/${docType}/${outName}`;
        const { error: uploadError } = await supabaseForUpload.storage
          .from("documents")
          .upload(storagePath, new Blob([new Uint8Array(bytes)], { type: "application/pdf" }), {
            contentType: "application/pdf",
            upsert: true,
          });
        if (!uploadError) pdfPath = storagePath;
      }

      const resolvedInvoiceId = isReceipt
        ? customerInvoices.find((inv) => inv.number === invoiceRef)?.id ?? legacyReceiptInvoice?.id ?? null
        : null;

      const res = isEditMode
        ? await fetch("/api/documents", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              id: editTarget!.id,
              company,
              customer: customerName.trim(),
              customer_ref_id: selectedCustomer?.id ?? null,
              unit_id: selectedUnitId || null,
              amount: total,
              amount_minor: Math.round(total * 100),
              currency,
              invoice_ref: isReceipt ? invoiceRef.trim() || null : null,
              invoice_id: resolvedInvoiceId,
              billing_period: company === "mayvees" && !isReceipt ? billingPeriod.trim() || null : null,
              due_date: company === "mayvees" && !isReceipt ? dueDate || null : null,
              payment_method: isReceipt ? paymentMethod : null,
              relationship_manager_id: isReceipt ? relationshipManagerId || null : null,
              pdf_path: pdfPath,
            }),
          })
        : await fetch("/api/documents", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              company,
              doc_type: docType,
              number: resolvedNumber,
              customer: customerName.trim(),
              customer_ref_id: selectedCustomer?.id ?? null,
              unit_id: selectedUnitId || null,
              amount: total,
              amount_minor: Math.round(total * 100),
              currency,
              invoice_ref: isReceipt ? invoiceRef.trim() || null : null,
              invoice_id: resolvedInvoiceId,
              billing_period: company === "mayvees" && !isReceipt ? billingPeriod.trim() || null : null,
              due_date: company === "mayvees" && !isReceipt ? dueDate || null : null,
              payment_method: isReceipt ? paymentMethod : null,
              relationship_manager_id: isReceipt ? relationshipManagerId || null : null,
              pdf_path: pdfPath,
            }),
          });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "Document generated, but logging it failed.");
      }

      const { id: documentId } = await res.json();
      const supabase = createClient();

      if (company === "mayvees") {
        // Real Quantity/Price breakdown, persisted so a later reconstruction
        // (if the original PDF isn't on file) can show the real line items
        // instead of a single summarizing line. Editing replaces the whole
        // set rather than diffing -- no per-row ids are tracked in the
        // form's item state, so delete-then-reinsert is the simplest
        // correct way to make the stored items match what's on screen.
        if (isEditMode) await supabase.from("mayvees_document_items").delete().eq("document_id", documentId);
        const itemRows = items
          .filter((it) => it.description.trim() && parseAmount(it.rawAmount) > 0)
          .map((it, i) => ({
            document_id: documentId,
            description: it.description.trim(),
            quantity: parseAmount(it.rawQuantity) || 1,
            unit_price_minor: Math.round((parseAmount(it.rawUnitPrice) || parseAmount(it.rawAmount)) * 100),
            line_total_minor: Math.round(parseAmount(it.rawAmount) * 100),
            sort_order: i,
          }));
        if (itemRows.length > 0) await supabase.from("mayvees_document_items").insert(itemRows);
      } else {
        // Same persistence Mayvees already gets (see document_items
        // migration) -- Fountain/Forefront never had anywhere to keep the
        // real description once the PDF was generated, which is why their
        // statements could only ever show a generic fallback line.
        if (isEditMode) await supabase.from("document_items").delete().eq("document_id", documentId);
        const itemRows = items
          .filter((it) => it.description.trim() && parseAmount(it.rawAmount) > 0)
          .map((it, i) => ({
            document_id: documentId,
            description: it.description.trim(),
            amount_minor: Math.round(parseAmount(it.rawAmount) * 100),
            sort_order: i,
          }));
        if (itemRows.length > 0) await supabase.from("document_items").insert(itemRows);
      }

      if (!isReceipt && isEditMode) {
        // Same delete-then-reinsert reasoning as the Mayvees items above.
        await supabase
          .from(company === "mayvees" ? "mayvees_invoice_installments" : "invoice_installments")
          .delete()
          .eq("invoice_id", documentId);
      }

      if (!isReceipt && installmentsEnabled && installmentAmounts.length > 0) {
        if (company === "mayvees") {
          await supabase.from("mayvees_invoice_installments").insert(
            installmentAmounts.map((amt, i) => ({
              invoice_id: documentId,
              installment_number: i + 1,
              amount_minor: Math.round(amt * 100),
              due_date: installmentDueDates[i],
            }))
          );
        } else {
          await supabase.from("invoice_installments").insert(
            installmentAmounts.map((amt, i) => ({
              invoice_id: documentId,
              installment_number: i + 1,
              amount: amt,
              amount_minor: Math.round(amt * 100),
              due_date: installmentDueDates[i],
            }))
          );
        }
      }

      setStatus("done");
    } catch (err) {
      setStatus("error");
      setError(err instanceof Error ? err.message : "Something went wrong.");
    }
  }

  function handleCompanyChange(next: Company) {
    setCompany(next);
    // Customers are company-scoped -- a customer picked for one company
    // shouldn't silently carry over when switching to the other.
    setSelectedCustomer(null);
    setCustomerFallbackName("");
    setCustomerId("");
    setCustomerCode("");
    setCustomerName("");
  }

  function handleCustomerSelect(customer: SelectedCustomer | null) {
    setSelectedCustomer(customer);
    setCustomerFallbackName("");
    setCustomerId(customer?.customerId ?? "");
    setCustomerCode(customer?.customerCode ?? "");
    setCustomerName(customer?.name ?? "");
    setNewProjectCodeInput("");
    setSelectedProjectForNewUnit("");
    setNewProjectName("");
    setNewProjectPrefix("");
    setAddUnitError(null);
    setShowAddUnit(false);
    setLegacyReceiptInvoice(null);
  }

  async function handleAddProjectCode() {
    if (!selectedCustomer || !newProjectCodeInput.trim()) return;
    if (!selectedProjectForNewUnit) {
      setAddUnitError(`Pick a project for this ${company === "mayvees" ? "unit" : "project code"}, or add a new one.`);
      return;
    }
    if (selectedProjectForNewUnit === NEW_PROJECT_OPTION && (!newProjectName.trim() || !newProjectPrefix.trim())) {
      setAddUnitError("Enter both a name and a code for the new project.");
      return;
    }
    setAddingUnit(true);
    setAddUnitError(null);
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const unitCode = newProjectCodeInput.trim();

    let data: { id: string; unit_code: string; unit_type: string | null } | null = null;
    let unitError: { message: string } | null = null;
    let resolvedProjectName: string | null = null;
    if (company === "mayvees") {
      // Mayvees lives in its own tables -- attach this occupant to their
      // building by code, same as the new-customer flow in CustomerSelector.
      const { data: existingUnit } = await supabase
        .from("mayvees_units")
        .select("id, unit_code, unit_type")
        .eq("unit_code", unitCode)
        .maybeSingle();
      if (existingUnit) {
        // Reassigning an already-known unit -- its project was set when it
        // was first created, nothing to resolve here.
        ({ data, error: unitError } = await supabase
          .from("mayvees_units")
          .update({ occupant_customer_id: selectedCustomer.id })
          .eq("id", existingUnit.id)
          .select("id, unit_code, unit_type")
          .single());
      } else {
        let projectId = selectedProjectForNewUnit;
        if (projectId === NEW_PROJECT_OPTION) {
          const { data: newProject, error: projectError } = await supabase
            .from("mayvees_projects")
            .insert({ name: newProjectName.trim(), prefix: newProjectPrefix.trim() })
            .select("id, name, prefix")
            .single();
          if (projectError || !newProject) {
            setAddingUnit(false);
            setAddUnitError(projectError?.message || "Could not save the new project.");
            return;
          }
          projectId = newProject.id;
          resolvedProjectName = newProject.name;
          setProjects((prev) => [...prev, newProject].sort((a, b) => a.name.localeCompare(b.name)));
        } else {
          resolvedProjectName = projects.find((p) => p.id === projectId)?.name || null;
        }
        ({ data, error: unitError } = await supabase
          .from("mayvees_units")
          .insert({
            occupant_customer_id: selectedCustomer.id,
            unit_code: unitCode,
            project_id: projectId,
            created_by: user!.id,
          })
          .select("id, unit_code, unit_type")
          .single());
      }
    } else {
      let projectId = selectedProjectForNewUnit;
      if (projectId === NEW_PROJECT_OPTION) {
        const { data: newProject, error: projectError } = await supabase
          .from("projects")
          .insert({ company, name: newProjectName.trim(), prefix: newProjectPrefix.trim() })
          .select("id, name, prefix")
          .single();
        if (projectError || !newProject) {
          setAddingUnit(false);
          setAddUnitError(projectError?.message || "Could not save the new project.");
          return;
        }
        projectId = newProject.id;
        setProjects((prev) => [...prev, newProject].sort((a, b) => a.name.localeCompare(b.name)));
      }
      ({ data, error: unitError } = await supabase
        .from("units")
        .insert({
          company,
          customer_id: selectedCustomer.id,
          unit_code: unitCode,
          project_id: projectId,
          created_by: user!.id,
        })
        .select("id, unit_code, unit_type")
        .single());
    }
    setAddingUnit(false);
    if (unitError || !data) {
      setAddUnitError(unitError?.message || "Could not save the project code.");
      return;
    }
    const unit: UnitOption = { id: data.id, unitCode: data.unit_code, unitType: data.unit_type, projectName: resolvedProjectName };
    setCustomerUnits((prev) => [...prev, unit]);
    setSelectedUnitId(unit.id);
    setNewProjectCodeInput("");
    setSelectedProjectForNewUnit("");
    setNewProjectName("");
    setNewProjectPrefix("");
    setShowAddUnit(false);
  }

  // Shown above the unit-code input whenever a brand-new unit is being
  // added -- every unit belongs to some project. Only Mayvees and admins
  // (on Fountain/Forefront) can add a brand-new one on the spot; everyone
  // else just picks from the existing list, matching each table's own
  // insert policy.
  const projectPicker = (
    <div style={{ marginBottom: 8 }}>
      <label htmlFor="unitProject">Project</label>
      <select id="unitProject" value={selectedProjectForNewUnit} onChange={(e) => setSelectedProjectForNewUnit(e.target.value)}>
        <option value="">— Select a project —</option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
            {p.prefix ? ` (${p.prefix})` : ""}
          </option>
        ))}
        {canCreateProject && <option value={NEW_PROJECT_OPTION}>+ Add a new project…</option>}
      </select>
      {!canCreateProject && (
        <p className="hint">Only an admin can add a new project -- ask one to add it first if it&apos;s not listed.</p>
      )}
      {selectedProjectForNewUnit === NEW_PROJECT_OPTION && (
        <div style={{ marginTop: 8, display: "flex", gap: 8 }}>
          <input placeholder="Project name, e.g. Mitchel Villa" value={newProjectName} onChange={(e) => setNewProjectName(e.target.value)} />
          <input placeholder="Project code, e.g. MTV" value={newProjectPrefix} onChange={(e) => setNewProjectPrefix(e.target.value)} />
        </div>
      )}
    </div>
  );

  // Picking the wrong project from the dropdown isn't something the app
  // can block -- the unit number and the project are two separate inputs --
  // but it can flag the mismatch so it doesn't go unnoticed.
  const selectedProjectPrefix =
    selectedProjectForNewUnit === NEW_PROJECT_OPTION
      ? newProjectPrefix
      : projects.find((p) => p.id === selectedProjectForNewUnit)?.prefix || "";
  const unitProjectMismatchWarning =
    selectedProjectPrefix && unitProjectPrefixMismatch(newProjectCodeInput, selectedProjectPrefix) ? (
      <p className="warn">
        &quot;{newProjectCodeInput}&quot; doesn&apos;t start with &quot;{selectedProjectPrefix}&quot; -- double check this unit really
        belongs to the selected project.
      </p>
    ) : null;

  return (
    <div className="theme" style={companyThemeVars(company)}>
      <PageHeader
        title="Generate a document"
        description={`${BRANDS[company].name} · enter the details, download the branded PDF.`}
      />
      <main className="wrap">
        <section>
          <form onSubmit={handleSubmit}>
            {isEditMode ? (
              <div className="panel" style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ fontWeight: 700, color: "var(--deep)" }}>
                  Editing {number} for {BRANDS[company].account}
                </span>
                <span className="hint" style={{ marginTop: 0 }}>
                  Company, document type, and the number can&apos;t be changed here.
                </span>
              </div>
            ) : (
              <>
                <div className="co-row" role="group" aria-label="Company">
                  <button
                    type="button"
                    className="co"
                    aria-pressed={company === "forefront"}
                    onClick={() => handleCompanyChange("forefront")}
                  >
                    <span className="plate plate-ff">
                      <span className="pw">FOREFRONT</span>
                    </span>
                    <span className="co-foot">
                      <span className="co-name">Forefront Development</span>
                      <span className="co-tick" />
                    </span>
                  </button>
                  <button
                    type="button"
                    className="co"
                    aria-pressed={company === "fountain"}
                    onClick={() => handleCompanyChange("fountain")}
                  >
                    <span className="plate plate-fh">
                      <span className="pw">FOUNTAIN HAVENS</span>
                      <span className="pr" />
                    </span>
                    <span className="co-foot">
                      <span className="co-name">Fountain Havens</span>
                      <span className="co-tick" />
                    </span>
                  </button>
                  <button
                    type="button"
                    className="co"
                    aria-pressed={company === "mayvees"}
                    onClick={() => handleCompanyChange("mayvees")}
                  >
                    <span className="plate plate-mv">
                      <span className="pw">MAYVEES</span>
                    </span>
                    <span className="co-foot">
                      <span className="co-name">Mayvees</span>
                      <span className="co-tick" />
                    </span>
                  </button>
                </div>

                <div className="seg" role="group" aria-label="Document type">
                  <button type="button" aria-pressed={!isReceipt} onClick={() => setDocType("invoice")}>
                    Invoice
                    <span className="seg-sub">Request payment</span>
                  </button>
                  <button type="button" aria-pressed={isReceipt} onClick={() => setDocType("receipt")}>
                    Receipt
                    <span className="seg-sub">Confirm payment</span>
                  </button>
                </div>
              </>
            )}

            <div className="panel">
              <div className="panel-h">
                <span className="n">01</span>
                <h2>Document details</h2>
              </div>
              <div className="grid2">
                <div className="field">
                  <label htmlFor="number">{numberLabel}</label>
                  <input
                    id="number"
                    disabled={isEditMode}
                    placeholder={numberAuto ? "Auto-assigned when generated" : ""}
                    value={number}
                    onChange={(e) => {
                      setNumber(e.target.value);
                      setNumberAuto(false);
                    }}
                  />
                </div>
                <div className="field">
                  <label htmlFor="date">Date</label>
                  <input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                </div>
              </div>
            </div>

            <div className="panel">
              <div className="panel-h">
                <span className="n">02</span>
                <h2>Customer</h2>
              </div>
              <CustomerSelector
                company={company}
                selected={selectedCustomer}
                fallbackName={customerFallbackName}
                onSelect={handleCustomerSelect}
                isAdmin={role === "admin"}
              />
              {!selectedCustomer && <p className="hint">Search an existing customer, or add a new one.</p>}

              {selectedCustomer && customerUnits.length > 0 && (
                <div className="field" style={{ marginTop: 12 }}>
                  <label htmlFor="unit">{company === "mayvees" ? "Unit Number" : "Project Code"}</label>
                  <select id="unit" value={selectedUnitId} onChange={(e) => setSelectedUnitId(e.target.value)}>
                    {customerUnits.length > 1 && <option value="">— Select a unit —</option>}
                    {customerUnits.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.unitCode}
                        {u.unitType ? ` — ${u.unitType}` : ""}
                      </option>
                    ))}
                  </select>
                  <p className="hint">
                    {customerUnits.length > 1
                      ? "This customer owns multiple units — pick which one this document is for."
                      : "The customer code printed on the document comes from this unit."}
                  </p>
                  {!showAddUnit ? (
                    <button
                      type="button"
                      className="section-link"
                      style={{ marginTop: 8 }}
                      onClick={() => setShowAddUnit(true)}
                    >
                      + Add another {company === "mayvees" ? "unit" : "project"}
                    </button>
                  ) : (
                    <div style={{ marginTop: 8 }}>
                      {projectPicker}
                      <input
                        id="newProjectCode"
                        placeholder={company === "mayvees" ? "e.g. JVS-009" : "e.g. TRT-006"}
                        value={newProjectCodeInput}
                        onChange={(e) => setNewProjectCodeInput(e.target.value)}
                      />
                      {unitProjectMismatchWarning}
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ marginTop: 8 }}
                        disabled={addingUnit || !newProjectCodeInput.trim()}
                        onClick={handleAddProjectCode}
                      >
                        {addingUnit ? "Adding…" : company === "mayvees" ? "Add unit number" : "Add project code"}
                      </button>
                      {addUnitError && (
                        <p className="err" style={{ display: "block" }}>
                          {addUnitError}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {selectedCustomer && customerUnits.length === 0 && (
                <div className="field" style={{ marginTop: 12 }}>
                  <label htmlFor="newProjectCode">{company === "mayvees" ? "Unit Number" : "Project Code"}</label>
                  {projectPicker}
                  <input
                    id="newProjectCode"
                    placeholder={company === "mayvees" ? "e.g. JVS-009" : "e.g. TRT-006"}
                    value={newProjectCodeInput}
                    onChange={(e) => setNewProjectCodeInput(e.target.value)}
                  />
                  {unitProjectMismatchWarning}
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ marginTop: 8 }}
                    disabled={addingUnit || !newProjectCodeInput.trim()}
                    onClick={handleAddProjectCode}
                  >
                    {addingUnit ? "Adding…" : company === "mayvees" ? "Add unit number" : "Add project code"}
                  </button>
                  {addUnitError && (
                    <p className="err" style={{ display: "block" }}>
                      {addUnitError}
                    </p>
                  )}
                  <p className="hint">
                    This customer has no {company === "mayvees" ? "unit number" : "project code"} on file yet — add
                    one before generating a document for them. It won&apos;t be assigned automatically.
                  </p>
                </div>
              )}
              {company === "mayvees" && !isReceipt && (
                <div className="field" style={{ marginTop: 12 }}>
                  <label htmlFor="dueDate">Due Date</label>
                  <input id="dueDate" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                </div>
              )}
              {company === "mayvees" && !isReceipt && (
                <div className="field" style={{ marginTop: 12 }}>
                  <label htmlFor="billingPeriod">Billing Period</label>
                  <input
                    id="billingPeriod"
                    placeholder="e.g. Jan 2026 - Dec 2026"
                    value={billingPeriod}
                    onChange={(e) => setBillingPeriod(e.target.value)}
                  />
                  <p className="hint">The service-charge period this invoice covers.</p>
                </div>
              )}
            </div>

            {isReceipt && (
              <div className="panel">
                <div className="panel-h">
                  <span className="n">—</span>
                  <h2>Payment reference</h2>
                </div>
                <div className="grid2">
                  <div className="field">
                    <label htmlFor="invoiceRef">Invoice (optional)</label>
                    {customerInvoices.length === 0 ? (
                      <select id="invoiceRef" value="" disabled>
                        <option value="">
                          {selectedCustomer || legacyReceiptInvoice
                            ? "This customer has no invoices on file"
                            : "Select a customer first"}
                        </option>
                      </select>
                    ) : (
                      <select id="invoiceRef" value={invoiceRef} onChange={(e) => setInvoiceRef(e.target.value)}>
                        <option value="">— No invoice —</option>
                        {customerInvoices.map((inv) => (
                          <option key={inv.number} value={inv.number}>
                            {inv.number} — {CURRENCY_SYMBOLS[inv.currency as Currency] || inv.currency}{" "}
                            {fmt(Number(inv.amount))}
                          </option>
                        ))}
                      </select>
                    )}
                    <p className="hint">
                      {customerInvoices.length === 0
                        ? "This customer has no invoices on file -- the receipt will be recorded without one."
                        : "Link the invoice this payment settles, or leave it unlinked if there isn't one on file."}
                    </p>
                  </div>
                  {company !== "mayvees" && (
                    <div className="field">
                      <label htmlFor="relationshipManager">Relationship manager</label>
                      <select
                        id="relationshipManager"
                        value={relationshipManagerId}
                        onChange={(e) => setRelationshipManagerId(e.target.value)}
                      >
                        <option value="">— None —</option>
                        {relationshipManagers.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="field">
                    <label htmlFor="paymentMethod">Payment method</label>
                    <select
                      id="paymentMethod"
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                    >
                      <option>Bank Transfer</option>
                      <option>Cash</option>
                      <option>POS</option>
                      <option>Card Payment</option>
                      <option>Cheque</option>
                      <option>Online Transfer</option>
                      <option>USSD</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            <div className="panel">
              <div className="panel-h">
                <span className="n">03</span>
                <h2>Line items</h2>
              </div>
              {placeholderItemNotice && (
                <p className="hint" style={{ display: "block", marginBottom: 10 }}>
                  The original line item description wasn&apos;t stored for this company -- only the total was.
                  This is a placeholder standing in for it; edit it to describe what&apos;s actually being billed.
                </p>
              )}
              <div className="grid2" style={{ marginBottom: 12 }}>
                <div className="field">
                  <label htmlFor="currency">Currency</label>
                  <select id="currency" value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>
                    {CURRENCY_CODES.map((code) => (
                      <option key={code} value={code}>
                        {CURRENCIES[code].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                {items.map((it, i) => (
                  <div className="item-row" key={i}>
                    <div className="field">
                      <label>
                        Description {i + 1}
                        {i > 0 ? " (optional)" : ""}
                      </label>
                      <textarea
                        rows={2}
                        value={it.description}
                        onChange={(e) => updateItem(i, { description: e.target.value })}
                      />
                    </div>
                    {company === "mayvees" ? (
                      <>
                        <div className="field" style={{ maxWidth: 90 }}>
                          <label>Qty</label>
                          <input
                            inputMode="decimal"
                            placeholder="1"
                            value={it.rawQuantity}
                            onChange={(e) => {
                              const qty = parseAmount(e.target.value);
                              const price = parseAmount(it.rawUnitPrice);
                              updateItem(i, {
                                rawQuantity: e.target.value,
                                rawAmount: qty && price ? fmt(qty * price) : it.rawAmount,
                              });
                            }}
                          />
                        </div>
                        <div className="field">
                          <label>Unit Price</label>
                          <input
                            inputMode="decimal"
                            placeholder="0.00"
                            value={it.rawUnitPrice}
                            onChange={(e) => {
                              const price = parseAmount(e.target.value);
                              const qty = parseAmount(it.rawQuantity);
                              updateItem(i, {
                                rawUnitPrice: e.target.value,
                                rawAmount: qty && price ? fmt(qty * price) : it.rawAmount,
                              });
                            }}
                          />
                        </div>
                        <div className="field">
                          <label>Total</label>
                          <input value={it.rawAmount ? `${currencySymbol} ${it.rawAmount}` : ""} disabled readOnly />
                        </div>
                      </>
                    ) : (
                      <div className="field">
                        <label>Amount</label>
                        <input
                          inputMode="decimal"
                          placeholder="0.00"
                          value={it.rawAmount}
                          onChange={(e) => updateItem(i, { rawAmount: e.target.value })}
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <p className="row-note">
                {isReceipt ? "Receipts" : "Invoices"} have space for {maxItemsFor(docType, company)} line items.
              </p>
              <div className="totalbar">
                <span>{totalLabel}</span>
                <span className="tv">
                  {currencySymbol} {fmt(total)}
                </span>
              </div>

              {isReceipt && invoiceLookup && (
                <div style={{ marginTop: 14 }}>
                  <div className="outstanding-rows">
                    <div className="outstanding-row">
                      <span className="outstanding-row-name">Invoice total</span>
                      <span className="outstanding-row-value">
                        {currencySymbol} {fmt(invoiceLookup.total)}
                      </span>
                    </div>
                    <div className="outstanding-row">
                      <span className="outstanding-row-name">Paid so far</span>
                      <span className="outstanding-row-value">
                        {currencySymbol} {fmt(invoiceLookup.paid)}
                      </span>
                    </div>
                    <div className="outstanding-row">
                      <span className="outstanding-row-name">This payment</span>
                      <span className="outstanding-row-value">
                        {currencySymbol} {fmt(total)}
                      </span>
                    </div>
                    <div className="outstanding-row">
                      <span className="outstanding-row-name">Remaining</span>
                      <span className="outstanding-row-value">
                        {currencySymbol} {fmt(Math.max(invoiceLookup.total - invoiceLookup.paid - total, 0))}
                      </span>
                    </div>
                  </div>
                  {isOverpaying && (
                    <p className="err" style={{ display: "block", marginTop: 10 }}>
                      This payment is more than the {currencySymbol} {fmt(Math.max(invoiceLookup.total - invoiceLookup.paid, 0))}{" "}
                      remaining on this invoice. Double check the amount before generating.
                    </p>
                  )}
                </div>
              )}

              <div className="field" style={{ marginTop: 12 }}>
                <label htmlFor="amountWords">Amount in words</label>
                <input
                  id="amountWords"
                  value={amountWords}
                  onChange={(e) => {
                    setAmountWords(e.target.value);
                    setWordsTouched(e.target.value.trim() !== "");
                  }}
                />
                <p className="hint">Written automatically from the total — edit if you prefer different wording.</p>
              </div>

              {!isReceipt && (
                <div style={{ marginTop: 16 }}>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600, color: "var(--deep)" }}>
                    <input
                      type="checkbox"
                      checked={installmentsEnabled}
                      onChange={(e) => setInstallmentsEnabled(e.target.checked)}
                    />
                    Split into installments
                  </label>
                  {installmentsEnabled && (
                    <div style={{ marginTop: 12 }}>
                      <div className="field" style={{ maxWidth: 220 }}>
                        <label htmlFor="installmentCount">Number of installments</label>
                        <select
                          id="installmentCount"
                          value={installmentCount}
                          onChange={(e) => setInstallmentCount(Number(e.target.value))}
                        >
                          {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div style={{ marginTop: 10 }}>
                        {installmentDueDates.map((date, i) => (
                          <div className="item-row" key={i}>
                            <div className="field">
                              <label>Installment {i + 1} due date</label>
                              <input
                                type="date"
                                value={date}
                                onChange={(e) => {
                                  const next = [...installmentDueDates];
                                  next[i] = e.target.value;
                                  setInstallmentDueDates(next);
                                }}
                              />
                            </div>
                            <div className="field">
                              <label>Amount</label>
                              <input value={`${currencySymbol} ${fmt(installmentAmounts[i] || 0)}`} readOnly disabled />
                            </div>
                          </div>
                        ))}
                      </div>
                      <p className="hint">Amounts are split evenly across the total; only due dates are editable.</p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {!isReceipt && (
              <div className="panel">
                <div className="panel-h">
                  <span className="n">04</span>
                  <h2>Bank details</h2>
                </div>
                {companyBankAccounts.length === 0 ? (
                  <p className="hint">
                    No bank accounts saved for {BRANDS[company].account} yet.
                    {role === "admin" ? (
                      <>
                        {" "}
                        <a href="/admin/settings" className="section-link">
                          Add one in Settings
                        </a>
                        .
                      </>
                    ) : (
                      " Ask an admin to add one in Settings."
                    )}
                  </p>
                ) : (
                  <>
                    <div className="field">
                      <label htmlFor="bankAccount">Account</label>
                      <select
                        id="bankAccount"
                        value={selectedBankAccountId}
                        onChange={(e) => setSelectedBankAccountId(e.target.value)}
                      >
                        {companyBankAccounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.bank_name} — {a.account_number}
                            {a.is_default ? " (default)" : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                    {selectedBankAccount && (
                      <p className="hint">
                        {selectedBankAccount.account_name} · {selectedBankAccount.bank_name} ·{" "}
                        {selectedBankAccount.account_number}
                      </p>
                    )}
                  </>
                )}
              </div>
            )}

            <div className="panel">
              <div className="panel-h">
                <span className="n">05</span>
                <h2>Authorized signature</h2>
              </div>
              {isEditMode && (
                <p className="hint" style={{ display: "block", marginBottom: 10 }}>
                  The original signature was never stored (only baked into the PDF) -- it starts blank here.
                  Re-type the name or re-upload the image if the re-generated PDF should show one.
                </p>
              )}
              <div className="grid2">
                <div className="field">
                  <label htmlFor="signatureName">Typed name</label>
                  <input
                    id="signatureName"
                    placeholder="e.g. C. Umeh"
                    value={signatureName}
                    onChange={(e) => setSignatureName(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="signatureImage">Or signature image (PNG/JPG)</label>
                  <input
                    id="signatureImage"
                    type="file"
                    accept="image/png,image/jpeg"
                    onChange={(e) => setSignatureFile(e.target.files?.[0] || null)}
                  />
                  <p className="hint">If you add an image, it&apos;s used instead of the typed name.</p>
                </div>
              </div>
            </div>

            <button type="submit" className="btn-primary" disabled={status === "generating"}>
              {status === "generating" ? (
                "Preparing PDF…"
              ) : (
                <>
                  <DownloadIcon />
                  {isEditMode ? "Save changes" : isReceipt ? "Download receipt PDF" : "Download invoice PDF"}
                </>
              )}
            </button>
            {error && (
              <p className="err" style={{ display: "block" }}>
                {error}
              </p>
            )}
            {status === "done" && (
              <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <p className="ok" style={{ display: "block", margin: 0 }}>
                  Document generated and logged.
                </p>
                {lastGenerated && (
                  <EmailDocumentButton
                    source={{ kind: "bytes", bytes: lastGenerated.bytes, filename: lastGenerated.filename }}
                    defaultTo={selectedCustomer?.email || ""}
                    defaultSubject={lastGenerated.subject}
                    customerName={selectedCustomer?.name}
                  />
                )}
              </div>
            )}
          </form>
        </section>

        <aside className="stub">
          <p className="stub-cap">Live preview</p>
          <div className={`stub-doc ${company}`} aria-live="polite">
            <div className="stub-head">
              <span className="brand">{BRANDS[company].name.toUpperCase()}</span>
              <span className="doctype">{isReceipt ? "RECEIPT" : "INVOICE"}</span>
            </div>
            <div className="stub-body">
              <dl>
                <dt>{numberLabel}</dt>
                <dd>{number.trim() || "—"}</dd>
                <dt>Date</dt>
                <dd>{formatDateLabel(date) || "—"}</dd>
                <dt>Customer</dt>
                <dd>{customerName.trim() || "—"}</dd>
              </dl>
              <div className="stub-total">
                <span>{totalLabel}</span>
                <span>
                  {currencySymbol} {fmt(total)}
                </span>
              </div>
            </div>
            <div className="stub-file">{filename}</div>
          </div>
        </aside>
      </main>
    </div>
  );
}

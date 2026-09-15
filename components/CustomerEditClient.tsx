"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { CURRENCIES, CURRENCY_CODES, type Currency } from "@/lib/billing-format";

interface Customer {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address?: string | null;
  starting_balance_minor?: number;
  starting_balance_currency?: string;
}

export default function CustomerEditClient({
  customer,
  table = "customers",
}: {
  customer: Customer;
  /** Mayvees lives in its own table -- no starting-balance concept there. */
  table?: "customers" | "mayvees_customers";
}) {
  const router = useRouter();
  const isMayvees = table === "mayvees_customers";
  const [name, setName] = useState(customer.name);
  const [phone, setPhone] = useState(customer.phone || "");
  const [email, setEmail] = useState(customer.email || "");
  const [address, setAddress] = useState(customer.address || "");
  const [startingBalance, setStartingBalance] = useState(
    customer.starting_balance_minor && customer.starting_balance_minor > 0
      ? String(customer.starting_balance_minor / 100)
      : ""
  );
  const [startingBalanceCurrency, setStartingBalanceCurrency] = useState<Currency>(
    (customer.starting_balance_currency as Currency) || "NGN"
  );
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setOk(false);

    const parsedBalance = parseFloat(startingBalance.replace(/[^\d.]/g, "")) || 0;

    const supabase = createClient();
    const { data, error: updateError } = await supabase
      .from(table)
      .update(
        isMayvees
          ? { name: name.trim(), phone: phone.trim() || null, email: email.trim() || null, address: address.trim() || null }
          : {
              name: name.trim(),
              phone: phone.trim() || null,
              email: email.trim() || null,
              starting_balance_minor: Math.round(parsedBalance * 100),
              starting_balance_currency: startingBalanceCurrency,
            }
      )
      .eq("id", customer.id)
      .select("id")
      .maybeSingle();

    setBusy(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    if (!data) {
      setError("Could not save -- the customer record may have been removed.");
      return;
    }
    setOk(true);
    router.refresh();
  }

  async function handleDelete() {
    if (!confirm(`Move ${customer.name} to Trash? An admin can restore them from Admin → Trash.`)) return;
    setDeleting(true);
    setDeleteError(null);
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    // Soft delete -- moves to Trash instead of being destroyed, so a
    // mistaken click is recoverable.
    const { error: deleteErr } = await supabase
      .from(table)
      .update({ deleted_at: new Date().toISOString(), deleted_by: user?.id ?? null })
      .eq("id", customer.id);
    setDeleting(false);
    if (deleteErr) {
      setDeleteError(deleteErr.message);
      return;
    }
    router.push("/customers");
    router.refresh();
  }

  return (
    <div className="panel">
      <div className="panel-h">
        <span className="n">—</span>
        <h2>Customer details</h2>
      </div>
      <form onSubmit={handleSave} className="grid2">
        <div className="field">
          <label htmlFor="custName">Name</label>
          <input id="custName" required value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="custPhone">Phone</label>
          <input id="custPhone" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="custEmail">Email</label>
          <input id="custEmail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        {isMayvees && (
          <div className="field">
            <label htmlFor="custAddress">Address</label>
            <input id="custAddress" value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>
        )}
        {!isMayvees && (
          <div className="field">
            <label htmlFor="custStartingBalance">Starting balance</label>
            <div style={{ display: "flex", gap: 8 }}>
              <select
                value={startingBalanceCurrency}
                onChange={(e) => setStartingBalanceCurrency(e.target.value as Currency)}
                style={{ width: 90, flexShrink: 0 }}
              >
                {CURRENCY_CODES.map((code) => (
                  <option key={code} value={code}>
                    {CURRENCIES[code].symbol}
                  </option>
                ))}
              </select>
              <input
                id="custStartingBalance"
                inputMode="decimal"
                placeholder="0.00"
                value={startingBalance}
                onChange={(e) => setStartingBalance(e.target.value)}
              />
            </div>
            <p className="hint">
              For a customer whose relationship predates this system -- shown as context in their history, never
              subtracted from a specific invoice&apos;s balance.
            </p>
          </div>
        )}
        <div style={{ gridColumn: "1 / -1" }}>
          {error && (
            <p className="err" style={{ display: "block" }}>
              {error}
            </p>
          )}
          {ok && (
            <p className="ok" style={{ display: "block" }}>
              Saved.
            </p>
          )}
          <button type="submit" className="btn-primary" disabled={busy} style={{ marginTop: 10 }}>
            {busy ? "Saving…" : "Save changes"}
          </button>
        </div>
      </form>

      <div style={{ marginTop: 20, paddingTop: 16, borderTop: "1px solid var(--line-2)" }}>
        {deleteError && (
          <p className="err" style={{ display: "block", marginBottom: 10 }}>
            {deleteError}
          </p>
        )}
        <button type="button" className="btn-secondary" disabled={deleting} onClick={handleDelete}>
          {deleting ? "Deleting…" : "Delete customer"}
        </button>
      </div>
    </div>
  );
}

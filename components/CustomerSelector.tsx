"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Company } from "@/lib/billing-format";

export interface SelectedCustomer {
  id: string;
  name: string;
  customerId: string;
  customerCode: string;
  phone: string | null;
  /** Mayvees only -- printed on the "Client Address" line. */
  address?: string | null;
}

export default function CustomerSelector({
  company,
  selected,
  fallbackName,
  onSelect,
}: {
  company: Company;
  selected: SelectedCustomer | null;
  fallbackName?: string;
  onSelect: (customer: SelectedCustomer | null) => void;
}) {
  const [customers, setCustomers] = useState<SelectedCustomer[]>([]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newClientId, setNewClientId] = useState("");
  const [newProjectCode, setNewProjectCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const isMayvees = company === "mayvees";

  useEffect(() => {
    let active = true;
    const supabase = createClient();
    const query = isMayvees
      ? supabase.from("mayvees_customers").select("id, name, client_id, phone, address").order("name")
      : supabase.from("customers").select("id, name, customer_id, customer_code, phone").eq("company", company).order("name");
    query.then(({ data }) => {
      if (!active) return;
      setCustomers(
        isMayvees
          ? ((data ?? []) as { id: string; name: string; client_id: string; phone: string | null; address: string | null }[]).map(
              (c) => ({
                id: c.id,
                name: c.name,
                customerId: c.client_id,
                customerCode: c.client_id,
                phone: c.phone,
                address: c.address,
              })
            )
          : ((data ?? []) as { id: string; name: string; customer_id: string; customer_code: string; phone: string | null }[]).map(
              (c) => ({
                id: c.id,
                name: c.name,
                customerId: c.customer_id,
                customerCode: c.customer_code,
                phone: c.phone,
              })
            )
      );
    });
    return () => {
      active = false;
    };
  }, [company, isMayvees]);

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
        setCreating(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return customers.slice(0, 8);
    return customers
      .filter((c) => c.name.toLowerCase().includes(q) || c.customerId.toLowerCase().includes(q))
      .slice(0, 8);
  }, [customers, query]);

  async function handleCreate() {
    if (!newName.trim()) return;
    if (!newProjectCode.trim()) {
      setError(
        `Enter a ${isMayvees ? "unit number" : "project code"} for this customer -- it can't be left blank or assigned automatically.`
      );
      return;
    }
    if (isMayvees && !newClientId.trim()) {
      setError("Enter a Client ID -- Mayvees customers aren't numbered automatically.");
      return;
    }
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const unitCode = newProjectCode.trim();

    if (isMayvees) {
      const { data, error: insertError } = await supabase
        .from("mayvees_customers")
        .insert({ client_id: newClientId.trim(), name: newName.trim(), created_by: user!.id })
        .select("id, name, client_id, phone")
        .single();
      if (insertError || !data) {
        setBusy(false);
        setError(insertError?.message || "Could not create customer.");
        return;
      }

      // A Mayvees occupant attaches to their building by unit code -- to an
      // existing mayvees_units row if one's already on file, or a bare new
      // one otherwise. The owner (a Fountain customer, if any) is resolved
      // live by unit code, never stored here.
      const { data: existingUnit } = await supabase
        .from("mayvees_units")
        .select("id")
        .eq("unit_code", unitCode)
        .maybeSingle();
      const { error: unitError } = existingUnit
        ? await supabase.from("mayvees_units").update({ occupant_customer_id: data.id }).eq("id", existingUnit.id)
        : await supabase.from("mayvees_units").insert({
            unit_code: unitCode,
            occupant_customer_id: data.id,
            created_by: user!.id,
          });
      setBusy(false);
      if (unitError) {
        setError(`Customer created, but the project code could not be saved: ${unitError.message}`);
        return;
      }

      const picked: SelectedCustomer = {
        id: data.id,
        name: data.name,
        customerId: data.client_id,
        customerCode: data.client_id,
        phone: data.phone,
      };
      setCustomers((prev) => [...prev, picked].sort((a, b) => a.name.localeCompare(b.name)));
      onSelect(picked);
      setCreating(false);
      setNewName("");
      setNewClientId("");
      setNewProjectCode("");
      setQuery("");
      setOpen(false);
      return;
    }

    const { data, error: insertError } = await supabase
      .from("customers")
      .insert({ company, name: newName.trim(), created_by: user!.id })
      .select("id, name, customer_id, customer_code, phone")
      .single();
    if (insertError || !data) {
      setBusy(false);
      setError(insertError?.message || "Could not create customer.");
      return;
    }

    const { error: unitError } = await supabase.from("units").insert({
      company,
      customer_id: data.id,
      unit_code: unitCode,
      created_by: user!.id,
    });
    setBusy(false);
    if (unitError) {
      setError(`Customer created, but the project code could not be saved: ${unitError.message}`);
      return;
    }

    const picked: SelectedCustomer = {
      id: data.id,
      name: data.name,
      customerId: data.customer_id,
      customerCode: data.customer_code,
      phone: data.phone,
    };
    setCustomers((prev) => [...prev, picked].sort((a, b) => a.name.localeCompare(b.name)));
    onSelect(picked);
    setCreating(false);
    setNewName("");
    setNewProjectCode("");
    setQuery("");
    setOpen(false);
  }

  if (selected) {
    return (
      <div className="cust-picked">
        <div>
          <div className="cust-picked-name">{selected.name}</div>
          <div className="cust-picked-meta">
            {selected.customerId} · {selected.customerCode}
          </div>
        </div>
        <button type="button" className="section-link" onClick={() => onSelect(null)}>
          Change
        </button>
      </div>
    );
  }

  return (
    <div className="cust-picker" ref={rootRef}>
      <input
        type="text"
        placeholder={fallbackName ? `Search customers (was "${fallbackName}")` : "Search customers by name"}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
      />
      {open && (
        <div className="cust-picker-panel">
          {filtered.map((c) => (
            <button
              type="button"
              key={c.id}
              className="cust-picker-item"
              onClick={() => {
                onSelect(c);
                setOpen(false);
                setQuery("");
              }}
            >
              <span>{c.name}</span>
              <span className="cust-picker-item-meta">{c.customerId}</span>
            </button>
          ))}
          {filtered.length === 0 && !creating && <p className="empty-note">No matches.</p>}
          {!creating ? (
            <button
              type="button"
              className="cust-picker-item cust-picker-add"
              onClick={() => {
                setCreating(true);
                setNewName(query);
              }}
            >
              + Add new customer
            </button>
          ) : (
            <div className="cust-picker-create">
              <input
                type="text"
                placeholder="Customer name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                autoFocus
              />
              {isMayvees && (
                <input
                  type="text"
                  placeholder="Client ID (required, e.g. MV-CUS-009)"
                  value={newClientId}
                  onChange={(e) => setNewClientId(e.target.value)}
                />
              )}
              <input
                type="text"
                placeholder={isMayvees ? "Unit number (required)" : "Project code (required)"}
                value={newProjectCode}
                onChange={(e) => setNewProjectCode(e.target.value)}
              />
              <button type="button" className="btn-secondary" disabled={busy} onClick={handleCreate}>
                {busy ? "Adding…" : "Add"}
              </button>
            </div>
          )}
          {error && <p className="err">{error}</p>}
        </div>
      )}
    </div>
  );
}

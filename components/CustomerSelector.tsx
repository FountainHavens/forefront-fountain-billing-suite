"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { unitProjectPrefixMismatch, type Company } from "@/lib/billing-format";

export interface SelectedCustomer {
  id: string;
  name: string;
  customerId: string;
  customerCode: string;
  phone: string | null;
  email: string | null;
  /** Mayvees only -- printed on the "Client Address" line. */
  address?: string | null;
}

export default function CustomerSelector({
  company,
  selected,
  fallbackName,
  onSelect,
  isAdmin,
}: {
  company: Company;
  selected: SelectedCustomer | null;
  fallbackName?: string;
  onSelect: (customer: SelectedCustomer | null) => void;
  /** Whether a brand-new project can be added inline, not just picked from
   *  the existing list -- Mayvees allows it for any staff; Fountain/Forefront's
   *  shared `projects` table restricts inserts to admins only. */
  isAdmin: boolean;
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

  // A brand-new customer's first unit still belongs to a project, same as
  // one added later from the Generate page (see generate-form.tsx's
  // matching picker) -- this is the other place a unit gets created, and it
  // had no way to set one at all.
  const [projects, setProjects] = useState<{ id: string; name: string; prefix: string | null }[]>([]);
  const NEW_PROJECT_OPTION = "__new__";
  const canCreateProject = isMayvees || isAdmin;
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectPrefix, setNewProjectPrefix] = useState("");

  useEffect(() => {
    const supabase = createClient();
    const query = isMayvees
      ? supabase.from("mayvees_projects").select("id, name, prefix").order("name")
      : supabase.from("projects").select("id, name, prefix").eq("company", company).order("name");
    query.then(({ data }) => setProjects(data ?? []));
  }, [isMayvees, company]);

  useEffect(() => {
    let active = true;
    const supabase = createClient();
    const query = isMayvees
      ? supabase.from("mayvees_customers").select("id, name, client_id, phone, email, address").order("name")
      : supabase.from("customers").select("id, name, customer_id, customer_code, phone, email").eq("company", company).order("name");
    query.then(({ data }) => {
      if (!active) return;
      setCustomers(
        isMayvees
          ? (
              (data ?? []) as { id: string; name: string; client_id: string; phone: string | null; email: string | null; address: string | null }[]
            ).map((c) => ({
                id: c.id,
                name: c.name,
                customerId: c.client_id,
                customerCode: c.client_id,
                phone: c.phone,
                email: c.email,
                address: c.address,
              }))
          : (
              (data ?? []) as { id: string; name: string; customer_id: string; customer_code: string; phone: string | null; email: string | null }[]
            ).map((c) => ({
                id: c.id,
                name: c.name,
                customerId: c.customer_id,
                customerCode: c.customer_code,
                phone: c.phone,
                email: c.email,
              }))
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
    if (!selectedProjectId) {
      setError("Pick a project for this customer's unit, or add a new one.");
      return;
    }
    if (selectedProjectId === NEW_PROJECT_OPTION && (!newProjectName.trim() || !newProjectPrefix.trim())) {
      setError("Enter both a name and a code for the new project.");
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
      let unitError: { message: string } | null = null;
      if (existingUnit) {
        // Reassigning an already-known unit -- its project was set when it
        // was first created, nothing to resolve here.
        ({ error: unitError } = await supabase.from("mayvees_units").update({ occupant_customer_id: data.id }).eq("id", existingUnit.id));
      } else {
        let projectId = selectedProjectId;
        if (projectId === NEW_PROJECT_OPTION) {
          const { data: newProject, error: projectError } = await supabase
            .from("mayvees_projects")
            .insert({ name: newProjectName.trim(), prefix: newProjectPrefix.trim() })
            .select("id, name, prefix")
            .single();
          if (projectError || !newProject) {
            setBusy(false);
            setError(projectError?.message || "Could not save the new project.");
            return;
          }
          projectId = newProject.id;
          setProjects((prev) => [...prev, newProject].sort((a, b) => a.name.localeCompare(b.name)));
        }
        ({ error: unitError } = await supabase.from("mayvees_units").insert({
          unit_code: unitCode,
          occupant_customer_id: data.id,
          project_id: projectId,
          created_by: user!.id,
        }));
      }
      setBusy(false);
      if (unitError) {
        setError(`Customer created, but the unit could not be saved: ${unitError.message}`);
        return;
      }

      const picked: SelectedCustomer = {
        id: data.id,
        name: data.name,
        customerId: data.client_id,
        customerCode: data.client_id,
        phone: data.phone,
        email: null,
      };
      setCustomers((prev) => [...prev, picked].sort((a, b) => a.name.localeCompare(b.name)));
      onSelect(picked);
      setCreating(false);
      setNewName("");
      setNewClientId("");
      setNewProjectCode("");
      setSelectedProjectId("");
      setNewProjectName("");
      setNewProjectPrefix("");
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

    let devProjectId = selectedProjectId;
    if (devProjectId === NEW_PROJECT_OPTION) {
      const { data: newProject, error: projectError } = await supabase
        .from("projects")
        .insert({ company, name: newProjectName.trim(), prefix: newProjectPrefix.trim() })
        .select("id, name, prefix")
        .single();
      if (projectError || !newProject) {
        setBusy(false);
        setError(projectError?.message || "Could not save the new project.");
        return;
      }
      devProjectId = newProject.id;
      setProjects((prev) => [...prev, newProject].sort((a, b) => a.name.localeCompare(b.name)));
    }

    const { error: unitError } = await supabase.from("units").insert({
      company,
      customer_id: data.id,
      unit_code: unitCode,
      project_id: devProjectId,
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
      email: null,
    };
    setCustomers((prev) => [...prev, picked].sort((a, b) => a.name.localeCompare(b.name)));
    onSelect(picked);
    setCreating(false);
    setNewName("");
    setNewProjectCode("");
    setSelectedProjectId("");
    setNewProjectName("");
    setNewProjectPrefix("");
    setQuery("");
    setOpen(false);
  }

  // Picking the wrong project from the dropdown isn't something the app can
  // block -- the unit number and the project are two separate inputs -- but
  // it can flag the mismatch so it doesn't go unnoticed.
  const selectedProjectPrefix =
    selectedProjectId === NEW_PROJECT_OPTION ? newProjectPrefix : projects.find((p) => p.id === selectedProjectId)?.prefix || "";
  const unitProjectMismatchWarning =
    selectedProjectPrefix && unitProjectPrefixMismatch(newProjectCode, selectedProjectPrefix) ? (
      <p className="warn">
        &quot;{newProjectCode}&quot; doesn&apos;t start with &quot;{selectedProjectPrefix}&quot; -- double check this unit really belongs
        to the selected project.
      </p>
    ) : null;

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
          {/* Once creating a new customer, the match list above would push
              the form (and its Add button) past the panel's capped height,
              off the visible/scrollable area -- Mayvees' version has an
              extra field (Client ID) on top of the other two companies',
              making this especially likely to happen there. Nothing to
              search for anymore at that point anyway. */}
          {!creating &&
            filtered.map((c) => (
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
              <select value={selectedProjectId} onChange={(e) => setSelectedProjectId(e.target.value)}>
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
              {selectedProjectId === NEW_PROJECT_OPTION && (
                <>
                  <input
                    type="text"
                    placeholder="Project name, e.g. Mitchel Villa"
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                  />
                  <input
                    type="text"
                    placeholder="Project code, e.g. MTV"
                    value={newProjectPrefix}
                    onChange={(e) => setNewProjectPrefix(e.target.value)}
                  />
                </>
              )}
              <input
                type="text"
                placeholder={isMayvees ? "Unit number (required)" : "Project code (required)"}
                value={newProjectCode}
                onChange={(e) => setNewProjectCode(e.target.value)}
              />
              {unitProjectMismatchWarning}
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

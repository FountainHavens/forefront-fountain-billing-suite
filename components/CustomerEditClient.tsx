"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

interface Customer {
  id: string;
  name: string;
  also_known_as: string | null;
  phone: string | null;
  email: string | null;
}

export default function CustomerEditClient({ customer, isAdmin }: { customer: Customer; isAdmin: boolean }) {
  const router = useRouter();
  const [name, setName] = useState(customer.name);
  const [alsoKnownAs, setAlsoKnownAs] = useState(customer.also_known_as || "");
  const [phone, setPhone] = useState(customer.phone || "");
  const [email, setEmail] = useState(customer.email || "");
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

    const supabase = createClient();
    const { data, error: updateError } = await supabase
      .from("customers")
      .update({
        name: name.trim(),
        also_known_as: alsoKnownAs.trim() || null,
        phone: phone.trim() || null,
        email: email.trim() || null,
      })
      .eq("id", customer.id)
      .select("id")
      .maybeSingle();

    setBusy(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    if (!data) {
      setError("Could not save -- you may not have permission to edit this customer (only its creator or an admin can).");
      return;
    }
    setOk(true);
    router.refresh();
  }

  async function handleDelete() {
    if (!confirm(`Delete ${customer.name}? This can't be undone.`)) return;
    setDeleting(true);
    setDeleteError(null);
    const supabase = createClient();
    const { error: deleteErr } = await supabase.from("customers").delete().eq("id", customer.id);
    setDeleting(false);
    if (deleteErr) {
      if (deleteErr.code === "23503") {
        setDeleteError("Can't delete -- this customer still has units on file. Remove those first.");
      } else {
        setDeleteError(deleteErr.message);
      }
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
          <label htmlFor="custAka">Also known as</label>
          <input
            id="custAka"
            placeholder="Alternate spelling, if any"
            value={alsoKnownAs}
            onChange={(e) => setAlsoKnownAs(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="custPhone">Phone</label>
          <input id="custPhone" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="custEmail">Email</label>
          <input id="custEmail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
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

      {isAdmin && (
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
      )}
    </div>
  );
}

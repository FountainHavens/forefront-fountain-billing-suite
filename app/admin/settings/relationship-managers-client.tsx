"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

interface RelationshipManager {
  id: string;
  name: string;
}

export default function RelationshipManagersClient({ managers }: { managers: RelationshipManager[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);

    const supabase = createClient();
    const { error: insertError } = await supabase.from("relationship_managers").insert({ name: name.trim() });

    setBusy(false);
    if (insertError) {
      setError(insertError.message);
      return;
    }
    setName("");
    router.refresh();
  }

  async function handleDelete(id: string) {
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const { error: deleteError } = await supabase.from("relationship_managers").delete().eq("id", id);
    setBusy(false);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    router.refresh();
  }

  return (
    <div className="panel">
      <div className="panel-h">
        <span className="n">—</span>
        <h2>Relationship managers</h2>
      </div>
      <form onSubmit={handleAdd} style={{ display: "flex", gap: 10, alignItems: "end", marginBottom: 17 }}>
        <div className="field" style={{ flex: 1 }}>
          <label htmlFor="rmName">Name</label>
          <input id="rmName" required value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <button type="submit" className="btn-primary" disabled={busy} style={{ width: "auto", padding: "11px 20px" }}>
          Add
        </button>
      </form>
      {error && (
        <p className="err" style={{ display: "block" }}>
          {error}
        </p>
      )}
      {managers.length === 0 ? (
        <p className="empty-note">No relationship managers added yet.</p>
      ) : (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Name</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {managers.map((m) => (
                <tr key={m.id}>
                  <td>{m.name}</td>
                  <td>
                    <button type="button" className="btn-secondary" disabled={busy} onClick={() => handleDelete(m.id)}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

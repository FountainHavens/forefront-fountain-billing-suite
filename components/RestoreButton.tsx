"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function RestoreButton({
  id,
  table,
  label,
}: {
  id: string;
  table: "documents" | "mayvees_documents" | "customers" | "mayvees_customers";
  label: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleRestore() {
    if (!confirm(`Restore ${label}?`)) return;
    setBusy(true);
    setError(null);
    const supabase = createClient();
    // Writes go through the _all table -- the filtered view (same name,
    // no suffix) hides deleted_at is not null rows, so it can't see this
    // row to update it.
    const { error: restoreError } = await supabase
      .from(`${table}_all`)
      .update({ deleted_at: null, deleted_by: null })
      .eq("id", id);
    setBusy(false);
    if (restoreError) {
      setError(restoreError.message);
      return;
    }
    router.refresh();
  }

  return (
    <span style={{ display: "inline-flex", flexDirection: "column", gap: 6 }}>
      <button type="button" className="btn-secondary" disabled={busy} onClick={handleRestore}>
        {busy ? "Restoring…" : "Restore"}
      </button>
      {error && (
        <span className="err" style={{ display: "block" }}>
          {error}
        </span>
      )}
    </span>
  );
}

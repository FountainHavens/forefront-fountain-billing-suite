"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function DeleteDocumentButton({
  documentId,
  number,
  redirectTo,
  table = "documents",
}: {
  documentId: string;
  number: string;
  redirectTo?: string;
  /** Mayvees lives in its own table. */
  table?: "documents" | "mayvees_documents";
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    if (!confirm(`Move ${number} to Trash? An admin can restore it from Admin → Trash.`)) return;
    setBusy(true);
    setError(null);

    // Soft delete -- the row (and its stored PDF, untouched here) moves to
    // Trash instead of being destroyed, so a mistaken click is recoverable.
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const { error: deleteError } = await supabase
      .from(table)
      .update({ deleted_at: new Date().toISOString(), deleted_by: user?.id ?? null })
      .eq("id", documentId);

    setBusy(false);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    if (redirectTo) router.push(redirectTo);
    router.refresh();
  }

  return (
    <span style={{ display: "inline-flex", flexDirection: "column", gap: 6 }}>
      <button type="button" className="btn-secondary" disabled={busy} onClick={handleDelete}>
        {busy ? "Deleting…" : "Delete"}
      </button>
      {error && (
        <span className="err" style={{ display: "block" }}>
          {error}
        </span>
      )}
    </span>
  );
}

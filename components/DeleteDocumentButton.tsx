"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function DeleteDocumentButton({
  documentId,
  pdfPath,
  number,
  redirectTo,
  table = "documents",
}: {
  documentId: string;
  pdfPath: string | null;
  number: string;
  redirectTo?: string;
  /** Mayvees lives in its own table. */
  table?: "documents" | "mayvees_documents";
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    if (!confirm(`Delete ${number}? This can't be undone.`)) return;
    setBusy(true);
    setError(null);

    const supabase = createClient();
    if (pdfPath) {
      await supabase.storage.from("documents").remove([pdfPath]);
    }
    const { error: deleteError } = await supabase.from(table).delete().eq("id", documentId);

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

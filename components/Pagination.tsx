import Link from "next/link";

export default function Pagination({
  page,
  totalPages,
  buildHref,
}: {
  page: number;
  totalPages: number;
  buildHref: (page: number) => string;
}) {
  if (totalPages <= 1) return null;

  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 14, marginTop: 4, marginBottom: 16 }}>
      {page > 1 ? (
        <Link href={buildHref(page - 1)} className="btn-secondary" style={{ width: "auto" }}>
          ← Previous
        </Link>
      ) : (
        <span className="btn-secondary" style={{ width: "auto", opacity: 0.4, pointerEvents: "none" }}>
          ← Previous
        </span>
      )}
      <span className="hint" style={{ marginTop: 0 }}>
        Page {page} of {totalPages}
      </span>
      {page < totalPages ? (
        <Link href={buildHref(page + 1)} className="btn-secondary" style={{ width: "auto" }}>
          Next →
        </Link>
      ) : (
        <span className="btn-secondary" style={{ width: "auto", opacity: 0.4, pointerEvents: "none" }}>
          Next →
        </span>
      )}
    </div>
  );
}

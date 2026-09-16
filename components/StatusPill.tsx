export type DocumentStatus = "unpaid" | "partly_paid" | "paid" | "overdue";

const LABELS: Record<DocumentStatus, string> = {
  unpaid: "Unpaid",
  partly_paid: "Partly paid",
  paid: "Paid",
  overdue: "Overdue",
};

const CLASS: Record<DocumentStatus, string> = {
  unpaid: "pill pill-unpaid",
  partly_paid: "pill pill-partly",
  paid: "pill pill-paid",
  overdue: "pill pill-overdue",
};

export default function StatusPill({
  status,
  paid,
  total,
}: {
  status: DocumentStatus;
  /** Optional -- when both are given for a partly-paid row, renders a micro progress bar under the pill. */
  paid?: number;
  total?: number;
}) {
  const showBar = status === "partly_paid" && typeof paid === "number" && typeof total === "number" && total > 0;
  const ratio = showBar ? Math.min(1, Math.max(0, paid! / total!)) : 0;

  return (
    <span className="pill-stack">
      <span className={CLASS[status]}>{LABELS[status]}</span>
      {showBar && (
        <span className="pill-progress" role="img" aria-label={`${Math.round(ratio * 100)}% paid`}>
          <span className="pill-progress-fill" style={{ width: `${ratio * 100}%` }} />
        </span>
      )}
    </span>
  );
}

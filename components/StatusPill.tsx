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

export default function StatusPill({ status }: { status: DocumentStatus }) {
  return <span className={CLASS[status]}>{LABELS[status]}</span>;
}

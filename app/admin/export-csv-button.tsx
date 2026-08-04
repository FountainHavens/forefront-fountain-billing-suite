"use client";

interface Row {
  created_at: string;
  companyLabel: string;
  doc_type: string;
  number: string;
  customer: string;
  amount: number;
  currency: string;
  staffName: string;
}

function toCsv(rows: Row[]): string {
  const headers = ["Time", "Company", "Type", "Number", "Customer", "Amount", "Currency", "Staff"];
  const escape = (value: string) => `"${value.replace(/"/g, '""')}"`;

  const lines = rows.map((r) =>
    [
      new Date(r.created_at).toISOString(),
      r.companyLabel,
      r.doc_type,
      r.number,
      r.customer,
      String(r.amount),
      r.currency,
      r.staffName,
    ]
      .map(escape)
      .join(",")
  );

  return [headers.map(escape).join(","), ...lines].join("\n");
}

export default function ExportCsvButton({ rows }: { rows: Row[] }) {
  function handleExport() {
    const csv = toCsv(rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `documents-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <button
      type="button"
      onClick={handleExport}
      disabled={rows.length === 0}
      className="rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium text-zinc-700 disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-300"
    >
      Export CSV
    </button>
  );
}

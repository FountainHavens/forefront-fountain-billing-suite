"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function StatementToolbar({
  from,
  to,
  units,
  unit,
}: {
  from: string;
  to: string;
  units: string[];
  unit: string;
}) {
  const router = useRouter();
  const [fromVal, setFromVal] = useState(from);
  const [toVal, setToVal] = useState(to);
  const [unitVal, setUnitVal] = useState(unit);

  function apply() {
    const params = new URLSearchParams();
    if (fromVal) params.set("from", fromVal);
    if (toVal) params.set("to", toVal);
    if (unitVal) params.set("unit", unitVal);
    router.push(`?${params.toString()}`);
  }

  return (
    <div className="statement-toolbar no-print">
      {units.length > 1 && (
        <div className="field">
          <label htmlFor="stmtUnit">Property</label>
          <select id="stmtUnit" value={unitVal} onChange={(e) => setUnitVal(e.target.value)}>
            <option value="">All properties (combined)</option>
            {units.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="field">
        <label htmlFor="stmtFrom">From</label>
        <input id="stmtFrom" type="date" value={fromVal} onChange={(e) => setFromVal(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="stmtTo">To</label>
        <input id="stmtTo" type="date" value={toVal} onChange={(e) => setToVal(e.target.value)} />
      </div>
      <button type="button" className="btn-secondary" onClick={apply}>
        Update
      </button>
      <button type="button" className="btn-primary" onClick={() => window.print()}>
        Print / Save as PDF
      </button>
    </div>
  );
}

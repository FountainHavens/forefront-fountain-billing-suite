"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import EmailDocumentButton from "@/components/EmailDocumentButton";

export default function StatementToolbar({
  from,
  to,
  projects,
  project,
  customerEmail,
  customerName,
  emailSubject,
  emailFilename,
}: {
  from: string;
  to: string;
  projects: string[];
  project: string;
  customerEmail: string;
  customerName: string;
  emailSubject: string;
  emailFilename: string;
}) {
  const router = useRouter();
  const [fromVal, setFromVal] = useState(from);
  const [toVal, setToVal] = useState(to);
  const [projectVal, setProjectVal] = useState(project);

  function apply() {
    const params = new URLSearchParams();
    if (fromVal) params.set("from", fromVal);
    if (toVal) params.set("to", toVal);
    if (projectVal) params.set("project", projectVal);
    router.push(`?${params.toString()}`);
  }

  return (
    <div className="statement-toolbar no-print">
      {projects.length > 1 && (
        <div className="field">
          <label htmlFor="stmtProject">Project</label>
          <select id="stmtProject" value={projectVal} onChange={(e) => setProjectVal(e.target.value)}>
            <option value="">All projects (combined)</option>
            {projects.map((code) => (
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
      <EmailDocumentButton
        source={{ kind: "element", selector: ".statement-sheet", filename: emailFilename }}
        defaultTo={customerEmail}
        defaultSubject={emailSubject}
        customerName={customerName}
      />
    </div>
  );
}

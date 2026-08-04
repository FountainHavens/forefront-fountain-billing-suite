import "server-only";
import { Resend } from "resend";

function getResend() {
  return new Resend(process.env.RESEND_API_KEY);
}

function recipients(envVar: string): string[] {
  return (process.env[envVar] || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Email isn't set up yet on every deployment (e.g. Resend domain still
 * pending verification). Rather than let a missing key throw mid-request,
 * skip sending and log once so it's obvious in server logs why no mail went
 * out -- the rest of the app (auth, logging, admin dashboard) works fine
 * without it.
 */
function canSend(): boolean {
  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) {
    console.warn("Resend is not configured (RESEND_API_KEY/RESEND_FROM_EMAIL missing) -- skipping email send.");
    return false;
  }
  return true;
}

interface AlertDocument {
  company: string;
  docType: string;
  number: string;
  customer: string;
  amount: number;
  currency: string;
  staffName: string;
}

export async function sendInstantAlert(doc: AlertDocument) {
  if (!canSend()) return;
  const to = recipients("ALERT_RECIPIENTS");
  if (to.length === 0) return;

  await getResend().emails.send({
    from: process.env.RESEND_FROM_EMAIL!,
    to,
    subject: `High-value ${doc.docType} — ${doc.currency} ${doc.amount.toLocaleString()} (${doc.company})`,
    html: `
      <p>A ${doc.docType} above the configured threshold was just generated.</p>
      <ul>
        <li><strong>Company:</strong> ${doc.company}</li>
        <li><strong>Number:</strong> ${doc.number}</li>
        <li><strong>Customer:</strong> ${doc.customer}</li>
        <li><strong>Amount:</strong> ${doc.currency} ${doc.amount.toLocaleString()}</li>
        <li><strong>Staff:</strong> ${doc.staffName}</li>
      </ul>
    `,
  });
}

interface DigestDocument {
  company: string;
  docType: string;
  number: string;
  customer: string;
  amount: number;
  currency: string;
  staffName: string;
  createdAt: string;
}

export async function sendDailyDigest(documents: DigestDocument[], dateLabel: string) {
  if (!canSend()) return;
  const to = recipients("DIGEST_RECIPIENTS");
  if (to.length === 0) return;

  if (documents.length === 0) {
    await getResend().emails.send({
      from: process.env.RESEND_FROM_EMAIL!,
      to,
      subject: `Daily digest — ${dateLabel} — no documents generated`,
      html: `<p>No invoices or receipts were generated on ${dateLabel}.</p>`,
    });
    return;
  }

  const totals = new Map<string, number>();
  for (const doc of documents) {
    const key = `${doc.company} / ${doc.currency}`;
    totals.set(key, (totals.get(key) || 0) + doc.amount);
  }

  const totalsHtml = Array.from(totals.entries())
    .map(([key, total]) => `<li><strong>${key}:</strong> ${total.toLocaleString()}</li>`)
    .join("");

  const rowsHtml = documents
    .map(
      (d) => `
      <tr>
        <td>${d.createdAt}</td>
        <td>${d.company}</td>
        <td>${d.docType}</td>
        <td>${d.number}</td>
        <td>${d.customer}</td>
        <td>${d.currency} ${d.amount.toLocaleString()}</td>
        <td>${d.staffName}</td>
      </tr>`
    )
    .join("");

  await getResend().emails.send({
    from: process.env.RESEND_FROM_EMAIL!,
    to,
    subject: `Daily digest — ${dateLabel} — ${documents.length} document${documents.length === 1 ? "" : "s"}`,
    html: `
      <h2>Totals</h2>
      <ul>${totalsHtml}</ul>
      <h2>Documents</h2>
      <table border="1" cellpadding="6" cellspacing="0">
        <thead>
          <tr>
            <th>Time</th><th>Company</th><th>Type</th><th>Number</th>
            <th>Customer</th><th>Amount</th><th>Staff</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    `,
  });
}

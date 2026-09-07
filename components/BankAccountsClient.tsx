"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { BRANDS } from "@/lib/billing-format";
import { NIGERIAN_BANKS } from "@/lib/nigerian-banks";

interface BankAccount {
  id: string;
  company: "forefront" | "fountain";
  bank_name: string;
  account_name: string;
  account_number: string;
  is_default: boolean;
}

export default function BankAccountsClient({
  accounts,
  isAdmin = true,
}: {
  accounts: BankAccount[];
  isAdmin?: boolean;
}) {
  const router = useRouter();
  const [company, setCompany] = useState<"forefront" | "fountain">("forefront");
  const [bankName, setBankName] = useState("");
  const [otherBankName, setOtherBankName] = useState("");
  const [accountName, setAccountName] = useState(BRANDS.forefront.account);
  const [accountNumber, setAccountNumber] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);

    const resolvedBankName = bankName === "Other" ? otherBankName.trim() : bankName;
    if (!resolvedBankName) {
      setBusy(false);
      setError("Select a bank, or enter its name if using \"Other\".");
      return;
    }

    const supabase = createClient();
    const { error: insertError } = await supabase.from("bank_accounts").insert({
      company,
      bank_name: resolvedBankName,
      account_name: accountName.trim(),
      account_number: accountNumber.trim(),
      is_default: !accounts.some((a) => a.company === company),
    });

    setBusy(false);
    if (insertError) {
      setError(insertError.message);
      return;
    }
    setBankName("");
    setOtherBankName("");
    setAccountNumber("");
    router.refresh();
  }

  async function handleMakeDefault(account: BankAccount) {
    setBusy(true);
    setError(null);
    const supabase = createClient();

    await supabase
      .from("bank_accounts")
      .update({ is_default: false })
      .eq("company", account.company)
      .neq("id", account.id);
    const { error: updateError } = await supabase
      .from("bank_accounts")
      .update({ is_default: true })
      .eq("id", account.id);

    setBusy(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    router.refresh();
  }

  async function handleDelete(id: string) {
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const { error: deleteError } = await supabase.from("bank_accounts").delete().eq("id", id);
    setBusy(false);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    router.refresh();
  }

  return (
    <>
      {isAdmin && (
      <div className="panel">
        <div className="panel-h">
          <span className="n">—</span>
          <h2>Add bank account</h2>
        </div>
        <form onSubmit={handleAdd} className="grid2">
          <div className="field">
            <label htmlFor="baCompany">Company</label>
            <select
              id="baCompany"
              value={company}
              onChange={(e) => {
                const c = e.target.value as "forefront" | "fountain";
                setCompany(c);
                if (accountName === BRANDS.forefront.account || accountName === BRANDS.fountain.account) {
                  setAccountName(BRANDS[c].account);
                }
              }}
            >
              <option value="forefront">{BRANDS.forefront.account}</option>
              <option value="fountain">{BRANDS.fountain.account}</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="baBankName">Bank name</label>
            <select id="baBankName" required value={bankName} onChange={(e) => setBankName(e.target.value)}>
              <option value="">— Select a bank —</option>
              {NIGERIAN_BANKS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
            {bankName === "Other" && (
              <input
                style={{ marginTop: 8 }}
                placeholder="Enter bank name"
                required
                value={otherBankName}
                onChange={(e) => setOtherBankName(e.target.value)}
              />
            )}
          </div>
          <div className="field">
            <label htmlFor="baAccountName">Account name</label>
            <input
              id="baAccountName"
              required
              value={accountName}
              onChange={(e) => setAccountName(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="baAccountNumber">Account number</label>
            <input
              id="baAccountNumber"
              required
              inputMode="numeric"
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
            />
          </div>
          <div style={{ gridColumn: "1 / -1" }}>
            {error && (
              <p className="err" style={{ display: "block" }}>
                {error}
              </p>
            )}
            <button type="submit" className="btn-primary" disabled={busy} style={{ marginTop: 10 }}>
              {busy ? "Adding…" : "Add account"}
            </button>
          </div>
        </form>
      </div>
      )}

      <div className="panel">
        <div className="panel-h">
          <span className="n">—</span>
          <h2>Bank accounts</h2>
        </div>
        {accounts.length === 0 ? (
          <p className="empty-note">No bank accounts saved yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Bank</th>
                  <th>Account name</th>
                  <th>Account number</th>
                  <th>Default</th>
                  {isAdmin && <th></th>}
                </tr>
              </thead>
              <tbody>
                {accounts.map((a) => (
                  <tr key={a.id}>
                    <td>{BRANDS[a.company].account}</td>
                    <td>{a.bank_name}</td>
                    <td>{a.account_name}</td>
                    <td>{a.account_number}</td>
                    <td>
                      {a.is_default ? (
                        <span className="pill" style={{ background: "var(--soft)", color: "var(--accent-2)" }}>
                          Default
                        </span>
                      ) : isAdmin ? (
                        <button type="button" className="btn-secondary" disabled={busy} onClick={() => handleMakeDefault(a)}>
                          Make default
                        </button>
                      ) : (
                        "—"
                      )}
                    </td>
                    {isAdmin && (
                      <td>
                        <button type="button" className="btn-secondary" disabled={busy} onClick={() => handleDelete(a.id)}>
                          Delete
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

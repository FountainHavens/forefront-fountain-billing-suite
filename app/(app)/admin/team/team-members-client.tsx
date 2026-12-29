"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

interface StaffRow {
  id: string;
  fullName: string;
  role: "staff" | "admin";
  email: string;
  banned: boolean;
}

export default function TeamMembersClient({ staff }: { staff: StaffRow[] }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<"staff" | "admin">("staff");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resetId, setResetId] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");

  async function call(action: string, extra: Record<string, unknown>): Promise<boolean> {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/admin/staff", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...extra }),
    });
    setBusy(false);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body.error || "Something went wrong.");
      return false;
    }
    return true;
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    const ok = await call("create", { email, password, fullName, role });
    if (ok) {
      setEmail("");
      setPassword("");
      setFullName("");
      setRole("staff");
      router.refresh();
    }
  }

  async function handleSetRole(id: string, newRole: "staff" | "admin") {
    if (await call("setRole", { userId: id, role: newRole })) router.refresh();
  }

  async function handleSetBanned(id: string, banned: boolean) {
    if (await call("setBanned", { userId: id, banned })) router.refresh();
  }

  async function handleSetPassword(id: string) {
    if (await call("setPassword", { userId: id, password: newPassword })) {
      setResetId(null);
      setNewPassword("");
      router.refresh();
    }
  }

  return (
    <>
      <div className="panel">
        <div className="panel-h">
          <span className="n">—</span>
          <h2>Add staff member</h2>
        </div>
        <form onSubmit={handleCreate} className="grid2">
          <div className="field">
            <label htmlFor="fullName">Full name</label>
            <input id="fullName" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="staffEmail">Email</label>
            <input
              id="staffEmail"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="staffPassword">Temporary password</label>
            <input
              id="staffPassword"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="staffRole">Role</label>
            <select id="staffRole" value={role} onChange={(e) => setRole(e.target.value as "staff" | "admin")}>
              <option value="staff">Staff</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <div style={{ gridColumn: "1 / -1" }}>
            {error && (
              <p className="err" style={{ display: "block" }}>
                {error}
              </p>
            )}
            <button type="submit" className="btn-primary" disabled={busy} style={{ marginTop: 10 }}>
              {busy ? "Creating…" : "Create account"}
            </button>
          </div>
        </form>
      </div>

      <div className="panel">
        <div className="panel-h">
          <span className="n">—</span>
          <h2>Team ({staff.length})</h2>
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {staff.map((s) => (
                <tr key={s.id}>
                  <td>{s.fullName}</td>
                  <td>{s.email}</td>
                  <td>
                    <select
                      value={s.role}
                      disabled={busy}
                      onChange={(e) => handleSetRole(s.id, e.target.value as "staff" | "admin")}
                    >
                      <option value="staff">Staff</option>
                      <option value="admin">Admin</option>
                    </select>
                  </td>
                  <td>
                    <span
                      className="pill"
                      style={
                        s.banned
                          ? { background: "#fbebeb", color: "#b4232a" }
                          : { background: "var(--soft)", color: "var(--accent-2)" }
                      }
                    >
                      {s.banned ? "Deactivated" : "Active"}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={busy}
                        onClick={() => handleSetBanned(s.id, !s.banned)}
                      >
                        {s.banned ? "Reactivate" : "Deactivate"}
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={busy}
                        onClick={() => {
                          setResetId(resetId === s.id ? null : s.id);
                          setNewPassword("");
                          setError(null);
                        }}
                      >
                        Reset Password
                      </button>
                    </div>
                    {resetId === s.id && (
                      <div style={{ display: "flex", gap: 8, marginTop: 8, alignItems: "center" }}>
                        <input
                          type="password"
                          placeholder="New password (min 8 chars)"
                          minLength={8}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          style={{ flex: 1, minWidth: 160 }}
                        />
                        <button
                          type="button"
                          className="btn-primary"
                          disabled={busy || newPassword.length < 8}
                          onClick={() => handleSetPassword(s.id)}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          disabled={busy}
                          onClick={() => {
                            setResetId(null);
                            setNewPassword("");
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import CompanySwitcher, { type CompanyOption } from "./CompanySwitcher";
import { MenuIcon, CloseIcon, HelpIcon } from "./icons";

const NAV = [
  { href: "/", label: "Overview" },
  { href: "/invoices", label: "Invoices" },
  { href: "/receipts", label: "Receipts" },
  { href: "/customers", label: "Customers" },
  { href: "/statements", label: "Statements" },
  { href: "/bank-accounts", label: "Bank Accounts" },
];

const ADMIN_NAV = [
  { href: "/admin/team", label: "Team" },
  { href: "/admin", label: "Audit Log" },
  { href: "/admin/rm-account", label: "RM Account" },
  { href: "/admin/trash", label: "Trash" },
  { href: "/admin/settings", label: "Settings" },
];

export default function Sidebar({
  role,
  fullName,
  companies,
  currentCompany,
  onSelectCompany,
}: {
  role: "staff" | "admin";
  fullName: string;
  companies: CompanyOption[];
  currentCompany: string;
  onSelectCompany: (company: string) => Promise<void>;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  function isActive(href: string) {
    if (href === "/") return pathname === "/";
    if (href === "/admin") return pathname === "/admin";
    return pathname.startsWith(href);
  }

  const navContent = (
    <>
      <div className="sidebar-brand">
        <span>Billing Suite</span>
      </div>

      <CompanySwitcher current={currentCompany} companies={companies} onSelect={onSelectCompany} />

      <nav className="sidebar-nav">
        {NAV.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={isActive(item.href) ? "sidebar-link active" : "sidebar-link"}
            onClick={() => setMobileOpen(false)}
          >
            {item.label}
          </Link>
        ))}

        {role === "admin" && (
          <>
            <div className="sidebar-section-label">Admin</div>
            {ADMIN_NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={isActive(item.href) ? "sidebar-link active" : "sidebar-link"}
                onClick={() => setMobileOpen(false)}
              >
                {item.label}
              </Link>
            ))}
          </>
        )}
      </nav>

      <div className="sidebar-bottom">
        <div className="sidebar-user">
          <span className="sidebar-user-name">{fullName || "Signed in"}</span>
          <span className="pill" style={{ background: "var(--field)", color: "var(--muted)" }}>
            {role === "admin" ? "Admin" : "Staff"}
          </span>
        </div>
        <div className="sidebar-help">
          <button type="button" className="sidebar-link sidebar-help-btn" onClick={() => setHelpOpen((v) => !v)}>
            <HelpIcon />
            Help
          </button>
          {helpOpen && (
            <div className="sidebar-help-panel">
              <p>
                Generate documents from Overview or Invoices. Every download is logged automatically for the
                admin audit log — nothing needs to be reported manually.
              </p>
              <p>Questions about a specific document? Ask your admin — they can see the full history.</p>
            </div>
          )}
        </div>
        <button type="button" onClick={handleSignOut} className="sidebar-signout">
          Sign out
        </button>
      </div>
    </>
  );

  return (
    <>
      <header className="mobile-topbar">
        <button type="button" onClick={() => setMobileOpen(true)} aria-label="Open menu">
          <MenuIcon />
        </button>
        <span>Billing Suite</span>
      </header>

      <aside className="sidebar" data-open={mobileOpen}>
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="sidebar-backdrop" onClick={() => setMobileOpen(false)}>
          <button type="button" className="sidebar-close" aria-label="Close menu">
            <CloseIcon />
          </button>
        </div>
      )}
    </>
  );
}

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function NavBar({ role }: { role: "staff" | "admin" }) {
  const router = useRouter();

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <nav className="nav">
      <Link href="/">Dashboard</Link>
      <Link href="/generate">Generate</Link>
      {role === "admin" && (
        <>
          <Link href="/admin">Documents</Link>
          <Link href="/admin/team">Team</Link>
          <Link href="/admin/settings">Settings</Link>
        </>
      )}
      <button type="button" onClick={handleSignOut} className="nav-signout">
        Sign out
      </button>
    </nav>
  );
}

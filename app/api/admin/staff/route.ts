import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

async function requireAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: NextResponse.json({ error: "Not authenticated" }, { status: 401 }) };
  }

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }

  return { user };
}

export async function POST(request: Request) {
  const check = await requireAdmin();
  if (check.error) return check.error;

  const body = await request.json().catch(() => null);
  if (!body || typeof body.action !== "string") {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  const admin = createAdminClient();

  if (body.action === "create") {
    const { email, password, fullName, role } = body;
    if (
      typeof email !== "string" ||
      !email.trim() ||
      typeof password !== "string" ||
      password.length < 8 ||
      typeof fullName !== "string" ||
      !fullName.trim() ||
      (role !== "staff" && role !== "admin")
    ) {
      return NextResponse.json({ error: "Invalid staff fields" }, { status: 400 });
    }

    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: email.trim(),
      password,
      email_confirm: true,
    });
    if (createErr || !created.user) {
      return NextResponse.json({ error: createErr?.message || "Failed to create user" }, { status: 500 });
    }

    const { error: profileErr } = await admin.from("profiles").insert({
      id: created.user.id,
      role,
      full_name: fullName.trim(),
    });
    if (profileErr) {
      // Don't leave an orphaned auth user if the profile row fails.
      await admin.auth.admin.deleteUser(created.user.id);
      return NextResponse.json({ error: profileErr.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, id: created.user.id });
  }

  if (body.action === "setRole") {
    const { userId, role } = body;
    if (typeof userId !== "string" || (role !== "staff" && role !== "admin")) {
      return NextResponse.json({ error: "Invalid fields" }, { status: 400 });
    }
    const { error } = await admin.from("profiles").update({ role }).eq("id", userId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "setPassword") {
    const { userId, password } = body;
    if (typeof userId !== "string" || typeof password !== "string" || password.length < 8) {
      return NextResponse.json({ error: "Invalid fields" }, { status: 400 });
    }
    const { error } = await admin.auth.admin.updateUserById(userId, { password });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "setBanned") {
    const { userId, banned } = body;
    if (typeof userId !== "string" || typeof banned !== "boolean") {
      return NextResponse.json({ error: "Invalid fields" }, { status: 400 });
    }
    if (banned && userId === check.user!.id) {
      return NextResponse.json({ error: "You can't deactivate your own account" }, { status: 400 });
    }
    const { error } = await admin.auth.admin.updateUserById(userId, {
      ban_duration: banned ? "876000h" : "none",
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}

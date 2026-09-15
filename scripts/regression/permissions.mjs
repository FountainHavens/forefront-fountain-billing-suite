import { loginClient, sessionCookieHeader, assert, requireEnv } from "./support.mjs";

/**
 * Exercises the real permission matrix against two real accounts -- a
 * dedicated regression staff login and the real admin login -- using
 * throwaway rows tagged REGRESSION-TEST-*, cleaned up in `finally`
 * regardless of pass/fail. Never touches a real customer/invoice row and
 * never calls next_document_number(), so it never burns a real sequential
 * slot (see run.mjs for why counter atomicity is deliberately not covered
 * here).
 *
 * Staff and admin have equal delete/update rights on documents and
 * customers (migration 0014) -- the only remaining admin-only surface is
 * the RM account export and the /admin/* pages themselves, both outside
 * this file's scope.
 */
export async function runPermissionChecks(reporter, { baseUrl }) {
  const admin = await loginClient(requireEnv("REGRESSION_ADMIN_EMAIL"), requireEnv("REGRESSION_ADMIN_PASSWORD"));
  const staff = await loginClient(requireEnv("REGRESSION_STAFF_EMAIL"), requireEnv("REGRESSION_STAFF_PASSWORD"));

  const stamp = Date.now();
  const base = { company: "forefront", doc_type: "invoice", customer: "REGRESSION_TEST_CUSTOMER", amount: 1, currency: "NGN" };

  let idA = null; // inserted by staff, under their own identity
  let idB = null; // inserted by admin, standing in for "some other staff member's document"
  let custId = null;
  let mayveesCustId = null;
  let mayveesDocId = null;

  try {
    await reporter.check("staff can insert their own document", async () => {
      const { data, error } = await staff.client
        .from("documents")
        .insert({ ...base, staff_id: staff.userId, number: `REGRESSION-TEST-A-${stamp}` })
        .select("id")
        .single();
      assert(!error, error?.message);
      idA = data.id;
    });

    await reporter.check("staff cannot insert a document under someone else's identity", async () => {
      const { error } = await staff.client
        .from("documents")
        .insert({ ...base, staff_id: admin.userId, number: `REGRESSION-TEST-SPOOF-${stamp}` })
        .select("id");
      assert(!!error, "expected an RLS with-check violation, but the insert succeeded");
    });

    await reporter.check("admin can insert their own document", async () => {
      const { data, error } = await admin.client
        .from("documents")
        .insert({ ...base, staff_id: admin.userId, number: `REGRESSION-TEST-B-${stamp}` })
        .select("id")
        .single();
      assert(!error, error?.message);
      idB = data.id;
    });

    await reporter.check("staff can read a document created by another user (cross-staff visibility)", async () => {
      const { data, error } = await staff.client.from("documents").select("id").eq("id", idB).maybeSingle();
      assert(!error, error?.message);
      assert(data?.id === idB, "row created by admin is not visible to staff");
    });

    await reporter.check("soft-deleting a document hides it from the documents view, restoring brings it back", async () => {
      const { error: softDeleteErr } = await staff.client
        .from("documents")
        .update({ deleted_at: new Date().toISOString(), deleted_by: staff.userId })
        .eq("id", idA);
      assert(!softDeleteErr, softDeleteErr?.message);

      const { data: hiddenCheck } = await staff.client.from("documents").select("id").eq("id", idA).maybeSingle();
      assert(!hiddenCheck, "soft-deleted row is still visible through the filtered documents view");

      const { data: stillThere } = await admin.client.from("documents_all").select("id, deleted_at").eq("id", idA).single();
      assert(stillThere?.deleted_at, "row should still physically exist in documents_all with deleted_at set");

      // Restore goes through documents_all, not the filtered view -- the
      // view's own where-clause can no longer see a row once it's
      // soft-deleted, so it can't be the target of the un-delete (this
      // matches RestoreButton.tsx's real write path).
      const { error: restoreErr } = await staff.client
        .from("documents_all")
        .update({ deleted_at: null, deleted_by: null })
        .eq("id", idA);
      assert(!restoreErr, restoreErr?.message);

      const { data: restoredCheck } = await staff.client.from("documents").select("id").eq("id", idA).maybeSingle();
      assert(restoredCheck?.id === idA, "restored row did not reappear in the documents view");
    });

    await reporter.check("staff can delete a document it didn't create (parity with admin)", async () => {
      const { data, error } = await staff.client.from("documents").delete().eq("id", idB).select("id");
      assert(!error, error?.message);
      assert((data ?? []).length === 1, "staff delete did not remove the row");
      idB = null;
    });

    await reporter.check("admin can delete a document it didn't create", async () => {
      const { data, error } = await admin.client.from("documents").delete().eq("id", idA).select("id");
      assert(!error, error?.message);
      assert((data ?? []).length === 1, "admin delete did not remove the row");
      idA = null;
    });

    await reporter.check("staff cannot access the RM account export (admin-only route)", async () => {
      const res = await fetch(`${baseUrl}/api/rm-account/export`, { headers: sessionCookieHeader(staff.session) });
      assert(res.status === 403, `expected 403, got ${res.status}`);
    });

    await reporter.check("admin CAN access the RM account export", async () => {
      const res = await fetch(`${baseUrl}/api/rm-account/export`, { headers: sessionCookieHeader(admin.session) });
      assert(res.status === 200, `expected 200, got ${res.status}`);
    });

    await reporter.check("staff CAN access the customers export (open to all staff)", async () => {
      const res = await fetch(`${baseUrl}/api/customers/export`, { headers: sessionCookieHeader(staff.session) });
      assert(res.status === 200, `expected 200, got ${res.status}`);
    });

    await reporter.check("everyone can read every profile (needed for the Staff column on shared dashboards)", async () => {
      const { data, error } = await staff.client.from("profiles").select("id").eq("id", admin.userId).maybeSingle();
      assert(!error, error?.message);
      assert(data?.id === admin.userId, "staff could not read admin's profile row");
    });

    await reporter.check("admin can create a customer", async () => {
      const { data, error } = await admin.client
        .from("customers")
        .insert({ company: "forefront", name: "REGRESSION_TEST_CUSTOMER_PARITY", created_by: admin.userId })
        .select("id")
        .single();
      assert(!error, error?.message);
      custId = data.id;
    });

    await reporter.check("staff can update a customer it didn't create (parity with admin)", async () => {
      const { data, error } = await staff.client
        .from("customers")
        .update({ phone: "0000000000" })
        .eq("id", custId)
        .select("id");
      assert(!error, error?.message);
      assert((data ?? []).length === 1, "staff update did not affect the row");
    });

    await reporter.check("staff can delete a customer it didn't create (parity with admin)", async () => {
      const { data, error } = await staff.client.from("customers").delete().eq("id", custId).select("id");
      assert(!error, error?.message);
      assert((data ?? []).length === 1, "staff delete did not remove the row");
      custId = null;
    });

    // Mayvees lives in its own tables entirely -- same RLS shape (staff/
    // admin parity on read/update/delete, creator-scoped insert) as the
    // developers' tables, just on mayvees_customers/mayvees_documents.
    await reporter.check("admin can create a mayvees customer", async () => {
      const { data, error } = await admin.client
        .from("mayvees_customers")
        .insert({ client_id: `REGRESSION-TEST-MV-${stamp}`, name: "REGRESSION_TEST_MAYVEES_CUSTOMER", created_by: admin.userId })
        .select("id")
        .single();
      assert(!error, error?.message);
      mayveesCustId = data.id;
    });

    await reporter.check("staff can update a mayvees customer it didn't create (parity with admin)", async () => {
      const { data, error } = await staff.client
        .from("mayvees_customers")
        .update({ phone: "0000000000" })
        .eq("id", mayveesCustId)
        .select("id");
      assert(!error, error?.message);
      assert((data ?? []).length === 1, "staff update did not affect the row");
    });

    await reporter.check("staff can insert their own mayvees document", async () => {
      const { data, error } = await staff.client
        .from("mayvees_documents")
        .insert({
          doc_type: "invoice",
          number: `REGRESSION-TEST-MV-DOC-${stamp}`,
          customer: "REGRESSION_TEST_MAYVEES_CUSTOMER",
          customer_ref_id: mayveesCustId,
          amount_minor: 100,
          currency: "NGN",
          staff_id: staff.userId,
        })
        .select("id")
        .single();
      assert(!error, error?.message);
      mayveesDocId = data.id;
    });

    await reporter.check("admin can read a mayvees document created by staff (cross-staff visibility)", async () => {
      const { data, error } = await admin.client.from("mayvees_documents").select("id").eq("id", mayveesDocId).maybeSingle();
      assert(!error, error?.message);
      assert(data?.id === mayveesDocId, "row created by staff is not visible to admin");
    });

    await reporter.check("admin can delete a mayvees document it didn't create", async () => {
      const { data, error } = await admin.client.from("mayvees_documents").delete().eq("id", mayveesDocId).select("id");
      assert(!error, error?.message);
      assert((data ?? []).length === 1, "admin delete did not remove the row");
      mayveesDocId = null;
    });

    await reporter.check("staff can delete a mayvees customer it didn't create (parity with admin)", async () => {
      const { data, error } = await staff.client.from("mayvees_customers").delete().eq("id", mayveesCustId).select("id");
      assert(!error, error?.message);
      assert((data ?? []).length === 1, "staff delete did not remove the row");
      mayveesCustId = null;
    });
  } finally {
    if (idA) await admin.client.from("documents").delete().eq("id", idA);
    if (idB) await admin.client.from("documents").delete().eq("id", idB);
    if (custId) await admin.client.from("customers").delete().eq("id", custId);
    if (mayveesDocId) await admin.client.from("mayvees_documents").delete().eq("id", mayveesDocId);
    if (mayveesCustId) await admin.client.from("mayvees_customers").delete().eq("id", mayveesCustId);
  }
}

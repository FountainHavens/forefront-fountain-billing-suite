#!/usr/bin/env node
// Run before pushing anything that touches RLS policies, API route
// permissions, or lib/generator2.js: `npm run verify`.
//
// Covers two things deliberately, and skips a third on purpose:
//   1. The real permission matrix (staff vs admin) against the real
//      production Supabase project, using a dedicated regression staff
//      login + throwaway rows that are always cleaned up.
//   2. Byte-for-byte stability of all 4 PDF templates against a committed
//      hash baseline, so an accidental generator2.js edit gets caught.
//   3. NOT covered: document_number_counters atomicity. The only way to
//      exercise the real next_document_number() RPC is to actually call it,
//      which burns a real sequential slot on forefront/fountain invoice or
//      receipt numbering every single run. That's exactly the kind of
//      self-inflicted gap that caused a real "numbers restarting" scare
//      earlier in this project. The atomic INSERT...ON CONFLICT...RETURNING
//      pattern it uses is standard and low-risk; if migration 0008 ever
//      changes, review it by hand instead of hitting production for it.
import { Reporter } from "./support.mjs";
import { runPermissionChecks } from "./permissions.mjs";
import { runPdfStabilityChecks } from "./pdf-stability.mjs";

const baseUrl = process.env.REGRESSION_BASE_URL || "http://localhost:3000";
const updateGolden = process.argv.includes("--update-golden");

async function main() {
  const reachable = await fetch(baseUrl).catch(() => null);
  if (!reachable) {
    console.error(`Can't reach ${baseUrl} -- start the app first (npm run dev), or set REGRESSION_BASE_URL.`);
    process.exit(1);
  }

  const reporter = new Reporter();

  console.log("Permission matrix (RLS + admin-gated routes)");
  await runPermissionChecks(reporter, { baseUrl });

  console.log("\nPDF byte-stability (6 templates)");
  await runPdfStabilityChecks(reporter, { baseUrl, updateGolden });

  const ok = reporter.summary();
  process.exit(ok ? 0 : 1);
}

main();

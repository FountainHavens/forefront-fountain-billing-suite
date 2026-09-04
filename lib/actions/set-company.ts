"use server";

import { cookies } from "next/headers";
import { COMPANY_LIST } from "@/lib/billing-format";

const VALID = new Set<string>(["all", ...COMPANY_LIST]);

export async function setSelectedCompany(company: string) {
  if (!VALID.has(company)) return;
  const cookieStore = await cookies();
  cookieStore.set("selected_company", company, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
}

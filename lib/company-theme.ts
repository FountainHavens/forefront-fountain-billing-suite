import type { CSSProperties } from "react";
import { BRANDS, type Company } from "./billing-format";

/**
 * Drives the `.theme` wrapper's CSS custom properties from a company's
 * BRANDS entry instead of a hardcoded `.theme.fh` class swap -- adding a
 * future company only needs a new BRANDS entry, no new CSS.
 */
export function companyThemeVars(company: Company): CSSProperties {
  const b = BRANDS[company];
  return {
    "--deep": b.deep,
    "--accent": b.accent,
    "--accent-2": b.accent2,
    "--soft": b.soft,
  } as CSSProperties;
}

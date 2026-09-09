function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function currentMonthRange(): { from: string; to: string } {
  const now = new Date();
  return { from: isoDate(new Date(now.getFullYear(), now.getMonth(), 1)), to: isoDate(now) };
}

export function currentQuarterRange(): { from: string; to: string } {
  const now = new Date();
  const quarterStartMonth = Math.floor(now.getMonth() / 3) * 3;
  return { from: isoDate(new Date(now.getFullYear(), quarterStartMonth, 1)), to: isoDate(now) };
}

/** Inclusive start-of-day / end-of-day timestamp bounds for a `created_at` range filter. */
export function dayBounds(from?: string, to?: string): { gte?: string; lte?: string } {
  return {
    gte: from ? `${from}T00:00:00.000` : undefined,
    lte: to ? `${to}T23:59:59.999` : undefined,
  };
}

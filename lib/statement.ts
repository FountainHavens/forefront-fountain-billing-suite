import "server-only";

export interface StatementEntry {
  date: string;
  description: string;
  ref: string;
  debitMinor: number;
  creditMinor: number;
  currency: string;
}

export interface StatementRow extends StatementEntry {
  balanceMinor: number;
}

export interface StatementCurrencyGroup {
  currency: string;
  /** Balance carried forward from before the statement's "from" date, if any. */
  openingBalanceMinor: number;
  /** True when there's a nonzero carried-forward balance worth showing as its own row. */
  showOpeningBalanceRow: boolean;
  rows: StatementRow[];
  totalDebitMinor: number;
  totalCreditMinor: number;
  closingBalanceMinor: number;
  periodFrom: string;
  periodTo: string;
}

/**
 * Buckets raw ledger entries (invoices as debits, receipts as credits, plus
 * an optional opening-balance entry) into one running-balance table per
 * currency. Entries dated before `from` are folded into a single carried-
 * forward opening balance rather than dropped, so a ranged statement still
 * reconciles against the account's real history.
 */
export function buildStatementGroups(
  entries: StatementEntry[],
  opts: { from?: string; to?: string } = {}
): StatementCurrencyGroup[] {
  const byCurrency = new Map<string, StatementEntry[]>();
  for (const e of entries) {
    const list = byCurrency.get(e.currency) || [];
    list.push(e);
    byCurrency.set(e.currency, list);
  }

  const fromTime = opts.from ? new Date(opts.from).getTime() : null;
  const toTime = opts.to ? new Date(opts.to + "T23:59:59.999").getTime() : null;

  const groups: StatementCurrencyGroup[] = [];
  for (const [currency, list] of byCurrency) {
    const sorted = [...list].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    let openingBalanceMinor = 0;
    const inRange: StatementEntry[] = [];
    for (const e of sorted) {
      const t = new Date(e.date).getTime();
      if (fromTime !== null && t < fromTime) {
        openingBalanceMinor += e.debitMinor - e.creditMinor;
        continue;
      }
      if (toTime !== null && t > toTime) continue;
      inRange.push(e);
    }

    let running = openingBalanceMinor;
    let totalDebitMinor = 0;
    let totalCreditMinor = 0;
    const rows: StatementRow[] = inRange.map((e) => {
      running += e.debitMinor - e.creditMinor;
      totalDebitMinor += e.debitMinor;
      totalCreditMinor += e.creditMinor;
      return { ...e, balanceMinor: running };
    });

    groups.push({
      currency,
      openingBalanceMinor,
      showOpeningBalanceRow: fromTime !== null && openingBalanceMinor !== 0,
      rows,
      totalDebitMinor,
      totalCreditMinor,
      closingBalanceMinor: running,
      periodFrom: opts.from || sorted[0]?.date || new Date().toISOString(),
      periodTo: opts.to || sorted[sorted.length - 1]?.date || new Date().toISOString(),
    });
  }

  return groups.sort((a, b) => a.currency.localeCompare(b.currency));
}

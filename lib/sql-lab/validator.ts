export type SqlValue = string | number | null | Uint8Array;

export type QueryResultSet = {
  columns: string[];
  values: SqlValue[][];
};

export type CellDiff = {
  row: number;
  col: number;
  actual: SqlValue;
  expected: SqlValue;
};

export type ValidationResult = {
  passed: boolean;
  reason: string;
  cellDiffs: CellDiff[];
  rowCountMismatch?: { actual: number; expected: number };
  columnMismatch?: { actual: string[]; expected: string[] };
};

function normVal(v: SqlValue): string {
  if (v === null || v === undefined) return "\0NULL";
  if (typeof v === "number") {
    if (Number.isNaN(v)) return "\0NaN";
    // Round floats lightly to avoid 0.1 + 0.2 drift
    return String(Math.round(v * 1e6) / 1e6);
  }
  if (v instanceof Uint8Array) return Array.from(v).join(",");
  return String(v).trim();
}

function valuesEqual(a: SqlValue, b: SqlValue): boolean {
  if (a === null || b === null) return a === b;
  if (typeof a === "number" && typeof b === "number") {
    return Math.abs(a - b) < 1e-6;
  }
  return normVal(a) === normVal(b);
}

function rowKey(row: SqlValue[]): string {
  return row.map(normVal).join("\x1f");
}

/**
 * Compares two SQL result sets with clear diagnostics for the SQL Lab diff UI.
 * When `requireOrder` is false, rows are compared as a multiset (sorted by serialized row).
 */
export function compareResultSets(
  actual: QueryResultSet,
  expected: QueryResultSet,
  options: { requireOrder?: boolean; checkColumnNames?: boolean } = {},
): ValidationResult {
  const { requireOrder = false, checkColumnNames = false } = options;

  if (actual.columns.length !== expected.columns.length) {
    return {
      passed: false,
      reason: `Expected ${expected.columns.length} column(s), but your query returned ${actual.columns.length}.`,
      cellDiffs: [],
      columnMismatch: { actual: actual.columns, expected: expected.columns },
    };
  }

  if (checkColumnNames) {
    const aCols = actual.columns.map((c) => c.toLowerCase().trim());
    const eCols = expected.columns.map((c) => c.toLowerCase().trim());
    const sameCols = aCols.every((c, i) => c === eCols[i]);
    if (!sameCols) {
      return {
        passed: false,
        reason: `Column names don't match expected (${expected.columns.join(", ")}).`,
        cellDiffs: [],
        columnMismatch: { actual: actual.columns, expected: expected.columns },
      };
    }
  }

  if (actual.values.length !== expected.values.length) {
    return {
      passed: false,
      reason: `Expected ${expected.values.length} row(s), but your query returned ${actual.values.length}.`,
      cellDiffs: [],
      rowCountMismatch: { actual: actual.values.length, expected: expected.values.length },
    };
  }

  const aRows = requireOrder
    ? actual.values
    : [...actual.values].sort((r1, r2) => rowKey(r1).localeCompare(rowKey(r2)));
  const eRows = requireOrder
    ? expected.values
    : [...expected.values].sort((r1, r2) => rowKey(r1).localeCompare(rowKey(r2)));

  const cellDiffs: CellDiff[] = [];
  for (let r = 0; r < eRows.length; r++) {
    for (let c = 0; c < eRows[r].length; c++) {
      if (!valuesEqual(aRows[r][c], eRows[r][c])) {
        cellDiffs.push({ row: r, col: c, actual: aRows[r][c], expected: eRows[r][c] });
      }
    }
  }

  if (cellDiffs.length > 0) {
    return {
      passed: false,
      reason: requireOrder
        ? `${cellDiffs.length} cell(s) differ from expected output. Check your filters, calculations, or ORDER BY clause.`
        : `${cellDiffs.length} cell(s) differ from expected output. Compare the Output and Expected tabs.`,
      cellDiffs,
    };
  }

  return {
    passed: true,
    reason: `Matched ${expected.values.length} row(s) and ${expected.columns.length} column(s).`,
    cellDiffs: [],
  };
}

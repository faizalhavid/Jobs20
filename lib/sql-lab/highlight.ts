export type SqlToken = {
  type: "comment" | "string" | "number" | "keyword" | "func" | "operator" | "plain";
  value: string;
};

const KEYWORDS = new Set([
  "SELECT", "FROM", "WHERE", "INNER", "LEFT", "RIGHT", "FULL", "OUTER", "CROSS", "JOIN", "ON",
  "GROUP", "BY", "HAVING", "ORDER", "ASC", "DESC", "LIMIT", "OFFSET", "DISTINCT", "AS",
  "AND", "OR", "NOT", "IN", "IS", "NULL", "BETWEEN", "LIKE", "GLOB", "EXISTS",
  "UNION", "ALL", "INTERSECT", "EXCEPT", "WITH", "RECURSIVE",
  "CASE", "WHEN", "THEN", "ELSE", "END", "CAST",
  "OVER", "PARTITION", "ROWS", "RANGE", "UNBOUNDED", "PRECEDING", "FOLLOWING", "CURRENT", "ROW",
  "INSERT", "INTO", "VALUES", "UPDATE", "SET", "DELETE", "CREATE", "TABLE", "INDEX", "DROP", "ALTER",
  "EXPLAIN", "QUERY", "PLAN", "PRAGMA", "TRUE", "FALSE",
]);

const FUNCTIONS = new Set([
  "COUNT", "SUM", "AVG", "MIN", "MAX", "ROUND", "ABS", "COALESCE", "NULLIF", "IFNULL",
  "ROW_NUMBER", "RANK", "DENSE_RANK", "NTILE", "LAG", "LEAD", "FIRST_VALUE", "LAST_VALUE",
  "LOWER", "UPPER", "LENGTH", "TRIM", "SUBSTR", "SUBSTRING", "REPLACE", "INSTR",
  "STRFTIME", "DATE", "DATETIME", "JULIANDAY", "GROUP_CONCAT",
]);

const TOKEN_RE =
  /(--[^\n]*|\/\*[\s\S]*?\*\/)|('(?:''|[^'])*')|(\b\d+(?:\.\d+)?\b)|(\b[A-Za-z_][A-Za-z0-9_]*\b)|(<=|>=|<>|!=|\|\||[=<>+\-*/(),.;])/g;

/** Tokenizes SQL into safe syntax segments (no raw HTML injection). */
export function tokenizeSql(sql: string): SqlToken[] {
  const tokens: SqlToken[] = [];
  let lastIndex = 0;
  TOKEN_RE.lastIndex = 0;

  let m: RegExpExecArray | null;
  while ((m = TOKEN_RE.exec(sql)) !== null) {
    if (m.index > lastIndex) {
      tokens.push({ type: "plain", value: sql.slice(lastIndex, m.index) });
    }
    const [full, comment, str, num, word, op] = m;
    if (comment) {
      tokens.push({ type: "comment", value: full });
    } else if (str) {
      tokens.push({ type: "string", value: full });
    } else if (num) {
      tokens.push({ type: "number", value: full });
    } else if (word) {
      const upper = word.toUpperCase();
      if (FUNCTIONS.has(upper)) {
        tokens.push({ type: "func", value: full });
      } else if (KEYWORDS.has(upper)) {
        tokens.push({ type: "keyword", value: full });
      } else {
        tokens.push({ type: "plain", value: full });
      }
    } else if (op) {
      tokens.push({ type: "operator", value: full });
    } else {
      tokens.push({ type: "plain", value: full });
    }
    lastIndex = m.index + full.length;
  }

  if (lastIndex < sql.length) {
    tokens.push({ type: "plain", value: sql.slice(lastIndex) });
  }
  return tokens;
}

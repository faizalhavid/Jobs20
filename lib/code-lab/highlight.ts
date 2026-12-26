import type { CodeLanguage } from "./types";

export type CodeToken = {
  type: "comment" | "string" | "number" | "keyword" | "func" | "operator" | "plain";
  value: string;
};

const JS_KEYWORDS = new Set([
  "function", "return", "const", "let", "var", "if", "else", "for", "while", "do", "switch",
  "case", "break", "continue", "default", "new", "typeof", "instanceof", "in", "of",
  "true", "false", "null", "undefined", "try", "catch", "finally", "throw", "class",
  "extends", "async", "await", "yield", "delete", "void",
]);

const JS_FUNCS = new Set([
  "Math", "Array", "Object", "Map", "Set", "String", "Number", "Boolean", "JSON", "console",
  "parseInt", "parseFloat", "isNaN", "isFinite", "push", "pop", "shift", "unshift",
  "slice", "splice", "map", "filter", "reduce", "forEach", "some", "every", "find",
  "sort", "reverse", "join", "split", "toLowerCase", "toUpperCase", "replace", "includes",
  "has", "get", "set", "keys", "values", "entries", "floor", "ceil", "max", "min", "abs", "log",
]);

const PY_KEYWORDS = new Set([
  "def", "return", "if", "elif", "else", "for", "while", "break", "continue", "pass",
  "in", "not", "and", "or", "is", "None", "True", "False", "class", "try", "except",
  "finally", "raise", "with", "as", "import", "from", "lambda", "yield", "global", "nonlocal",
]);

const PY_FUNCS = new Set([
  "len", "range", "enumerate", "zip", "list", "dict", "set", "tuple", "str", "int",
  "float", "bool", "sorted", "reversed", "min", "max", "sum", "abs", "any", "all",
  "print", "append", "pop", "get", "keys", "values", "items", "lower", "upper",
  "strip", "split", "join", "replace", "isalnum", "isdigit", "isalpha",
]);

const JS_TOKEN_RE =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(`(?:\\.|[^`])*`|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(\b\d+(?:\.\d+)?\b)|(\b[A-Za-z_$][A-Za-z0-9_$]*\b)|(===|!==|<=|>=|=>|&&|\|\||[=<>+\-*/%!&|()[\]{},.;:?])/g;

const PY_TOKEN_RE =
  /(#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(\b\d+(?:\.\d+)?\b)|(\b[A-Za-z_][A-Za-z0-9_]*\b)|(==|!=|<=|>=|\/\/|\*\*|->|[=<>+\-*/%()[\]{},.;:])/g;

/** Pure tokenizer producing safe React span segments (zero innerHTML / XSS). */
export function tokenizeCode(code: string, lang: CodeLanguage): CodeToken[] {
  const tokens: CodeToken[] = [];
  const re = lang === "python" ? PY_TOKEN_RE : JS_TOKEN_RE;
  const kw = lang === "python" ? PY_KEYWORDS : JS_KEYWORDS;
  const fn = lang === "python" ? PY_FUNCS : JS_FUNCS;

  let lastIndex = 0;
  re.lastIndex = 0;
  let m: RegExpExecArray | null;

  while ((m = re.exec(code)) !== null) {
    if (m.index > lastIndex) {
      tokens.push({ type: "plain", value: code.slice(lastIndex, m.index) });
    }
    const [full, comment, str, num, word, op] = m;
    if (comment) tokens.push({ type: "comment", value: full });
    else if (str) tokens.push({ type: "string", value: full });
    else if (num) tokens.push({ type: "number", value: full });
    else if (word) {
      if (kw.has(word)) tokens.push({ type: "keyword", value: full });
      else if (fn.has(word)) tokens.push({ type: "func", value: full });
      else tokens.push({ type: "plain", value: full });
    } else if (op) tokens.push({ type: "operator", value: full });
    else tokens.push({ type: "plain", value: full });
    lastIndex = m.index + full.length;
  }

  if (lastIndex < code.length) {
    tokens.push({ type: "plain", value: code.slice(lastIndex) });
  }
  return tokens;
}

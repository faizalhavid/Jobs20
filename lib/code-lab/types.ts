export type CodeLanguage = "javascript" | "python";

export type CodeTrack =
  | "Foundations"
  | "Strings & Arrays"
  | "Hash Maps & Logic"
  | "Stacks & Two Pointers"
  | "Recursion & Fundamentals";

export type TestCase = {
  args: unknown[];
  expected: unknown;
  label?: string;
};

export type CodeChallenge = {
  id: string;
  order: number;
  track: CodeTrack;
  difficulty: "easy" | "medium" | "hard";
  title: string;
  prompt: string;
  functionName: string;
  starterCode: Record<CodeLanguage, string>;
  referenceSolution: Record<CodeLanguage, string>;
  sampleTests: TestCase[];
  hiddenTests: TestCase[];
  hints: string[];
  complexity: { time: string; space: string };
};

export type TestCaseResult = {
  index: number;
  hidden: boolean;
  label?: string;
  args?: unknown[];
  expected?: unknown;
  actual?: unknown;
  passed: boolean;
  error?: string;
  durationMs: number;
};

export type RunReport = {
  ok: boolean;
  passedCount: number;
  totalCount: number;
  runtimeMs: number;
  logs: string[];
  results: TestCaseResult[];
  fatalError?: string;
  timedOut?: boolean;
};

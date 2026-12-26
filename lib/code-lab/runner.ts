import type { CodeChallenge, RunReport, TestCase } from "./types";

const MAX_LOG_LINES = 60;
const MAX_LOG_CHARS = 500;
const MAX_ERR_CHARS = 400;

function makeRunId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
  } catch { /* fallback */ }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export const JS_WORKER_SRC = `
  const __send = self.postMessage.bind(self);
  const __blocked = () => {
    throw new Error("Network, worker, and dynamic import APIs are disabled in the sandbox.");
  };

  function __lockdownGlobals() {
    self.postMessage = __blocked;
    self.fetch = __blocked;
    self.XMLHttpRequest = function () { __blocked(); };
    self.WebSocket = function () { __blocked(); };
    self.EventSource = function () { __blocked(); };
    self.Worker = function () { __blocked(); };
    self.SharedWorker = function () { __blocked(); };
    self.BroadcastChannel = function () { __blocked(); };
    self.importScripts = __blocked;
    try {
      if (self.navigator && "sendBeacon" in self.navigator) {
        Object.defineProperty(self.navigator, "sendBeacon", {
          value: __blocked,
          writable: false,
          configurable: false,
        });
      }
    } catch { /* ignore */ }
  }

  __lockdownGlobals();

  function truncate(s, max) {
    const str = String(s);
    return str.length > max ? str.slice(0, max) + "… (truncated)" : str;
  }

  function deepEqual(a, b) {
    if (Object.is(a, b)) return true;
    if (typeof a !== typeof b || a === null || b === null) return false;
    if (Array.isArray(a) && Array.isArray(b)) {
      if (a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) {
        if (!deepEqual(a[i], b[i])) return false;
      }
      return true;
    }
    if (typeof a === "object" && typeof b === "object") {
      const ka = Object.keys(a).sort();
      const kb = Object.keys(b).sort();
      if (ka.length !== kb.length) return false;
      for (let i = 0; i < ka.length; i++) {
        if (ka[i] !== kb[i] || !deepEqual(a[ka[i]], b[kb[i]])) return false;
      }
      return true;
    }
    return false;
  }

  function clone(v) {
    if (typeof structuredClone === "function") {
      try { return structuredClone(v); } catch { /* fallback */ }
    }
    try { return JSON.parse(JSON.stringify(v)); } catch { return v; }
  }

  function fmtLog(x) {
    if (typeof x === "string") return truncate(x, ${MAX_LOG_CHARS});
    try { return truncate(JSON.stringify(x), ${MAX_LOG_CHARS}); } catch { return truncate(String(x), ${MAX_LOG_CHARS}); }
  }

  function safeActualPreview(v) {
    try {
      const json = JSON.stringify(v);
      if (json && json.length > 4000) return json.slice(0, 4000) + "… (truncated)";
      return clone(v);
    } catch {
      return truncate(String(v), ${MAX_ERR_CHARS});
    }
  }

  self.onmessage = function (ev) {
    const { runId, code, functionName, tests } = ev.data;
    const logs = [];
    const origLog = console.log;
    console.log = function () {
      if (logs.length < ${MAX_LOG_LINES}) {
        const line = Array.prototype.slice.call(arguments).map(fmtLog).join(" ");
        logs.push(truncate(line, ${MAX_LOG_CHARS}));
      }
    };

    const tStart = performance.now();
    try {
      const factory = new Function(
        '"use strict";\\n' + code + '\\n;return (typeof ' + functionName + ' === "function" ? ' + functionName + ' : undefined);'
      );
      const userFn = factory();
      if (typeof userFn !== "function") {
        __send({
          runId,
          ok: false,
          passedCount: 0,
          totalCount: tests.length,
          runtimeMs: Math.round((performance.now() - tStart) * 10) / 10,
          logs,
          results: [],
          fatalError: 'Function "' + functionName + '" was not found. Keep the starter function name unchanged.',
        });
        return;
      }

      const results = [];
      let passedCount = 0;
      for (let i = 0; i < tests.length; i++) {
        const tc = tests[i];
        const t0 = performance.now();
        try {
          const actual = userFn.apply(null, clone(tc.args));
          const passed = deepEqual(actual, tc.expected);
          if (passed) passedCount++;
          const durationMs = Math.round((performance.now() - t0) * 100) / 100;
          if (tc.hidden) {
            results.push({ index: i, hidden: true, label: tc.label, passed, durationMs });
          } else {
            results.push({
              index: i,
              hidden: false,
              label: tc.label,
              args: tc.args,
              expected: tc.expected,
              actual: safeActualPreview(actual),
              passed,
              durationMs,
            });
          }
        } catch (err) {
          const durationMs = Math.round((performance.now() - t0) * 100) / 100;
          const msg = truncate(err && err.message ? err.message : err, ${MAX_ERR_CHARS});
          if (tc.hidden) {
            results.push({ index: i, hidden: true, label: tc.label, passed: false, error: msg, durationMs });
          } else {
            results.push({
              index: i,
              hidden: false,
              label: tc.label,
              args: tc.args,
              expected: tc.expected,
              passed: false,
              error: msg,
              durationMs,
            });
          }
        }
      }

      __send({
        runId,
        ok: passedCount === tests.length,
        passedCount,
        totalCount: tests.length,
        runtimeMs: Math.round((performance.now() - tStart) * 10) / 10,
        logs,
        results,
      });
    } catch (err) {
      __send({
        runId,
        ok: false,
        passedCount: 0,
        totalCount: tests.length,
        runtimeMs: Math.round((performance.now() - tStart) * 10) / 10,
        logs,
        results: [],
        fatalError: truncate(err && err.message ? err.message : err, ${MAX_ERR_CHARS}),
      });
    } finally {
      console.log = origLog;
    }
  };
`;

export const PY_WORKER_SRC = `
  const __send = self.postMessage.bind(self);
  const __blocked = () => {
    throw new Error("Network, worker, and dynamic import APIs are disabled in the sandbox.");
  };
  let pyodideReady = null;
  let sandboxLocked = false;

  async function ensurePyodide() {
    if (!pyodideReady) {
      importScripts("https://cdn.jsdelivr.net/pyodide/v0.27.5/full/pyodide.js");
      pyodideReady = self.loadPyodide({ indexURL: "https://cdn.jsdelivr.net/pyodide/v0.27.5/full/" });
    }
    const py = await pyodideReady;
    if (!sandboxLocked) {
      sandboxLocked = true;
      self.postMessage = __blocked;
      self.fetch = __blocked;
      self.XMLHttpRequest = function () { __blocked(); };
      self.WebSocket = function () { __blocked(); };
      self.EventSource = function () { __blocked(); };
      self.Worker = function () { __blocked(); };
      self.SharedWorker = function () { __blocked(); };
      self.BroadcastChannel = function () { __blocked(); };
      self.importScripts = __blocked;
    }
    return py;
  }

  self.onmessage = async function (ev) {
    const { runId, code, functionName, tests } = ev.data;
    const tStart = performance.now();
    try {
      __send({ runId, __status: "loading_pyodide" });
      const py = await ensurePyodide();
      __send({ runId, __status: "running" });

      const harness = [
        "import json, io, contextlib, copy, time",
        "def __trunc(s, n):",
        "    s = str(s)",
        "    return s[:n] + '… (truncated)' if len(s) > n else s",
        "def __strict_eq(a, b):",
        "    if isinstance(a, bool) != isinstance(b, bool):",
        "        return False",
        "    if isinstance(a, list) and isinstance(b, list):",
        "        return len(a) == len(b) and all(__strict_eq(x, y) for x, y in zip(a, b))",
        "    if isinstance(a, dict) and isinstance(b, dict):",
        "        return set(a.keys()) == set(b.keys()) and all(__strict_eq(a[k], b[k]) for k in a)",
        "    return a == b",
        "__buf = io.StringIO()",
        "__ns = {}",
        "__code = " + JSON.stringify(code),
        "__fn_name = " + JSON.stringify(functionName),
        "__tests = json.loads(" + JSON.stringify(JSON.stringify(tests)) + ")",
        "__out = {'logs': [], 'results': [], 'passedCount': 0, 'totalCount': len(__tests), 'fatalError': None}",
        "try:",
        "    with contextlib.redirect_stdout(__buf):",
        "        exec(__code, __ns)",
        "    __fn = __ns.get(__fn_name)",
        "    if not callable(__fn):",
        "        __out['fatalError'] = 'Function \"' + __fn_name + '\" was not found. Keep the starter function name unchanged.'",
        "    else:",
        "        for __i, __tc in enumerate(__tests):",
        "            __t0 = time.perf_counter()",
        "            __hidden = bool(__tc.get('hidden'))",
        "            try:",
        "                with contextlib.redirect_stdout(__buf):",
        "                    __actual = __fn(*copy.deepcopy(__tc['args']))",
        "                __passed = __strict_eq(__actual, __tc['expected'])",
        "                if __passed:",
        "                    __out['passedCount'] += 1",
        "                __dt = round((time.perf_counter() - __t0) * 1000, 2)",
        "                if __hidden:",
        "                    __out['results'].append({'index': __i, 'hidden': True, 'label': __tc.get('label'), 'passed': bool(__passed), 'durationMs': __dt})",
        "                else:",
        "                    __out['results'].append({'index': __i, 'hidden': False, 'label': __tc.get('label'), 'args': __tc['args'], 'expected': __tc['expected'], 'actual': __actual, 'passed': bool(__passed), 'durationMs': __dt})",
        "            except Exception as __e:",
        "                __dt = round((time.perf_counter() - __t0) * 1000, 2)",
        "                __msg = __trunc(__e, ${MAX_ERR_CHARS})",
        "                if __hidden:",
        "                    __out['results'].append({'index': __i, 'hidden': True, 'label': __tc.get('label'), 'passed': False, 'error': __msg, 'durationMs': __dt})",
        "                else:",
        "                    __out['results'].append({'index': __i, 'hidden': False, 'label': __tc.get('label'), 'args': __tc['args'], 'expected': __tc['expected'], 'passed': False, 'error': __msg, 'durationMs': __dt})",
        "except Exception as __e:",
        "    __out['fatalError'] = __trunc(__e, ${MAX_ERR_CHARS})",
        "__txt = __buf.getvalue()",
        "__out['logs'] = [__trunc(l, ${MAX_LOG_CHARS}) for l in __txt.splitlines()[:${MAX_LOG_LINES}]] if __txt else []",
        "json.dumps(__out)",
      ].join("\\n");

      const raw = await py.runPythonAsync(harness);
      const parsed = JSON.parse(raw);
      __send({
        runId,
        ok: !parsed.fatalError && parsed.passedCount === parsed.totalCount,
        passedCount: parsed.passedCount,
        totalCount: parsed.totalCount,
        runtimeMs: Math.round((performance.now() - tStart) * 10) / 10,
        logs: parsed.logs,
        results: parsed.results,
        fatalError: parsed.fatalError || undefined,
      });
    } catch (err) {
      __send({
        runId,
        ok: false,
        passedCount: 0,
        totalCount: tests.length,
        runtimeMs: Math.round((performance.now() - tStart) * 10) / 10,
        logs: [],
        results: [],
        fatalError: String(err && err.message ? err.message : err).slice(0, ${MAX_ERR_CHARS}),
      });
    }
  };
`;

type PackedTest = TestCase & { hidden: boolean };

function buildTests(challenge: CodeChallenge, includeHidden: boolean): PackedTest[] {
  const list: PackedTest[] = challenge.sampleTests.map((t) => ({ ...t, hidden: false }));
  if (includeHidden) {
    list.push(...challenge.hiddenTests.map((t) => ({ ...t, hidden: true })));
  }
  return list;
}

export function runJsChallenge(
  code: string,
  challenge: CodeChallenge,
  options: { includeHidden: boolean; timeoutMs?: number },
): Promise<RunReport> {
  const timeoutMs = options.timeoutMs ?? 2000;
  const tests = buildTests(challenge, options.includeHidden);
  const runId = makeRunId();

  return new Promise((resolve) => {
    const blob = new Blob([JS_WORKER_SRC], { type: "application/javascript" });
    const url = URL.createObjectURL(blob);
    const worker = new Worker(url);
    let done = false;

    const cleanup = () => {
      worker.terminate();
      URL.revokeObjectURL(url);
    };

    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      cleanup();
      resolve({
        ok: false,
        passedCount: 0,
        totalCount: tests.length,
        runtimeMs: timeoutMs,
        logs: [],
        results: [],
        timedOut: true,
        fatalError: `Execution timed out after ${timeoutMs} ms. Check for infinite loops or very slow recursion.`,
      });
    }, timeoutMs);

    worker.onmessage = (ev) => {
      if (done || ev.data?.runId !== runId) return;
      done = true;
      clearTimeout(timer);
      cleanup();
      const { runId: _ignored, ...report } = ev.data;
      resolve(report as RunReport);
    };

    worker.onerror = (ev) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      cleanup();
      resolve({
        ok: false,
        passedCount: 0,
        totalCount: tests.length,
        runtimeMs: 0,
        logs: [],
        results: [],
        fatalError: ev.message || "Worker runtime error.",
      });
    };

    worker.postMessage({ runId, code, functionName: challenge.functionName, tests });
  });
}

let sharedPyWorker: { worker: Worker; url: string } | null = null;
let activePyRunId: string | null = null;

function getPyWorker() {
  if (!sharedPyWorker) {
    const blob = new Blob([PY_WORKER_SRC], { type: "application/javascript" });
    const url = URL.createObjectURL(blob);
    sharedPyWorker = { worker: new Worker(url), url };
  }
  return sharedPyWorker.worker;
}

function resetPyWorker() {
  if (sharedPyWorker) {
    sharedPyWorker.worker.terminate();
    URL.revokeObjectURL(sharedPyWorker.url);
    sharedPyWorker = null;
  }
}

export function runPythonChallenge(
  code: string,
  challenge: CodeChallenge,
  options: { includeHidden: boolean; timeoutMs?: number; onStatus?: (s: "loading_pyodide" | "running") => void },
): Promise<RunReport> {
  const timeoutMs = options.timeoutMs ?? 25_000;
  const tests = buildTests(challenge, options.includeHidden);
  const runId = makeRunId();
  activePyRunId = runId;

  return new Promise((resolve) => {
    const worker = getPyWorker();
    let done = false;

    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      resetPyWorker();
      resolve({
        ok: false,
        passedCount: 0,
        totalCount: tests.length,
        runtimeMs: timeoutMs,
        logs: [],
        results: [],
        timedOut: true,
        fatalError: `Python execution timed out after ${timeoutMs / 1000}s.`,
      });
    }, timeoutMs);

    worker.onmessage = (ev) => {
      if (ev.data?.runId !== runId || activePyRunId !== runId) return;
      if (ev.data?.__status) {
        options.onStatus?.(ev.data.__status);
        return;
      }
      if (done) return;
      done = true;
      clearTimeout(timer);
      const { runId: _ignored, ...report } = ev.data;
      resolve(report as RunReport);
    };

    worker.onerror = (ev) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resetPyWorker();
      resolve({
        ok: false,
        passedCount: 0,
        totalCount: tests.length,
        runtimeMs: 0,
        logs: [],
        results: [],
        fatalError: ev.message || "Python worker error. Check your internet connection for loading Pyodide.",
      });
    };

    worker.postMessage({ runId, code, functionName: challenge.functionName, tests });
  });
}

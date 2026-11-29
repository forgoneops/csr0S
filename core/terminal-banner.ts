// What a new terminal session shows before the shell speaks: the CaesarOS ape in braille, and which agent tools this
// computer has, with whether a newer release exists. The text is built from the last known answers, so opening a
// terminal never waits for a probe. Newest versions come from the public package registry (only the package name is
// sent), never in Local only or in a throwaway copy. Hermes answers for itself in its own --version output.
import logo from "./assets/terminal-logo.ans" with { type: "text" };
import { ENGINES, detectEngines, findExecutable, walkPath, type Engine, type EngineReport } from "./detect";
import { isolated } from "./host";

export const LOGO_COLS = 48, INFO_COLS = 44, NARROW_COLS = 40;
const FRESH_MS = 10 * 60_000, LATEST_MS = 6 * 3_600_000;

const TOOLS: Engine[] = [
  ...ENGINES,
  { id: "opencode", label: "OpenCode", command: "opencode", probe: ["opencode", "--version"], signIn: "opencode" },
  { id: "grok", label: "Grok", command: "grok", probe: ["grok", "--version"], signIn: "grok" },
];
const npm = (name: string) => ({ url: `https://registry.npmjs.org/${name}/latest`, key: "version" });
export const LATEST: Record<string, { url: string; key: string }> = {
  claude: npm("@anthropic-ai/claude-code"), codex: npm("@openai/codex"), gemini: npm("@google/gemini-cli"),
  opencode: npm("@opencode/cli"), grok: npm("@xai-official/grok"),
  ollama: { url: "https://api.github.com/repos/ollama/ollama/releases/latest", key: "tag_name" },
};

export const versionOf = (s: string | null | undefined): string | null => /\d+\.\d+(?:\.\d+)?/.exec(s ?? "")?.[0] ?? null;
export function isOlder(have: string, latest: string): boolean {
  const a = have.split(".").map(Number), b = latest.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0);
  return false;
}
/** `hermes --version` ends with its own verdict; null when it printed none. */
export const hermesState = (out: string): State => (/update available/i.test(out) ? "old" : /^up to date$/im.test(out) ? "current" : null);

export type State = "old" | "current" | null;
export type Tool = { id: string; label: string; version: string; state: State; latest: string | null };

const C = (rgb: string) => `\x1b[38;2;${rgb}m`;
const EMBER = C("255;138;61"), GOLD = C("255;210;122"), CYAN = C("55;224;255"), DIM = "\x1b[2m", BOLD = "\x1b[1m", OFF = "\x1b[0m";
const TEXT = {
  en: { current: "up to date", old: "update", newer: "new", unknown: "not checked", wait: "Checking versions. The next terminal shows them.", local: "Local only: newer releases are not checked.", none: "No agent tools found." },
  pl: { current: "aktualna", old: "jest nowsza", newer: "nowa", unknown: "nie sprawdzono", wait: "Sprawdzam wersje. Pokażę je w następnym terminalu.", local: "Tryb lokalny: nie sprawdzam nowszych wydań.", none: "Nie znalazłem narzędzi agentów." },
};

export function infoLines(tools: Tool[] | null, o: { app: string; lang: "en" | "pl"; localOnly: boolean; narrow?: boolean }): string[] {
  const t = TEXT[o.lang], head = [`${BOLD}${EMBER}CaesarOS${OFF} ${o.app}`, ""];
  if (!tools) return [...head, `${DIM}${t.wait}${OFF}`];
  if (!tools.length) return [...head, `${DIM}${t.none}${OFF}`];
  const rows = tools.flatMap((x) => {
    const name = `${x.label.padEnd(12)}${x.version.padEnd(o.narrow ? 7 : 9)}`;
    if (x.state === "current") return [`${CYAN}■${OFF} ${name} ${DIM}${t.current}${OFF}`];
    if (x.state === "old") {
      const hint = x.id === "hermes" ? "hermes update" : x.id === "claude" ? "claude update" : "";
      return [`${EMBER}▲${OFF} ${name} ${GOLD}${x.latest ? `${t.newer} ${x.latest}` : t.old}${OFF}`, ...(hint ? [`  ${DIM}→ ${hint}${OFF}`] : [])];
    }
    return [`${DIM}· ${name} ${t.unknown}${OFF}`];
  });
  return [...head, ...rows, ...(o.localOnly ? ["", `${DIM}${t.local}${OFF}`] : [])];
}

// where each of a braille cell's eight dots sits (2 wide, 4 tall), by bit number
const DOTS = [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [0, 3], [1, 3]] as const;

/** The same logo at half size, from its own dots: a new dot is lit when two of its four were, in their mean colour. */
export function halve(art: string): string {
  const dots = new Map<string, number[]>();
  const rows = art.replace(/\r/g, "").replace(/\n+$/, "").split("\n");
  let width = 0;
  rows.forEach((row, y) => {
    let rgb = [255, 255, 255], x = 0;
    for (const [part, sgr] of row.matchAll(/\x1b\[([0-9;]*)m|[^\x1b]/gu)) {
      if (sgr !== undefined) { const m = /38;2;(\d+);(\d+);(\d+)/.exec(sgr); if (m) rgb = [+m[1]!, +m[2]!, +m[3]!]; continue; }
      const bits = part.codePointAt(0)! - 0x2800;
      DOTS.forEach(([dx, dy], i) => { if (bits >= 0 && bits < 256 && bits & (1 << i)) dots.set(`${x * 2 + dx},${y * 4 + dy}`, rgb); });
      width = Math.max(width, ++x);
    }
  });
  return Array.from({ length: Math.ceil(rows.length / 2) }, (_, y) => {
    let line = "", last = "";
    for (let x = 0; x < Math.ceil(width / 2); x++) {
      let bits = 0; const seen: number[][] = [];
      DOTS.forEach(([dx, dy], i) => {
        const px = (x * 2 + dx) * 2, py = (y * 4 + dy) * 2;
        const on = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => dots.get(`${px + a!},${py + b!}`)).filter((c) => !!c);
        if (on.length >= 2) { bits |= 1 << i; seen.push(...on); }
      });
      if (seen.length) {
        const colour = [0, 1, 2].map((k) => Math.round(seen.reduce((n, c) => n + c![k]!, 0) / seen.length)).join(";");
        if (colour !== last) { line += `\x1b[38;2;${colour}m`; last = colour; }
      }
      line += String.fromCodePoint(0x2800 + bits);
    }
    return line + OFF;
  }).join("\n");
}

const rowsOf = (art: string) => art.replace(/\r/g, "").replace(/\n+$/, "").split("\n");
const widthOf = (art: string) => Math.max(...rowsOf(art).map((r) => [...r.replace(/\x1b\[[0-9;]*m/g, "")].length));

/** The biggest logo that stays on screen: beside the facts when there is width, above them when there is height. */
export function layout(sizes: string[], info: string[], cols: number, height: number): string {
  let out = info;
  for (const art of sizes) {
    const rows = rowsOf(art), w = widthOf(art), beside = cols >= w + 2 + INFO_COLS;
    const tall = beside ? Math.max(rows.length, info.length) : rows.length + 1 + info.length;
    if (cols < w || tall + 2 > height) continue;   // + 2: the blank line and the prompt
    if (beside) {
      const top = Math.max(0, Math.floor((rows.length - info.length) / 2));
      out = Array.from({ length: Math.max(rows.length, top + info.length) }, (_, i) => `${rows[i] ?? " ".repeat(w)}${OFF}  ${info[i - top] ?? ""}`);
    } else out = [...rows.map((r) => r + OFF), "", ...info];
    break;
  }
  return `${OFF}${out.join("\r\n")}${OFF}\r\n\r\n`;
}

export type BannerDeps = {
  app: string;
  localOnly: () => boolean;
  throwaway?: () => boolean;
  detect?: () => Promise<EngineReport[]>;
  run?: (path: string) => Promise<string>;
  fetch?: typeof fetch;
  now?: () => number;
};

async function fullOutput(path: string): Promise<string> {
  const p = Bun.spawn([path, "--version"], { stdout: "pipe", stderr: "ignore", stdin: "ignore", timeout: 20_000 });
  return new Response(p.stdout).text();
}

export function createBanner(d: BannerDeps) {
  const now = d.now ?? Date.now, throwaway = d.throwaway ?? isolated;
  let tools: Tool[] | null = null, at = 0, busy: Promise<void> | null = null;
  const latest = new Map<string, { at: number; v: string | null }>();

  async function newest(id: string): Promise<string | null> {
    const src = LATEST[id];
    if (!src || d.localOnly()) return null;
    const hit = latest.get(id);
    if (hit && now() - hit.at < LATEST_MS) return hit.v;
    let v: string | null = null;
    try {
      const r = await (d.fetch ?? fetch)(src.url, { signal: AbortSignal.timeout(8000), headers: { accept: "application/json" } });
      if (r.ok) v = versionOf(String(((await r.json()) as Record<string, unknown>)[src.key] ?? ""));
    } catch { /* offline: say "not checked" */ }
    if (v) latest.set(id, { at: now(), v });
    return v;
  }

  async function read(): Promise<Tool[]> {
    const found = (await (d.detect ?? (() => detectEngines({ engines: TOOLS })))()).filter((e) => e.found && versionOf(e.probe.version));
    return Promise.all(found.map(async (e) => {
      const version = versionOf(e.probe.version)!;
      if (e.id === "hermes") {
        const out = await (d.run ?? fullOutput)(e.path ?? findExecutable("hermes", walkPath()) ?? "hermes").catch(() => "");
        return { id: e.id, label: e.label, version, state: d.localOnly() ? null : hermesState(out), latest: null };
      }
      const v = await newest(e.id);
      return { id: e.id, label: e.label, version, state: (v ? (isOlder(version, v) ? "old" : "current") : null) as State, latest: v };
    }));
  }

  /** A throwaway copy runs no tool and asks nobody. */
  function refresh(): Promise<void> {
    if (throwaway()) return Promise.resolve();
    return (busy ??= read().then((t) => { tools = t; at = now(); }, () => {}).finally(() => { busy = null; }));
  }
  const sizes = [logo, halve(logo)];
  function text(cols: number, rows: number, lang: unknown = "en"): string {
    if (now() - at > FRESH_MS) void refresh();
    const info = throwaway() ? [`${BOLD}${EMBER}CaesarOS${OFF} ${d.app}`] : infoLines(tools, { app: d.app, lang: lang === "pl" ? "pl" : "en", localOnly: d.localOnly(), narrow: cols < NARROW_COLS });
    return layout(sizes, info, cols, rows);
  }
  return { text, refresh };
}

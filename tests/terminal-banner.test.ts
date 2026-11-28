import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TerminalSessions } from "../core/terminal";
import { LOGO_COLS, createBanner, halve, hermesState, isOlder, layout, versionOf } from "../core/terminal-banner";

const plain = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "");
const found = (id: string, label: string, version: string) => ({ id, label, found: true, path: `/x/${id}`, probe: { ran: true, ok: true, version, error: null }, signIn: null });
const detect = async () => [found("hermes", "Hermes", "Hermes Agent v1.2.0 (2026.1.1)"), found("claude", "Claude Code", "2.1.9 (Claude Code)"), found("codex", "Codex", "codex-cli 0.5.0")];
const run = async () => "Hermes Agent v1.2.0\nUpdate available — run 'hermes update'\n";
const registry = (asked: string[]) => (async (u: string) => { asked.push(u); return Response.json({ version: u.includes("claude") ? "2.1.10" : "0.5.0" }); }) as unknown as typeof fetch;

test("versions compare by number, not by text", () => {
  expect(versionOf("ollama version is 0.40.7")).toBe("0.40.7");
  expect(isOlder("2.1.9", "2.1.10")).toBe(true);
  expect(isOlder("2.1.10", "2.1.9")).toBe(false);
  expect(isOlder("1.2", "1.2.0")).toBe(false);
  expect(hermesState("x\nUpdate available: 3 commits behind")).toBe("old");
  expect(hermesState("x\nUp to date\n")).toBe("current");
  expect(hermesState("x")).toBe(null);
});

test("the banner says which tool is current and which has a newer release", async () => {
  const asked: string[] = [];
  const b = createBanner({ app: "9.9.9", localOnly: () => false, throwaway: () => false, detect, run, fetch: registry(asked) });
  await b.refresh();
  const text = plain(b.text(40, 24, "en"));
  expect(text).toMatch(/Hermes\s+1\.2\.0\s+update\r\n\s+→ hermes update/);
  expect(text).toMatch(/Claude Code\s+2\.1\.9\s+new 2\.1\.10/);
  expect(text).toMatch(/Codex\s+0\.5\.0\s+up to date/);
  expect(plain(b.text(40, 24, "pl"))).toContain("aktualna");
  await b.refresh();
  expect(asked.length).toBe(2);   // the registry answer is kept for hours
});

test("Local only asks nobody and says so; a throwaway copy probes nothing", async () => {
  const asked: string[] = [];
  const local = createBanner({ app: "1", localOnly: () => true, throwaway: () => false, detect, run, fetch: registry(asked) });
  await local.refresh();
  expect(plain(local.text(40, 24))).toContain("Local only");
  expect(plain(local.text(40, 24))).not.toContain("up to date");
  const copy = createBanner({ app: "1", localOnly: () => false, throwaway: () => true, detect: async () => { throw new Error("probed"); }, fetch: registry(asked) });
  await copy.refresh();
  expect(plain(copy.text(40, 24))).not.toContain("Claude");
  expect(asked).toEqual([]);
});

test("half size keeps the shape and the colour", () => {
  const art = "\x1b[38;2;10;20;30m\u28ff\u28ff\u2800\u2800\n".repeat(2);
  expect(halve(art)).toBe("\x1b[38;2;10;20;30m\u28ff\u2800\x1b[0m");
});

test("the biggest logo that fits: beside the facts, above them, or left out", () => {
  const art = (w: number, h: number) => Array.from({ length: h }, () => "#".repeat(w)).join("\n");
  const sizes = [art(LOGO_COLS, 24), art(24, 12)], info = ["a", "b"];
  const lines = (cols: number, rows: number) => plain(layout(sizes, info, cols, rows)).replace(/(\r\n){2}$/, "").split("\r\n");
  const widest = (l: string[]) => Math.max(...l.map((x) => /^#*/.exec(x)![0].length));
  expect(lines(200, 32)).toHaveLength(24);                 // full, beside
  expect(lines(142, 15)).toHaveLength(12);                 // a short pane gets the half size, beside
  expect(widest(lines(142, 15))).toBe(24);
  expect(widest(lines(80, 40))).toBe(LOGO_COLS);           // full, above
  expect(lines(35, 24)).toHaveLength(12 + 1 + 2);          // phone: half size, above
  expect(lines(20, 40)).toEqual(info);                     // too narrow
  expect(lines(35, 10)).toEqual(info);                     // too short
});

test("a new session shows the banner before the shell's output and keeps it out of the saved history", () => {
  let say: (c: Uint8Array) => void = () => {};
  const sessions = new TerminalSessions({ audit: () => {}, dir: mkdtempSync(join(tmpdir(), "caesaros-banner-")), banner: (cols, rows, lang) => `LOGO ${cols}x${rows} ${lang}\r\n`,
    create: (spec) => { say = spec.onData; return { write() {}, resize() {}, close() {} }; } });
  const { id } = sessions.create({ cols: 100, lang: "pl" });
  say(new TextEncoder().encode("$ "));
  const sent: string[] = [];
  sessions.attach(id, { data: { id }, send: (d) => sent.push(typeof d === "string" ? d : new TextDecoder().decode(d)), close() {} });
  expect(sent.slice(1).join("")).toBe("LOGO 100x24 pl\r\n$ ");
  expect((sessions as unknown as { sessions: Map<string, { lines: string[]; partial: string }> }).sessions.get(id)).toMatchObject({ lines: [], partial: "$ " });
});

import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const bridge = readFileSync(join(import.meta.dir, "..", "web/atrium/bridge.js"), "utf8");

test("the model menu keeps each provider's models in a collapsible list, with a search field and the local models", () => {
  expect(bridge).toContain("data-pk-group");                    // a list per provider that opens and closes
  expect(bridge).toContain("data-pk-q");                        // search filters in place
  expect(bridge).toContain("data-local-pick");                  // a local model starts a conversation with it
  expect(bridge).toMatch(/x\.id === 'ollama' && x\.health && x\.health\.ok/);   // only when the local engine answers
  expect(bridge).toMatch(/openFor = G => S\.pkOpen\[G\.g\] !== undefined \? S\.pkOpen\[G\.g\] : \(G\.items\.some\(m => m\.id === cur\)/);   // the list in use starts open, the rest closed
});

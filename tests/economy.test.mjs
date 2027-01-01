import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const economy = require(path.join(root, "village", "economy.js"));

test("P3-3 deriveEconomy: deterministic same input => same output", () => {
  const input = { stock: { grain: 4, fish: 2, wood: 4, ore: 1 }, population: 5, appetite: "normal", actions: [] };
  const a = economy.replayEconomy(input);
  const b = economy.replayEconomy(input);
  assert.deepEqual(a, b);
  assert.equal(a.dailyConsumption, 5);
  assert.equal(a.foodAvailable, 6);
  assert.equal(a.dailySurplus, 1);
  assert.equal(a.stockChange, 1);
});

test("P3-5 player action changes economy deterministically", () => {
  const base = { stock: { grain: 4, fish: 2, wood: 4, ore: 1 }, population: 5, appetite: "normal", actions: [] };
  const helped = { ...base, actions: [{ type: "help_farm", amount: 1 }] };
  const before = economy.replayEconomy(base);
  const a = economy.replayEconomy(helped);
  const b = economy.replayEconomy(helped);
  assert.deepEqual(a, b);
  assert.equal(before.dailySurplus, 1);
  assert.equal(a.resources.grain, 5);
  assert.equal(a.appliedActions.includes("help_farm"), true);
  assert.equal(a.dailySurplus, 2); // grain+1 => food 7, need 5 => surplus 2
});

test("P3-4 dynamic appetite affects keywords", () => {
  const normal = economy.economyKeywords(1, 5, 1, "normal");
  const gluttonous = economy.economyKeywords(1, 5, 1, "gluttonous");
  const light = economy.economyKeywords(1, 5, 1, "light");
  assert.ok(Array.isArray(normal));
  assert.ok(Array.isArray(gluttonous));
  assert.ok(Array.isArray(light));
  // same input => same output
  assert.deepEqual(economy.economyKeywords(1, 5, 1, "gluttonous"), gluttonous);
  // dynamic: gluttonous/light can differ from normal
  assert.notDeepEqual(gluttonous, light);
});

test("P3-4 proposal builder returns proposal text and no canon mutation", () => {
  const snap = economy.deriveEconomy({ grain: 3, fish: 1, wood: 2, ore: 0 }, { population: 5, appetite: "normal", actions: [] });
  const proposal = economy.buildEconomyProposal(snap);
  assert.match(proposal.text, /^Proposal:/);
  assert.equal(proposal.snapshot.dailyConsumption, snap.dailyConsumption);
  assert.deepEqual(proposal.snapshot.keywords, snap.keywords);
});

test("P3-6 replay check passes for fixed cases", () => {
  const results = economy.runReplayCheck([
    { name: "풍년", input: { stock: { grain: 10, fish: 6, wood: 5, ore: 2 }, population: 5, appetite: "normal", actions: [] } },
    { name: "보통", input: { stock: { grain: 4, fish: 2, wood: 4, ore: 1 }, population: 5, appetite: "normal", actions: [] } },
    { name: "빈곤", input: { stock: { grain: 1, fish: 0, wood: 1, ore: 0 }, population: 5, appetite: "normal", actions: [] } }
  ]);
  assert.equal(results.length, 3);
  results.forEach((r) => assert.equal(r.pass, true, r.name));
});

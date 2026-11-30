// Core ships the stance triangle (stances.ruleset). Tests that pin the old six maneuvers spread
// these modules into their Core profile to bring them back (simple-combat-flags.json, maneuversOn).
import { readFileSync } from 'node:fs';

const FIXTURE = JSON.parse(
  readFileSync(new URL('../fixtures/simple-combat-flags.json', import.meta.url), 'utf8'),
);

export const MANEUVERS_ON_MODULES = Object.freeze(FIXTURE.overrides.maneuversOn);

/** The shipping Core author with the old maneuvers back on, for tests that resolved 'core'. */
export const CORE_MANEUVERS_ON_AUTHOR = Object.freeze({
  formatVersion: 1,
  core: FIXTURE.core,
  modules: MANEUVERS_ON_MODULES,
});

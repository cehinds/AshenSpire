import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// A new package's default art contributes to a registry-wide identity set:
// lending an ordinary old card must not silently reprice it for every weapon.
const baseline = JSON.parse(readFileSync(new URL('./fixtures/codex-equipment-legacy-mana.json', import.meta.url)));
const packages = JSON.parse(readFileSync(new URL('../games/ashenspire/content/weaponCardPackages.json', import.meta.url)));

test('all 28 pre-Codex weapon packages retain their complete authored identity', () => {
  assert.equal(baseline.packages.length, 28);
  for (const row of baseline.packages) assert.deepEqual(packages.find(current => current.weaponId === row.weaponId), row, row.weaponId);
});

test('the 33 new defaults use only existing weapon-art identities or the existing Quickstep exception', () => {
  const oldIds = new Set(baseline.packages.map(row => row.weaponId));
  const allowed = new Set(baseline.packages.flatMap(row => row.package.weaponArtDefaults));
  allowed.add('quickstep');
  const additions = packages.filter(row => !oldIds.has(row.weaponId));
  assert.equal(additions.length, 33);
  const changed = additions.filter(row => row.package.weaponArtDefaults.some(id => !allowed.has(id)));
  assert.deepEqual(changed.map(row => [row.weaponId, row.package.weaponArtDefaults]), []);
});

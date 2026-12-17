// Score Studio links on the Pages site, one for each channel in tools/pages-studio.json.
// A channel without a published Studio says why instead.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { branchIndex, rootIndex, SCORE_STUDIO_TREES } from '../tools/pages-site.mjs';
import { DraftScope } from '../tools/score-studio/studio/draftScope.js';
import draftConfig from '../tools/score-studio/studio/draft.json' with { type: 'json' };
import {
  StudioFolder,
  StudioHref,
  StudioInstallerHref,
  StudioInstallerText,
  StudioLinkText,
  StudioMissingText,
  StudioPages,
  StudioRedirectPage,
} from '../tools/pages-studio.mjs';

const GENERATED_AT = 'now';

function emptyChannel(branch)
{
  return {
    branch,
    builds: [],
    headTracksBuild: false,
    headOrdinal: null,
  };
}

function plainEscape(text)
{
  return String(text);
}

test('the root index links each published channel Studio and names the missing ones', () =>
{
  const [published, ...missing] = StudioPages.channels;
  const data = StudioPages.channels.map(emptyChannel);
  const html = rootIndex(data, GENERATED_AT, [], null, [published]);
  assert.ok(html.includes(`href="${StudioHref('', published)}"`));
  assert.ok(html.includes(StudioLinkText(published)));
  for (const channel of missing)
  {
    assert.ok(!html.includes(`href="${StudioHref('', channel)}"`));
    assert.ok(html.includes(StudioMissingText(channel)));
  }
});

test('a channel page links its own Studio from one folder down', () =>
{
  const channel = StudioPages.channels[0];
  const html = branchIndex(channel, [], 'a1b2c3d4e5f6', GENERATED_AT, true, false, [channel]);
  assert.ok(html.includes(`href="${StudioHref('../', channel)}"`));
});

test('the Studio redirect page opens its target', () =>
{
  const channel = StudioPages.channels[0];
  const target = StudioPages.entry;
  const page = StudioRedirectPage(channel, target, plainEscape);
  assert.ok(page.includes(`url=${target}`));
  assert.ok(page.includes(`location.replace(${JSON.stringify(target)})`));
});

test('each channel Studio keeps its own draft, and the root Studio keeps the bare key', () =>
{
  const entry = draftConfig.entryPath;
  const dev = DraftScope(`/AshenSpire/${StudioFolder('dev')}/${entry}`, entry);
  const main = DraftScope(`/AshenSpire/${StudioFolder('main')}/${entry}`, entry);
  assert.notEqual(dev, main);
  assert.equal(DraftScope(`/${entry}`, entry), '');
  assert.equal(DraftScope(`/${entry}index.html`, entry), '');
});

test('a channel with an installer links it beside its online Studio', () =>
{
  const [withInstaller] = StudioPages.installer.channels;
  const html = rootIndex([emptyChannel(withInstaller)], GENERATED_AT, [], null, [withInstaller]);
  assert.ok(html.includes(`href="${StudioInstallerHref(withInstaller)}"`));
  assert.ok(html.includes(StudioInstallerText(withInstaller)));
  const installerChannels = StudioPages.installer.channels;
  const without = StudioPages.channels.find((channel) => !installerChannels.includes(channel));
  assert.equal(StudioInstallerHref(without), null);
});

test('the builds page links the top channel Studio and its installer above the channel cards', () =>
{
  const channel = StudioPages.topChannel;
  const html = rootIndex([emptyChannel(channel)], GENERATED_AT, [], null, [channel]);
  const topAt = html.indexOf('id="score-studio"');
  const firstCardAt = html.indexOf('class="card"');
  assert.ok(topAt > 0 && topAt < firstCardAt);
  const installer = StudioInstallerHref(channel);
  assert.ok(installer === null || html.slice(topAt, firstCardAt).includes(installer));
});

test('every relative import reachable from Score Studio is covered by SCORE_STUDIO_TREES', () =>
{
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const manifest = JSON.parse(
    readFileSync(join(root, 'tools/score-studio/studio/studioModules.json'), 'utf8'),
  );
  const seeds = [
    'tools/score-studio/studio.js',
    'tools/score-studio/bootReload.js',
    'tools/score-studio/studioTextApply.js',
    ...(manifest.modules || [])
      .filter((entry) => entry.enabled !== false)
      .map((entry) => posix.normalize(posix.join('tools/score-studio/studio', entry.path))),
  ];
  const patterns = [
    /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"](\.[^'"]+)['"]/g,
    /import\(\s*['"](\.[^'"]+)['"]\s*\)/g,
  ];
  const visited = new Set();
  const queue = [...seeds];
  const uncovered = [];
  while (queue.length)
  {
    const rel = queue.pop();
    if (visited.has(rel)) continue;
    visited.add(rel);
    const full = join(root, rel);
    assert.ok(existsSync(full), `Score Studio imports missing file "${rel}"`);
    const covered = SCORE_STUDIO_TREES.some((tree) => rel === tree || rel.startsWith(`${tree}/`));
    if (!covered) uncovered.push(rel);
    if (!/\.(?:js|mjs)$/.test(rel)) continue;
    const source = readFileSync(full, 'utf8');
    for (const pattern of patterns)
    {
      for (const match of source.matchAll(pattern))
      {
        const target = posix.normalize(posix.join(posix.dirname(rel), match[1]));
        if (!visited.has(target)) queue.push(target);
      }
    }
  }
  assert.ok(visited.size > 10, `expected > 10 reachable Score Studio files, got ${visited.size}`);
  assert.deepEqual(
    uncovered.sort(),
    [],
    `Score Studio imports files not covered by SCORE_STUDIO_TREES: ${uncovered.sort().join(', ')}`,
  );
});

test('every dynamic JSON and data path referenced by Score Studio configs is covered by SCORE_STUDIO_TREES', () =>
{
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const readJson = (rel) => JSON.parse(readFileSync(join(root, rel), 'utf8'));
  const required = new Set();

  // Kind registry dynamic imports: hierarchy.json, kinds/index.json, each <id>.json, and kind source files.
  const kindsCfg = readJson('tools/score-studio/studio/workspace/kinds/kinds.json');
  const kindsDir = posix.normalize(posix.join('tools/score-studio/studio/workspace/kinds', kindsCfg.folder));
  required.add(posix.normalize(posix.join(kindsDir, kindsCfg.index)));
  required.add(posix.normalize(posix.join(kindsDir, kindsCfg.hierarchyFile)));
  const kindsIndex = readJson(posix.normalize(posix.join(kindsDir, kindsCfg.index)));
  for (const id of kindsIndex.kinds || [])
  {
    const kindRel = posix.normalize(posix.join(kindsDir, `${id}${kindsCfg.fileExtension}`));
    required.add(kindRel);
    const kind = readJson(kindRel);
    if (kind.source?.rowsFile) required.add(posix.normalize(posix.join(kindsDir, kind.source.rowsFile)));
    if (kind.source?.starter?.file) required.add(posix.normalize(posix.join(kindsDir, kind.source.starter.file)));
    if (kind.source?.starter?.kits?.module) required.add(posix.normalize(posix.join(kindsDir, kind.source.starter.kits.module)));
  }

  // Playtest setups, card appearances, project changes, studio save files, and content editor sections.
  const playSetup = readJson('tools/score-studio/studio/playSetup.json');
  if (playSetup.setupsFile) required.add(playSetup.setupsFile);
  const appearances = readJson('tools/score-studio/studio/cardAppearances.json');
  if (appearances.starterDeck) required.add(appearances.starterDeck);
  if (appearances.cardPools) required.add(appearances.cardPools);
  const projectChanges = readJson('tools/score-studio/projects/projectChanges.json');
  if (projectChanges.cards) required.add(projectChanges.cards);
  const saveFiles = readJson('tools/score-studio/studioSaveFiles.json');
  if (saveFiles.path) required.add(saveFiles.path);
  const statusSymbols = readJson('tools/score-studio/contentEditor/fieldSets/statusSymbols.json');
  for (const entry of Object.values(statusSymbols))
  {
    if (entry && typeof entry === 'object' && typeof entry.file === 'string') required.add(entry.file);
  }
  for (const sectionRel of [
    'tools/score-studio/contentEditor/sections/fightSetups.json',
    'tools/score-studio/contentEditor/sections/stances.json',
    'tools/score-studio/contentEditor/sections/testSuites.json',
  ])
  {
    const text = readFileSync(join(root, sectionRel), 'utf8');
    for (const m of text.matchAll(/"file"\s*:\s*"([^"]+)"/g)) required.add(m[1]);
  }

  const uncovered = [];
  for (const rel of required)
  {
    assert.ok(existsSync(join(root, rel)), `Score Studio config references missing file "${rel}"`);
    const covered = SCORE_STUDIO_TREES.some((tree) => rel === tree || rel.startsWith(`${tree}/`));
    if (!covered) uncovered.push(rel);
  }
  assert.ok(required.size >= 10, `expected >= 10 dynamic Score Studio paths, got ${required.size}`);
  assert.deepEqual(
    uncovered.sort(),
    [],
    `Score Studio dynamic paths not covered by SCORE_STUDIO_TREES: ${uncovered.sort().join(', ')}`,
  );
});

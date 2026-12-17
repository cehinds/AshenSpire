import { artPath } from '../tools/art-source.mjs';
import { CODEX_IDS } from '../tools/enemy-roster-table.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import { alternativeArtCatalog as catalog } from '../src/ui/alternativeArtCatalog.js';
import { webpDimensions } from '../tools/mobileart-policy.mjs';
import { alternativePlayerId, alternativeBackdropHtml } from '../src/ui/alternativeArt.js';
import { ARMOUR } from '../src/content/equipment.js';
import { ENVIRONMENTS } from '../src/content/environments.js';
import { combatBackdropHtml } from '../src/ui/components/environmentArt.js';
import { contentBundle } from '../src/content/index.js';

test('all reviewed actors and both export tiers have pinned bytes and idle bounds', () => {
  assert.equal(catalog.sourceCommit, '41ae95ae42cce66e56805cc35ae1903a92a4d5a5');
  for (const [family, count] of Object.entries({ armor: 19, enemy: 33, companion: 2, speaker: 5 }))
    assert.equal(Object.values(catalog.sprites).filter(s => s.family === family).length, count);
  for (const [file, hash] of Object.entries(catalog.hashes)) {
    const bytes = readFileSync(artPath(catalog.filePaths[file]));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), hash, file);
  }
  for (const [id, art] of Object.entries(catalog.sprites)) {
    const [w,h] = art.size, [x0,y0,x1,y1] = art.bounds;
    assert(x0 >= 0 && y0 >= 0 && x1 > x0 && y1 > y0 && x1 <= w && y1 <= h, id);
    assert.equal(art.pose, 'idle');
    assert(catalog.hashes[art.path.split('/').pop()], id);
    assert(catalog.hashes[art.mobilePath.split('/').pop()], id);
    if (art.family !== 'enemy') assert.match(art.facing, /rear/);
  }
});

test('every canonical armor maps exactly, including dedicated alias appearances and shared sets', () => {
  const used = new Set();
  for (const row of ARMOUR) {
    const expected = catalog.sprites[`${row.classId}-${row.id}`]
      ? `${row.classId}-${row.id}` : `${row.artClassId || row.classId}-${row.artKey || row.id}`;
    assert(catalog.sprites[expected], `${row.classId}/${row.id} must have an explicit visual mapping`);
    assert.equal(alternativePlayerId(row.classId, row.id), expected);
    used.add(expected);
  }
  assert.equal(used.size, 19, 'every dedicated appearance is reachable');
  assert.equal(alternativePlayerId('reaver', 'bastion'), 'reaver-bastion');
  assert.equal(alternativePlayerId('starseer', 'rimeweave'), 'starseer-rimeweave');
  assert.equal(alternativePlayerId('rogue', 'waywatcher'), 'rogue-waywatcher');
  assert.equal(alternativePlayerId('reaver', 'unknown'), 'reaver-default');
});

// The Codex enemies are excluded on purpose, not for want of a release: the art v28 pin does ship their 32 concept frame sets, but the
// alternative-art catalog is built by tools/alternative-art-build.py from reviewed alternative masters (sourceCommit 41ae95a), a separate
// art family from the expansion frames the concept enemies use (enemyExpansion.js). No master exists for them, so the catalog cannot be
// regenerated from the v28 release; it needs owner-made alternative art. Their frames are covered by enemy-expansion and enemy-stance-sprites.
test('enemy, companion and speaker IDs match the canonical content roster', () => {
  for (const [family, rows] of [['enemy', contentBundle.enemies], ['companion', contentBundle.companions], ['speaker', contentBundle.speakers]]) {
    assert.deepEqual(Object.keys(catalog.sprites).filter(id => catalog.sprites[id].family === family).sort(), rows.map(r => r.id).filter(id => !CODEX_IDS.includes(id)).sort(), family);
  }
});

test('authored settings retain four layers while option C renders three without foreground framing', () => {
  // The catalog still carries the 12 retired legacy-dungeon plates (BS/HM/FC-ENV-nn); the art cleanup removes them.
  const retired = Object.keys(catalog.scenes).filter(id => /^(BS|HM|FC)-ENV-\d+$/.test(id));
  assert.equal(retired.length, 12);
  const ids = [...ENVIRONMENTS.flatMap(r => r.scenes).map(s => s.id), ...retired].sort();
  assert.deepEqual(Object.keys(catalog.scenes).sort(), ids);
  assert.equal(ids.length, 32);
  assert.equal(Object.keys(catalog.sceneLayers).length, 69);
  for (const id of ids) {
    const scene = catalog.scenes[id];
    for (const [device, layout] of Object.entries(scene.devices)) {
      assert.equal(layout.layers.length, 4, `${id}/${device}`);
      assert.deepEqual(layout.layers.map(layer => catalog.sceneLayers[layer.id]?.kind),
        ['far', 'landmark', 'ground', 'foreground'], `${id}/${device} sections`);
      for (const tier of ['path', 'mobilePath'])
        assert.equal(new Set(layout.layers.map(layer => catalog.sceneLayers[layer.id]?.[tier])).size,
          4, `${id}/${device}/${tier} must use separate section images`);
      assert.equal(new Set(layout.layers.map(l => l.depth)).size, 4);
      for (const layer of layout.layers) {
        const art = catalog.sceneLayers[layer.id];
        assert(art, layer.id);
        for (const key of ['path', 'mobilePath']) assert(catalog.hashes[art[key].split('/').pop()]);
        for (const key of ['x','y','width','height','depth']) assert(Number.isFinite(layer[key]));
      }
    }
    assert.notDeepEqual(scene.devices.desktop.layers, scene.devices.phone.layers);
    assert.match(combatBackdropHtml({}, id), new RegExp(`data-scene="${id}"`));
    const rendered = alternativeBackdropHtml(id);
    assert.equal((rendered.match(/class="alternative-scene-layer"/g) || []).length, 3);
    const foreground = scene.devices.desktop.layers.find(layer => catalog.sceneLayers[layer.id].kind === 'foreground');
    assert(!rendered.includes(`data-layer="${foreground.id}"`), 'side-tree foreground must be omitted');
  }
  assert.equal(alternativeBackdropHtml('not-a-scene'), null);
  assert.throws(() => combatBackdropHtml({}, 'not-a-scene'), /Unknown combat preview/);
});

test('phone first paint uses the full scene art and the phone hand fade before fitting', () => {
  const previous = globalThis.document;
  globalThis.document = { documentElement: { dataset: { layout: 'narrow' } } };
  try {
    for (const id of Object.keys(catalog.scenes)) {
      const html = alternativeBackdropHtml(id);
      const paths = [...html.matchAll(/assets-display\/(?:alternative|shared)\/[A-Za-z0-9-]+\.webp/g)].map(m => m[0]);
      assert.equal(paths.length, 4); // Three scene layers and the hand fade.
      const scene = paths.filter(p => /assets-display\/alternative\/scene-/.test(p));
      assert.equal(scene.length, 3, id);
      assert(scene.every(p => !p.endsWith('-mobile.webp')), `${id}: phone scene layers use the full art`);
      assert(paths.filter(p => !scene.includes(p)).every(p => p.endsWith('-mobile.webp')), `${id}: the hand fade stays the phone export`);
    }
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

test('smaller exports preserve the original crop registration and scene resolution budget',()=>{
  for(const sprite of Object.values(catalog.sprites)) {
    const bytes=readFileSync(artPath(sprite.path));
    const {width,height}=webpDimensions(bytes);
    assert.deepEqual([width,height],sprite.size,sprite.name);
    assert(Math.max(width,height)<=256,sprite.name);
    assert(width<=sprite.sourceSize[0] && height<=sprite.sourceSize[1],sprite.name);
    sprite.bounds.forEach((value,index)=>assert(Math.abs(value/sprite.size[index%2]
      -sprite.sourceBounds[index]/sprite.sourceSize[index%2])<1e-12,`${sprite.name}: crop registration`));
  }
  for(const [id,path] of Object.entries(catalog.layers)) {
    const {width,height}=webpDimensions(readFileSync(artPath(path)));
    assert.deepEqual([width,height],catalog.layerSizes[id],id);
    assert(width<=256 && height<=256,id);
  }
  for(const [id,art] of Object.entries(catalog.sceneLayers)) {
    const desktop=webpDimensions(readFileSync(artPath(art.path)));
    const phone=webpDimensions(readFileSync(artPath(art.mobilePath)));
    assert.deepEqual([desktop.width,desktop.height],art.size,id);
    assert.deepEqual([phone.width,phone.height],art.mobileSize || art.size,id);
    assert(desktop.width<=1280 && desktop.height<=720,id);
    assert(phone.width<=256 && phone.height<=256,id);
    const source=catalog.sources['scene-'+id];
    assert(desktop.width<=source.size[0] && desktop.height<=source.size[1],id);
  }
  for(const art of Object.values(catalog.sprites)) {
    assert.equal(catalog.hashes[art.path.split('/').pop()],catalog.hashes[art.mobilePath.split('/').pop()]);
  }
});

test('portable alternative exports share duplicate bytes and reject a corrupt source', () => {
  const bundle = readFileSync(new URL('../tools/bundle.mjs', import.meta.url), 'utf8');
  const code = bundle.slice(bundle.indexOf("const alternativeId ="), bundle.indexOf("const ASSET_PACKS_ID ="));
  const bytes = Buffer.from('fixture webp bytes');
  const hash = createHash('sha256').update(bytes).digest('hex');
  const fixture = { hashes: { 'actor.webp': hash, 'actor-mobile.webp': hash } };
  const build = data => {
    const sources = new Map([
      ['src/ui/alternativeArt.js', '/* ALTERNATIVE_ART_START */\n/* ALTERNATIVE_ART_END */'],
      ['src/ui/alternativeArtCatalog.js', `export const alternativeArtCatalog = ${JSON.stringify(fixture)};`],
    ]);
    // This isolated catalog has two aliases and no separate Score frames.
    runInNewContext(code, { ScoreSpriteFiles: () => [], EXTERNAL_ART: false, sources, ROOT: '.', createHash,
      resolve: (...parts) => parts.join('/'), artPath: value => value, readFileSync: () => data,
      fail: message => { throw new Error(message); } });
    return sources.get('src/ui/alternativeArt.js');
  };
  const rendered = build(bytes);
  assert.equal((rendered.match(/data:image\/webp;base64,/g) || []).length, 1);
  const map = runInNewContext(rendered + '\nalternativeArtMap;');
  assert.equal(map['assets-display/alternative/actor.webp'], map['assets-display/alternative/actor-mobile.webp']);
  assert.equal(Buffer.from(map['assets-display/alternative/actor.webp'].split(',')[1], 'base64').toString(), bytes.toString());
  assert.throws(() => build(Buffer.from('corrupt')), /Alternative art changed/);
});

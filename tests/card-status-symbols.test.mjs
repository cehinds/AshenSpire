import assert from 'node:assert/strict';
import test from 'node:test';
import { balance } from '../src/content/balance.js';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
    resolveGameProfile,
} from '../src/model/gameProfile.js';
import { playingCardDefinition } from '../src/model/playingCard.js';
import { createRunState } from '../src/model/state.js';
import { proceduralDefinitionArt } from '../src/ui/cardArtComposition.js';
import { cardArtLayersHtml } from '../src/ui/cardArtLayers.js';
import { StatusSymbolAssets, StatusTreatmentAssets } from '../src/ui/cardStatusSymbols.js';
import { proceduralCardArt } from '../src/ui/proceduralCardArt.js';

const charge = 'status:starstoneCharge';
const vulnerable = 'status:vulnerable';
const defaults = {
    [charge]: 'mineral.pebble',
    [vulnerable]: 'symbol.broken-sword',
};

function render(registries, type, tags, rank = 3)
{
    return proceduralCardArt({
        type,
        tags: ['camp:physical', ...tags],
        rank,
    }, { registries });
}

function registries(symbols = defaults, treatments = {})
{
    const cardArt = {
        ...balance.cardArt,
        statusSymbols: { ...symbols },
        statusTreatments: treatments,
    };
    return {
        balance: { cardArt },
        statuses: new Map([
            ['starstoneCharge', { id: 'starstoneCharge' }],
            ['vulnerable', { id: 'vulnerable' }],
        ]),
    };
}

const byId = (art, id) => art.componentArt.sprites.find((sprite) => sprite.id === id);

test('configured status objects obey Skill effect priority and draw once', () =>
{
    const catalog = registries();
    const skill = render(catalog, 'skill', ['main:effect:heal', 'secondary:' + charge]);
    assert.equal(byId(skill, 'object').assetId, defaults[charge]);
    assert.equal(skill.componentArt.sprites.filter((sprite) => sprite.assetId === defaults[charge])
        .length, 1);
    assert.ok(byId(skill, 'rank-aura'));
    assert.equal(byId(skill, 'status-starstoneCharge-mark'), undefined);
    const paired = render(catalog, 'skill', ['secondary:' + charge, vulnerable]);
    assert.equal(byId(paired, 'object').assetId, defaults[charge]);
    assert.equal(byId(paired, 'status-vulnerable-mark').assetId, defaults[vulnerable]);
    assert.equal(byId(paired, 'status-starstoneCharge-mark'), undefined);
    const healed = render(catalog, 'skill', ['secondary:effect:heal', charge]);
    assert.notEqual(byId(healed, 'object').assetId, defaults[charge]);
    assert.equal(byId(healed, 'status-starstoneCharge-mark').assetId, defaults[charge]);
    const mixed = render(catalog, 'skill', [
        'secondary:' + charge,
        'main:buff:wisdom',
        'element:fire',
        'element:frost',
        vulnerable,
    ]);
    assert.equal(byId(mixed, 'object').assetId, defaults[charge]);
    assert.ok(mixed.visualCues.includes(charge));
    assert.ok(mixed.visualCues.length <= mixed.componentArt.maxVisibleTags);
});

test('three layers form one status identity on both the Skill object and the stance mark', () =>
{
    const treatment = {
        back: { assetId: 'I.effect.0', scale: 1.2, opacity: 0.7, blendMode: 'screen' },
        focal: { assetId: 'Z.effect.0', scale: 0.65, rotation: 30, filter: 'hue-rotate(30deg)' },
        front: { assetId: 'cue.astralArmor.mark', x: 0.12, y: -0.08, opacity: 0.8 },
    };
    const catalog = registries(defaults, { [charge]: treatment });
    for (const type of ['skill', 'counter'])
    {
        const art = render(catalog, type, [charge], 5);
        const primary = type === 'skill';
        const focalId = primary ? 'object' : 'status-starstoneCharge-mark';
        const backId = primary ? 'status-starstoneCharge-back-aura' : 'status-starstoneCharge-back';
        const focal = byId(art, focalId);
        const back = byId(art, backId);
        const front = byId(art, 'status-starstoneCharge-front');
        assert.ok(back.zIndex < focal.zIndex && focal.zIndex < front.zIndex);
        assert.equal(back.assetId, treatment.back.assetId);
        assert.equal(focal.path, StatusTreatmentAssets[treatment.focal.assetId].path);
        assert.equal(front.assetId, treatment.front.assetId);
        assert.equal(art.componentArt.sprites.some((s) => s.assetId === defaults[charge]), false);
        assert.ok(focal.css.filter.includes(treatment.focal.filter));
        assert.equal(back.css.mixBlendMode, treatment.back.blendMode);
        assert.equal(focal.transform.rotation, 30);
        assert.ok(front.transform.x > focal.transform.x && front.transform.y < focal.transform.y);
        assert.ok(back.transform.width > focal.transform.width);
        assert.equal(art.visualCues.filter((tag) => tag === charge).length, 1);
        assert.ok(art.visualCues.length <= art.componentArt.maxVisibleTags);
        if (!primary)
        {
            assert.ok(byId(art, 'secondaryObject').zIndex < back.zIndex);
        }
        const firstRank = render(catalog, type, [charge], 1);
        assert.equal(byId(firstRank, focal.id).css.opacity, focal.css.opacity);
        assert.ok(+byId(firstRank, back.id).css.opacity < +back.css.opacity);
        assert.ok(+byId(firstRank, front.id).css.opacity < +front.css.opacity);
        assert.match(cardArtLayersHtml(art), /data-art-layer="status-starstoneCharge-front"/);
    }
});

test('treatments stay independent across statuses and refresh after Studio edits', () =>
{
    const config = {
        [charge]: { focal: { assetId: 'symbol.orb' } },
        [vulnerable]: { focal: { assetId: 'symbol.orb' }, front: { assetId: 'cue.weak.mark' } },
    };
    const catalog = registries(defaults, config);
    const tags = ['secondary:' + charge, vulnerable];
    const before = render(catalog, 'skill', tags);
    assert.equal(byId(before, 'object').assetId, byId(before, 'status-vulnerable-mark').assetId);
    assert.equal(byId(before, 'status-vulnerable-front').assetId, 'cue.weak.mark');
    config[vulnerable].front.assetId = 'cue.bleed.mark';
    const edited = render(catalog, 'skill', tags);
    assert.notStrictEqual(edited, before);
    assert.equal(byId(edited, 'status-vulnerable-front').assetId, 'cue.bleed.mark');
    assert.equal(byId(before, 'status-vulnerable-front').assetId, 'cue.weak.mark');
});

test('invalid art and CSS fall back and older single-asset assignments still draw', () =>
{
    const catalog = registries(defaults, {
        [charge]: {
            back: { assetId: 'background.5' },
            focal: { assetId: 'unknown.image', filter: 'brightness(2);display:none' },
            front: { assetId: 'cue.weak.mark', filter: 'url(external)', blendMode: 'invalid' },
        },
    });
    const invalid = render(catalog, 'skill', [charge]);
    assert.equal(byId(invalid, 'status-starstoneCharge-back-aura'), undefined);
    assert.equal(byId(invalid, 'object').assetId, defaults[charge]);
    assert.doesNotMatch(byId(invalid, 'object').css.filter, /display|brightness/);
    const front = byId(invalid, 'status-starstoneCharge-front');
    assert.equal(front.css.filter, undefined);
    assert.equal(front.css.mixBlendMode, 'normal');
    delete catalog.balance.cardArt.statusTreatments;
    const older = render(catalog, 'skill', [charge]);
    assert.equal(byId(older, 'object').assetId, defaults[charge]);
    assert.equal(byId(older, 'status-starstoneCharge-front'), undefined);
});

test('status marks use distinct layout slots and preserve the Counter and its background', () =>
{
    const catalog = registries();
    const bare = render(catalog, 'counter', []);
    const art = render(catalog, 'counter', [charge, vulnerable, 'fx:guard']);
    const chargeMark = byId(art, 'status-starstoneCharge-mark');
    const exposedMark = byId(art, 'status-vulnerable-mark');
    assert.equal(chargeMark.assetId, defaults[charge]);
    assert.equal(exposedMark.assetId, defaults[vulnerable]);
    const position = (mark) => [mark.transform.x, mark.transform.y];
    assert.notDeepEqual(position(chargeMark), position(exposedMark));
    assert.ok(chargeMark.zIndex > byId(art, 'secondaryObject').zIndex);
    assert.ok(art.visualCues.length <= art.componentArt.maxVisibleTags);
    assert.deepEqual(byId(art, 'object'), byId(bare, 'object'));
    assert.deepEqual(byId(art, 'secondaryObject'), byId(bare, 'secondaryObject'));
    assert.deepEqual(art.componentArt.backgroundColor, bare.componentArt.backgroundColor);
    assert.match(cardArtLayersHtml(art), /data-art-layer="status-vulnerable-mark"/);
    const higher = render(catalog, 'counter', [charge, vulnerable], 5);
    assert.equal(byId(higher, exposedMark.id).css.opacity, exposedMark.css.opacity);
    assert.equal(+exposedMark.css.opacity, catalog.balance.cardArt.statusSymbolLayout.opacity);
    assert.equal(exposedMark.css.filter, catalog.balance.cardArt.statusSymbolLayout.filter);
});

test('status symbols follow edits, asset validity and the active status registry', () =>
{
    const catalog = registries();
    const config = catalog.balance.cardArt;
    const before = render(catalog, 'attack', [charge]);
    config.statusSymbols[charge] = 'symbol.orb';
    const edited = render(catalog, 'attack', [charge]);
    assert.notStrictEqual(edited, before);
    const updated = byId(edited, 'status-starstoneCharge-mark');
    assert.equal(updated.path, StatusSymbolAssets['symbol.orb'].path);
    config.statusSymbols[charge] = 'background.5';
    const invalid = render(catalog, 'attack', [charge]);
    assert.equal(byId(invalid, 'status-starstoneCharge-mark').assetId, 'cue.prepared.mark');
    catalog.statuses.delete('starstoneCharge');
    config.statusSymbols[charge] = defaults[charge];
    assert.deepEqual(render(catalog, 'attack', [charge]).statuses, []);
});

test('projected native cards draw assigned icons for applied statuses and effective buildup', () =>
{
    const profile = resolveGameProfile({
        formatVersion: 1,
        core: 'ashen.core@2.0.0',
        modules: {},
    });
    const active = createRegistries(applyGameProfileToContent(contentBundle, profile));
    const catalog = bindGameProfileRegistries(active, profile);
    const run = createRunState({ registries: catalog, classId: 'reaver', seed: 4 });
    const settings = { ...catalog, balance: { ...catalog.balance, ...registries().balance } };
    const attacks = catalog.cards.all()
        .filter((row) => row.type === 'attack')
        .map((row) => playingCardDefinition(catalog, { cardId: row.id }, { rules: run }));
    for (const [op, tag] of [['applyStatus', charge], ['buildup', vulnerable]])
    {
        const status = tag.slice('status:'.length);
        const applies = (effect) => effect.op === op && effect.status === status;
        const card = attacks.find((row) => Array.isArray(row.cardTags)
            && !row.cardTags.includes(tag)
            && row.effects?.some(applies));
        assert.ok(card, `Expected a projected attack with ${op} for ${status}`);
        const ref = { cardId: card.id };
        const art = proceduralDefinitionArt(card, { ref, registries: settings });
        const mark = byId(art, `status-${status}-mark`);
        assert.equal(mark.assetId, defaults[tag]);
        assert.ok(byId(art, 'object'));
    }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import {
    resolveGameProfile,
    applyGameProfileToContent,
    bindGameProfileRegistries,
} from '../src/model/gameProfile.js';
import { playingCardDefinition, playingCardModel } from '../src/model/playingCard.js';
import { cardBonusTags } from '../src/model/cardBonusTags.js';
import { cardFaceLines } from '../src/model/cardFaceText.js';
import { applyCombatExpansionCard } from '../src/content/combatExpansionCards.js';
import { cardSideTags, cardTagRailHtml } from '../src/ui/components/cardTagSymbols.js';
import { renderCard } from '../src/ui/components/card.js';
import { withKitDom } from './helpers/dom.mjs';
import { fixCoreMechanics } from '../src/content/generated/fixCoreMechanics.js';
import { legacyRules } from './legacyHitRules.mjs';
import { stanceEntryBonuses } from '../src/model/stanceRules.js';
import { FixCoreFactorRules } from './helpers/mech-a.mjs';
import { POISE_ON_MODULES } from './helpers/poise-on.mjs';

const profile = resolveGameProfile({
    formatVersion: 1,
    core: 'ashen.core@2.0.0',
    modules: { ...POISE_ON_MODULES },
});
const core = bindGameProfileRegistries(
    createRegistries(applyGameProfileToContent(contentBundle, profile)),
    profile,
);
const legacy = createRegistries(contentBundle);
const definition = id => playingCardDefinition(core, { cardId: id });
const text = lines => lines?.map(line => line.html.replace(/<[^>]+>/g, '')).join(' | ');
// A fight created before the 2026-11-14 ruling snapshots rules without `accuracy.hitRoll`: it still grants and prints the stance-entry Precision.
const oldFight = { fixCoreRules: legacyRules(fixCoreMechanics) };
const faceWith = (def, tags, preview = null, reg = core, rules = null) =>
    cardFaceLines(def, preview, reg, rules, {
        representedEffects: tags.flatMap(tag => tag.representedEffects || []),
        representedEntry: tags.flatMap(tag => tag.representedEntry || []),
        representedRules: tags.flatMap(tag => tag.representedRules || []),
        entryLabel: 'On stance change',
    });

test('automatic Precision has an honest static formula, exact live count and complete rule tooltip', () =>
{
    const def = definition('core.strike');
    const [staticTag] = cardBonusTags(def, null, core, oldFight);
    assert.equal(staticTag.count, 1);
    assert.equal(staticTag.countFormula, undefined); // Rule: the entry grant is exactly 1 stack, no stat-mix formula (owner, 2026-10-31)
    assert.match(staticTag.blurb, /On changing stance, gain 1 Precision/);
    assert.match(staticTag.blurb, /Repeating the same stance grants none/);
    assert.match(staticTag.blurb, /Loses 3 stacks at the start of your turn/); // Rule: Precision decays per turn; badge text is the statuses.json tooltip
    const [live] = cardBonusTags(def, { entryPrecision: 8 }, core, oldFight);
    assert.equal(live.count, 8);
    assert.equal(live.countFormula, undefined);
    assert.match(cardTagRailHtml([staticTag]), /aria-label="Precision 1"/);
    assert.match(cardTagRailHtml([live]), /Precision 8/);
    assert.doesNotMatch(
        text(faceWith(def, [live], { entryPrecision: 8 }, core, oldFight)),
        /Precision|Entry/,
    );
});

test('Core Evade retains its short body and one unquantified keyword tag', () =>
{
    const def = definition('core.evade');
    const [tag] = cardBonusTags(def, null, core);
    assert.equal(tag.count, undefined);
    assert.equal(tag.countFormula, undefined);
    assert.match(tag.blurb, /Gain 1 Evade/);
    assert.match(tag.blurb, /The next attack against you misses\./);
    assert.doesNotMatch(tag.blurb, /fixed Evasion/);
    assert.doesNotMatch(tag.blurb, /Evasion/);
    assert.doesNotMatch(tag.blurb, /On changing stance/);
    assert.deepEqual(tag.representedEffects, []);
    assert.equal(
        text(faceWith(def, [tag])),
        'Gain 1 Evade. | Wither 3 | +1 SP each time you play this card this fight (max +3)',
        'the shared face supplies the whole compact body',
    );
    const preview = { values: [{ op: 'applyStatus', status: 'evade', value: 7 }] };
    assert.match(cardBonusTags(def, preview, core)[0].blurb, /Gain 7 Evade/);
});

test('conditional, timed and targeted applications keep their body semantics', () =>
{
    for (
        const extra of [
            { if: { p: 'hasStatus', of: 'self', status: 'prepared' } },
            { duration: 2 },
            { chance: 50 },
            { target: 'ally' },
        ]
    )
    {
        const def = {
            type: 'skill',
            effects: [{
                op: 'applyStatus',
                target: 'self',
                status: 'precision',
                stacks: 2,
                ...extra,
            }],
        };
        assert.deepEqual(cardBonusTags(def, null, legacy), []);
        const copy = text(faceWith(def, [], null, legacy));
        assert.match(copy, /Precision/);
        if (extra.if)
        {
            assert.match(copy, /Prepared:/);
        }
        if (extra.duration)
        {
            assert.match(copy, /2 turns/);
        }
        if (extra.chance)
        {
            assert.match(copy, /50% chance/);
        }
        if (extra.target === 'ally')
        {
            assert.match(copy, /an ally/);
        }
    }
});

test('distinct automatic and authored Precision applications are not added into a false count', () =>
{
    const def = {
        ...definition('core.strike'),
        effects: [{ op: 'applyStatus', target: 'self', status: 'precision', stacks: 2 }],
    };
    const [tag] = cardBonusTags(def, { entryPrecision: 8 }, core, oldFight);
    assert.equal(tag.count, undefined);
    assert.deepEqual(tag.representedEffects, []);
    assert.match(tag.blurb, /Gain 2 Precision/);
    assert.match(tag.blurb, /On changing stance, gain 8 Precision/);
    assert.match(
        text(faceWith(def, [tag], { entryPrecision: 8 }, core, oldFight)),
        /\+2 Precision/,
    ); // Rule: a self Precision grant prints "+N Precision" (owner, 2026-10-31)
});

test('a conditional Core Evade application does not promise a second automatic grant', () =>
{
    const def = definition('core.evade');
    const conditional = {
        ...def,
        effects: def.effects.map(effect => ({
            ...effect,
            stacks: 2,
            if: { p: 'hasStatus', of: 'self', status: 'prepared' },
        })),
    };
    const [tag] = cardBonusTags(conditional, null, core);
    assert.equal(tag.count, undefined);
    assert.match(tag.blurb, /only if this card has not already applied Evade/);
    assert.match(text(faceWith(conditional, [tag])), /Prepared:/);
    assert.deepEqual(tag.representedEffects, []);
});

test('uncertain effects and active Power prose still use the full authored fallback', () =>
{
    const def = {
        type: 'skill',
        effects: [
            { op: 'unknownOp', target: 'self' },
            { op: 'applyStatus', target: 'self', status: 'evade', stacks: 1 },
        ],
    };
    assert.equal(faceWith(def, cardBonusTags(def, null, legacy), null, legacy), null);
    assert.equal(faceWith({ ...def, type: 'power' }, [], null, legacy), null);
    const persistent = {
        type: 'skill',
        effects: [{
            op: 'applyStatus',
            target: 'self',
            status: 'precision',
            stacks: 2,
            tags: ['persistent'],
        }],
    };
    assert.deepEqual(cardBonusTags(persistent, null, legacy), []);
    assert.equal(
        faceWith(persistent, [], null, legacy),
        null,
        'unmodelled authored grant qualifiers are not discarded',
    );
});

test('automatic benefit tags displace secondary identities when the rail is full', () =>
{
    const def = definition('core.strike');
    const tags = cardSideTags(
        {
            tags: ['physical', 'fire', 'cold', 'arcane', 'holy'].map(id => ({
                id: id === 'physical' ? 'camp:physical' : 'damage:' + id,
                label: id,
            })),
        },
        def,
        core,
        null,
        oldFight,
    );
    assert.equal(tags.length, 5);
    assert.equal(tags[0].id, 'camp:physical');
    assert.ok(tags.some(tag => tag.id === 'status:precision'));
    assert.doesNotMatch(
        text(faceWith(def, tags, null, core, oldFight)),
        /On stance change|Precision|Entry/,
    );
});

test('generic v2 protection uses amount tags while configured Core does not promise those grants', () =>
{
    const generic = {
        type: 'skill',
        defenseRulesVersion: 2,
        cardTags: ['camp:physical', 'maneuver:defend', 'range:melee'],
        effects: [{ op: 'block', amount: 10 }],
    };
    const tags = cardBonusTags(generic, null, legacy);
    assert.deepEqual(tags.map(tag => [tag.id, tag.count]), [['effect:block', 3]]);
    for (const tag of tags)
    {
        assert.match(tag.blurb, /On changing stance, gain .*Repeating the same stance grants none/);
    }
    assert.match(text(faceWith(generic, tags, null, legacy)), /10 Block/);
    assert.doesNotMatch(text(faceWith(generic, tags, null, legacy)), /On stance change|Entry/);
    const magicalMove = {
        ...generic,
        type: undefined,
        cardTags: ['camp:spell', 'maneuver:defend', 'school:frost', 'range:melee'],
    };
    assert.deepEqual(cardBonusTags(magicalMove, null, legacy).map(tag => [tag.id, tag.count]), [
        ['effect:block', 2],
        ['effect:barrier', 5],
    ]);
    assert.deepEqual(
        cardBonusTags(generic, null, core),
        [],
        'configured Core has no automatic Block/Barrier grant',
    );
});

test('hand, reward and complete printed faces show the short Evade grant with a keyword tag', () =>
{
    withKitDom(({ document }) =>
    {
        const proto = Object.getPrototypeOf(document.body),
            original = Object.getOwnPropertyDescriptor(proto, 'innerHTML');
        const markup = new WeakMap();
        Object.defineProperty(proto, 'innerHTML', {
            configurable: true,
            get()
            {
                return original.get.call(this);
            },
            set(value)
            {
                markup.set(this, value);
                original.set.call(this, value);
            },
        });
        for (
            const opts of [
                { surface: 'combat', faceLineLimit: 3 },
                { surface: 'reward' },
                { level: 'inspect', inspection: false },
            ]
        )
        {
            for (const id of ['core.strike', 'core.evade'])
            {
                const card = renderCard(core, { cardId: id }, opts), html = markup.get(card);
                const body = html.replace(/(?:aria-label|aria-description|data-tip)="[^"]*"/g, '');
                assert.doesNotMatch(body, /Entry:|stat mix|Gain Evade/);
                if (id === 'core.strike')
                {
                    assert.doesNotMatch(
                        html,
                        /aria-label="Precision/,
                        'the hit roll is off: no stance-entry Precision chip',
                    );
                }
                else
                {
                    assert.match(html, /aria-label="Evade"/);
                }
                if (id === 'core.evade')
                {
                    assert.match(body.replace(/<[^>]*>/g, ''), /Gain 1 Evade\./);
                }
            }
        }
    });
});

test('movement faces state direction, band count and selected target without inventing attack effects', () =>
{
    for (const target of ['enemy', 'pendingAttacker'])
    {
        for (const bands of [-1, 1])
        {
            const def = { type: 'skill', effects: [{ op: 'moveEngagement', target, bands }] };
            const copy = text(cardFaceLines(def, null, legacy, null, { stanceEntry: false }));
            // Owner 2026-11-18: a push on a foe inflicts Retreat, and the face says so.
            assert.equal(
                copy,
                bands > 0 && target === 'enemy'
                    ? 'Inflict Retreat'
                    : `${bands < 0 ? 'Close' : 'Retreat'} 1 band ${
                        bands < 0 ? 'toward' : 'away from'
                    } ${target === 'enemy' ? 'target' : 'attacker'}`,
            );
            assert.doesNotMatch(copy, /damage|Precision|Evade/);
        }
    }
    const conditional = {
        type: 'skill',
        effects: [{
            op: 'moveEngagement',
            target: 'pendingAttacker',
            bands: 1,
            if: { p: 'hasStatus', of: 'self', status: 'prepared' },
        }],
    };
    assert.match(
        text(cardFaceLines(conditional, null, legacy)),
        /Prepared: Retreat 1 band away from attacker/,
    );
    for (const extra of [{ target: 'allEnemies' }, { bands: -2 }, { duration: 2 }])
    {
        assert.equal(
            cardFaceLines(
                {
                    type: 'skill',
                    effects: [{ op: 'moveEngagement', target: 'enemy', bands: -1, ...extra }],
                },
                null,
                legacy,
            ),
            null,
        );
    }
});

test('a visible Core Smash tag explains the standard matchup without repeating it on printed faces', () =>
{
    // Owner 2026-11-28 ships the Smash multipliers neutral; this fixture sets them for the sentence.
    const smashRules = FixCoreFactorRules(fixCoreMechanics, 'smashVsDefensive');
    const smashCore = { ...core, fixCoreRules: smashRules };
    const rule = /Against Defend: 1\.5× damage\. Against Prepared: 1\.25× damage/;
    const def = definition('core.reaverSpecial');
    const tags = cardSideTags(playingCardModel(smashCore, { cardId: def.id }), def, smashCore);
    const smash = tags.find(tag => tag.id === 'maneuver:smash');
    assert.match(smash.blurb, rule);
    assert.match(smash.blurb, /It breaks Poise for half of the total/);
    assert.match(cardTagRailHtml([smash]), /tabindex="0".*data-tip="Smash/);
    const printed = faceWith(def, tags, null, smashCore);
    assert.deepEqual(printed.map(line => line.kind), ['damage', 'damage']);
    assert.doesNotMatch(text(printed), /Defend|Prepared|Poise|Precision/);
    const headless = text(cardFaceLines(def, null, smashCore));
    // Without a represented tag the complete headless face keeps the rule.
    assert.match(headless, rule);
    assert.ok(
        !cardSideTags(
            playingCardModel(core, { cardId: 'core.strike' }),
            definition('core.strike'),
            core,
        ).some(tag => tag.id === 'maneuver:smash'),
    );
    assert.ok(
        !cardSideTags(playingCardModel(core, { cardId: def.id }), def, legacy).some(tag =>
            tag.id === 'maneuver:smash'
        ),
    );
});

test('visible status tags carry definitions while the face keeps authored grants and conditions', () =>
{
    for (
        const [id, status] of [
            ['stoneskin', 'stoneskin'],
            ['entomb', 'entombed'],
            ['shieldwall', 'bulwarkEcho'],
        ]
    )
    {
        const def = applyCombatExpansionCard(legacy.cards.get(id));
        const tags = cardSideTags({ tags: [] }, def, legacy);
        const tag = tags.find(tag => tag.id === `status:${status}`);
        const explanation = legacy.statuses.get(status).tooltip.replace(/\.$/, '');
        assert.ok(tag?.representedRules.includes(`status:${status}`), id);
        assert.ok(cardTagRailHtml(tags).includes(`data-tag-id="status:${status}"`), id);
        assert.ok(tag.blurb.includes(explanation), id);
        const full = text(faceWith(def, [], null, legacy));
        const compact = text(faceWith(def, tags, null, legacy));
        assert.ok(full.includes(explanation), `${id}: default reading keeps the definition`);
        assert.ok(!compact.includes(explanation), `${id}: printed face delegates the definition`);
        assert.ok(compact.includes(legacy.statuses.get(status).name), `${id}: the grant stays`);
        assert.match(compact, /\d/, `${id}: the grant quantity stays`);
        if (id === 'shieldwall')
        {
            assert.match(compact, /If you are in bulwark:/, 'the condition remains on the face');
        }
        if (id === 'entomb')
        {
            assert.match(compact, /damage/, 'damage remains on the face');
        }
        assert.ok(
            text(cardFaceLines(def, null, legacy)).includes(explanation),
            'headless text remains complete',
        );
    }
});

test('crowded or unknown status tags never remove a definition from printed rules', () =>
{
    const def = {
        ...legacy.cards.get('stoneskin'),
        effects: [
            { op: 'damage', target: 'enemy', amount: 1 },
            ...legacy.cards.get('stoneskin').effects,
        ],
    };
    const model = {
        tags: ['fire', 'cold', 'arcane', 'holy', 'blunt'].map(id => ({
            id: `damage:${id}`,
            label: id,
        })),
    };
    const tags = cardSideTags(model, def, legacy);
    assert.equal(tags.length, 5);
    assert.equal((cardTagRailHtml(tags).match(/data-tag-id=/g) || []).length, tags.length);
    assert.ok(!tags.some(tag => tag.id === 'status:stoneskin'));
    assert.match(text(faceWith(def, tags, null, legacy)), /Block is not removed/);
    const unknown = cardSideTags(
        { tags: [{ id: 'status:not-authored', label: 'Unknown' }] },
        { type: 'skill', effects: [] },
        legacy,
    );
    assert.ok(!unknown.some(tag => tag.representedRules?.includes('status:not-authored')));
});

test('delegating a status definition preserves target, duration, chance and conditional timing', () =>
{
    const def = {
        type: 'skill',
        effects: [{
            op: 'applyStatus',
            target: 'ally',
            status: 'stoneskin',
            stacks: 2,
            duration: 2,
            chance: 50,
            if: {
                p: 'all',
                preds: [{ p: 'hasStatus', of: 'self', status: 'prepared', snapshot: 'beforePlay' }],
            },
        }],
    };
    const tags = cardSideTags({ tags: [] }, def, legacy);
    const copy = text(faceWith(def, tags, null, legacy));
    assert.match(copy, /Prepared/);
    assert.match(copy, /before this card/);
    assert.match(copy, /Diamond Skin 2/);
    assert.match(copy, /2 turns/);
    assert.match(copy, /an ally/);
    assert.match(copy, /50% chance/);
    assert.doesNotMatch(copy, /Block is not removed/);
});

// Owner, 2026-11-14: with the hit roll off Precision does nothing, so no card face or chip promises an entry grant of it.
test('with the hit roll off, a card prints no Entry Precision line and no Precision chip', () =>
{
    const def = definition('core.strike');
    assert.deepEqual(
        cardBonusTags(def, null, core).filter(tag => tag.id === 'status:precision'),
        [],
    );
    assert.doesNotMatch(text(faceWith(def, cardBonusTags(def, null, core))), /Precision/);
    assert.equal(
        stanceEntryBonuses(def, { registries: core, ...oldFight, combatExpansionVersion: 2 })
            .precision,
        1,
        'a fight whose rules lack hitRoll keeps its grant',
    );
});

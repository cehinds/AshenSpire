// tests/tree-equivalence.test.mjs — the tree phase's feel-neutrality proof
// (docs/plan-progression-and-property-system.md, the tree phase).
//
// THE CLAIM: folding three tag systems into one tree changed no answer any
// reader gets. Three fixtures under tests/fixtures/*-pre-tree.json were
// recorded on `dev` at 0.7.1.104, BEFORE the fold, from the three systems as
// they were: the flat tag registry (tags/tagDomains/tagFamilyDomains), the
// property rules resolved with their numbers, and the framework's property
// rows and relations. Everything the tree now DERIVES is compared against
// them, row for row.
//
// WHY THREE FIXTURES AND NOT A DIFF: the derived modules gained rows on
// purpose (nine framework roots became tag domains, 61 framework nodes became
// registered tags, 435 kind rows, fourteen family pairings) so a byte diff is
// red by design. What must not have moved is every row that existed — and
// this says exactly which rows those are.
//
// Later authored changes are asserted explicitly against the historical
// capture, with the commit that introduced each change.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

import { contentBundle } from '../src/content/index.js';
import { PROPERTY_RULES } from '../src/content/propertyRules.js';
import { properties as frameworkProperties } from '../src/framework/data/properties.js';
import { relations as frameworkRelations } from '../src/framework/data/relations.js';
import { TAGS, TAG_DOMAINS, TAG_FAMILY_DOMAINS } from '../src/content/tags.js';
import { createRegistries, objectKinds } from '../src/model/registries.js';
import {
    resolveVariable,
    nodeTree,
    nodeTokens,
    cardKind,
    CARD_TYPE_KIND,
} from '../src/model/tree.js';
import { relicTokens } from '../src/model/validate.js';
import { relicPropertyRules } from '../src/model/registries.js';
import { cardPropertyInstances } from '../src/framework/importer.js';
import { NODE_RELATIONS, NODE_VISIBILITIES, NODE_DOMAINS } from '../src/model/schemas.js';
import {
    RELATION_KINDS,
    PROPERTY_VISIBILITIES,
    PROPERTY_DOMAINS,
} from '../src/framework/schema.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const fixture = (name) => JSON.parse(readFileSync(resolve(HERE, 'fixtures', name), 'utf8'));
const REG = createRegistries(contentBundle);
const oneToOneAmounts = fixture('property-rules-1to1-amounts.json').amounts;

// The historical triggers with the first effect's amount at its 1:1 number, when the rule was rescaled.
function rescaledTriggers(old)
{
    if (!Object.hasOwn(oneToOneAmounts, old.tag))
    {
        return old.triggers;
    }
    const [first, ...rest] = structuredClone(old.triggers);
    first.do[0].amount = oneToOneAmounts[old.tag];
    return [
        first,
        ...rest,
    ];
}

// The fixture is the pre-tree rules with one id re-pointed since: siphon's
// mastery gate read `skill: focus`, a name no ledger holds, and names the focus
// track `item:magic-focus` from plan phase 4a (the id is a track, not a number).
test('every property rule resolves to its historical values or an explicit authored retune', () =>
{
    const pre = fixture('property-rules-pre-tree.json');
    const now = new Map(PROPERTY_RULES.map((r) => [r.tag, r]));
    // 057fbe0905 retuned these four Strength relics and made them once per fight.
    const gainStrength = { op: 'applyStatus', target: 'owner', status: 'strength', stacks: 1 };
    const approvedRetunes = {
        vowOfVengeance: {
            triggers: [{ on: 'enemyDied', once: true, do: [gainStrength] }],
        },
        titansCinder: {
            triggers: [{ on: 'hpLost', once: true, do: [gainStrength] }],
        },
        travelersWhetstone: {
            triggers: [{ on: 'enemyStaggered', once: true, do: [gainStrength] }],
        },
        watchmansBadge: {
            triggers: [{
                on: 'playerTurnStart',
                once: true,
                if: { p: 'not', pred: { p: 'hasStatus', of: 'owner', status: 'weak' } },
                do: [gainStrength],
            }],
        },
    };
    assert.equal(pre.length, 50, 'the fixture holds the 50 rules that existed');
    for (const old of pre)
    {
        const rule = now.get(old.tag);
        assert.ok(rule, `rule '${old.tag}' is still derived`);
        for (const field of ['requires', 'excludes', 'textTemplate', 'passives', 'triggers'])
        {
            const historical = field === 'triggers'
                ? rescaledTriggers(old)
                : old[field];
            const expected = approvedRetunes[old.tag]?.[field] ?? historical;
            assert.deepEqual(
                rule[field],
                expected,
                `rule '${old.tag}'.${field} matches its historical or explicitly retuned value`,
            );
        }
    }
});

test('every framework property row and relation is derived unchanged, defaultParameters included', () =>
{
    const pre = fixture('framework-properties-pre-tree.json');
    const now = new Map(frameworkProperties.properties.map((p) => [p.id, p]));
    for (const old of pre.properties)
    {
        assert.deepEqual(
            now.get(old.id),
            old,
            `framework property '${old.id}' is derived as it was`,
        );
    }
    const key = (r) => `${r.sourcePropertyId} ${r.relation} ${r.targetPropertyId} @${r.precedence}`;
    const nowRel = new Set(frameworkRelations.relations.map(key));
    for (const old of pre.relations)
    {
        assert.ok(nowRel.has(key(old)), `relation ${key(old)} is derived`);
    }
    assert.equal(
        frameworkRelations.relations.length,
        pre.relations.length,
        'and no relation was invented',
    );
});

test('registered tags retain identity, approved tactical metadata changes are exact, and additions are named', () =>
{
    const pre = fixture('tag-registry-pre-tree.json');
    const tags = new Map(TAGS.map((t) => [t.id, t]));
    // SPEC 4.7 deliberately changes display labels and rider descriptions,
    // while preserving each damage ID, domain, colour and glyph. The historical
    // fixture stays intact; every approved changed field is named here. The
    // approved Spell presentation uses one outlined sparkle across its identities.
    // Core 2's approved Adept name changes only the Cantrip blurb; its stable
    // tag identity and all other registered metadata remain under this proof.
    const tacticalMetadata = {
        // Wave 2 (wording): British spelling for what the player reads; the ids stay item:armor, from:armor, twinnedArmor.
        'item:armor': {
            label: 'Armour',
            blurb: 'What this piece IS: the Armoury and the smith name it Armour.',
        },
        'from:armor': { label: 'Armour' },
        // Owner 2026-11-18 (ruling §18 supersedes §9 timing): one shared Focus discount applies only in Prepared.
        'item:magic-focus': {
            blurb:
                'What this piece IS: the Armoury and the smith name it Magic Focus. While in Prepared stance, an equipped Focus lowers the final Mana cost of each spell by 1 (never below 0). Only one Focus discount applies.',
        },
        'twinnedArmor': {
            label: 'Twinned Armour',
            blurb: 'What Twinned Armour does when the fight gives it its moment.',
        },
        'rank.cantrip': { blurb: 'Basic spell eligible for Magic Adept deck copies.' },
        'source:spell': { glyph: '✧' },
        'camp:spell': { glyph: '✧' },
        'maneuver:casting': { glyph: '✧' },
        'trait:persistent': {
            domain: 'trait',
            label: 'Persistent',
            color: '9FC3E8',
            glyph: '◇',
            blurb: "Granted Precision survives the end of its owner's turn.",
        },
        // 15d221435d introduced Recurring as a start-of-turn card buff.
        'trait:recurring': {
            domain: 'trait',
            label: 'Recurring',
            color: 'C9A227',
            glyph: '♻',
            blurb:
                'Buff effects on this card recur at the start of each of your turns for the rest of combat. Usually paired with Exhaust.',
        },
        dexDamage: {
            domain: 'card',
            label: 'Deft',
            color: '9FC3E8',
            glyph: '✧',
            blurb: 'Adds Dexterity to damage in addition to existing damage scaling.',
        },
        'damage:slashing': {
            blurb: 'Applies 1 Bleed on a Health hit unless the card already prints a Bleed effect.',
        },
        'damage:piercing': { blurb: 'Bypasses up to 2 Guard; bypasses melee Counter.' },
        'damage:blunt': { blurb: 'Adds 2 Poise damage once per action against each target.' },
        'damage:fire': {
            blurb: 'Applies 1 Burn on a Health hit unless the card already prints a Burn effect.',
        },
        'damage:frost': {
            label: 'Cold',
            blurb: 'Applies 1 Frost on a Health hit unless the card already prints a Frost effect.',
        },
        'damage:lightning': {
            blurb:
                'Applies 1 Weak (Sap) on a Health hit unless the card already prints a Weak effect.',
        },
        // Owner 2026-11-18 (ruling §20): Force is green, the Alteration family, not the old blue-lilac; the tag keeps its id, glyph and blurb.
        'damage:arcane': {
            label: 'Force',
            color: '9BC8BE',
            blurb: 'Strips 2 Ward once per action; bypasses melee Counter.',
        },
        'school:force': { color: '9BC8BE' },
        'damage:sacred': {
            label: 'Holy',
            blurb: 'Removes 1 hostile debuff from the attacker after a Health hit.',
        },
        'damage:decay': {
            label: 'Necrotic',
            blurb:
                'Applies Blight on a Health hit (Crimson in classic combat; Necrotic in expanded combat) unless the card already prints a Crimson Blight effect.',
        },
        // No dashes in player text (2026-11-17, chore/EventCopy): the em dash in these blurbs became a colon or full stop.
        'blade': { blurb: 'Steel and edge: direct weapon work.' },
        'starstone': { blurb: 'Astral sorcery: charges and combos.' },
        'flourish': { blurb: 'Finesse: footwork and multi-hit.' },
        'basic': { blurb: "Everybody's: on the shelf without being found." },
        'extractable': {
            blurb:
                "A smith can lift this card out of the item that lends it, and seat it in another item's mount. Strikes and defends do not carry it today.",
        },
        'bound': {
            blurb:
                'Carries its own cards. They arrive with the piece and are named in equipmentGrants.csv.',
        },
        'construct': { blurb: 'Built, not born. No blood to let.' },
    };
    // Also check approved metadata for named tactical tags added after the fixture.
    for (const [id, fields] of Object.entries(tacticalMetadata))
    {
        for (const [field, value] of Object.entries(fields))
        {
            assert.equal(tags.get(id)?.[field], value, `approved '${id}'.${field}`);
        }
    }
    for (const old of pre.tags)
    {
        const t = tags.get(old.id);
        assert.ok(t, `tag '${old.id}' is still registered`);
        for (const field of ['domain', 'label', 'color', 'glyph', 'blurb'])
        {
            assert.equal(
                t[field],
                tacticalMetadata[old.id]?.[field] ?? old[field],
                `tag '${old.id}'.${field}`,
            );
        }
    }
    // No dashes in player text (2026-11-17, chore/EventCopy): these root blurbs lost their em dash; nothing else moved.
    const approvedDomainBlurbs = {
        card:
            'What a card IS: its school, form and feel. Carried by cards, by the classes that lean on them, and by the equipment that rewrites them.',
        run: 'Run structure: what an event, an encounter or an unlock is about.',
        grantSource:
            "Where a starting card came from. The composed deck deals bound cards in this vocabulary's authored order, so adding a source is a row here rather than a code change. Nothing WEARS these. The `grant` family exists to declare them, the way `effect` declares which words a damage effect may carry.",
        property:
            "What a holder CONFERS while it is held. Each property node has exactly one entry in nodeEffects.json; the holder grants it, and it leaves when the holder does. EVERY family may carry one. What the mount path can hold (worn, owned, chosen) is the engine's narrower list, engine/properties.js MOUNTABLE_KINDS.",
    };
    const domains = new Map(TAG_DOMAINS.map((d) => [d.id, d]));
    for (const old of pre.tagDomains)
    {
        const d = domains.get(old.id);
        assert.ok(d, `domain '${old.id}' is still a root`);
        assert.equal(d.label, old.label, `domain '${old.id}'.label`);
        assert.equal(
            d.blurb,
            approvedDomainBlurbs[old.id] ?? old.blurb,
            `domain '${old.id}'.blurb`,
        );
    }
    const pairs = new Set(TAG_FAMILY_DOMAINS.map((r) => `${r.family}|${r.domain}`));
    for (const old of pre.tagFamilyDomains)
    {
        assert.ok(
            pairs.has(`${old.family}|${old.domain}`),
            `pairing ${old.family}×${old.domain} is derived`,
        );
    }
    // The additions, by name, so a stray one cannot hide among them.
    const addedDomains = TAG_DOMAINS.map((d) => d.id).filter((id) =>
        !pre.tagDomains.some((d) => d.id === id)
    ).sort();
    assert.deepEqual(
        addedDomains,
        [
            'camp',
            'classification',
            'cost',
            'counterMode',
            'damage',
            'equipment',
            'internal',
            'lifecycle',
            'maneuver',
            'range',
            'scaling',
            'school',
            'targeting',
            'tradition',
            'trait',
            'utility',
        ],
        'the roots that joined are exactly the named framework, tactical and spell tradition domains',
    );
    const addedTags = TAGS.filter((t) => !pre.tags.some((o) => o.id === t.id));
    // Plan phase 5a's property nodes: the class card's leaning and the four
    // kit relics' rules. Named, so a stray chip cannot hide among them.
    const PHASE_5A_PROPERTIES = [
        'favored',
        'ashenGrip',
        'lodestarShard',
        'waxenSeal',
        'whetstonePouch',
    ];
    // Plan phase 5b's class tree: its nodes are named by the tree table itself,
    // one row per node, so the table is the list.
    const PHASE_5B_PROPERTIES = contentBundle.classTree.map((row) => row.nodeId);
    // Plan phase 7's location properties: what a place restores on `rested` /
    // `arrived`, and the two services a place may offer.
    const PHASE_7_PROPERTIES = [
        'restHpSmall',
        'restHpPartial',
        'restHpFull',
        'restMana',
        'restManaFlat',
        'restManaFloor',
        'restManaFull',
        'restFlasks',
        'smith',
        'levelUp',
    ];
    const PHASE_8_PROPERTIES = ['staggerBreak', 'resonance'];
    // Plan phase 10b's quest board: a service the inn offers.
    const PHASE_10B_PROPERTIES = ['questBoard'];
    // SPEC §14.1's deck-editing marker: the Rest-site door under Rest sites only.
    // …and §14.3's companions (step 5b): the `companion` branch and one leaf
    // per shipped companion, whose rule is what it does; and §14.4's sigils
    // (step 6): the `sigil` branch and one leaf per shipped sigil.
    const SPEC_14_PROPERTIES = [
        'deckEdit',
        'companion',
        'hollowSquire',
        'emberHound',
        'sigil',
        'emberSigil',
        'thornSigil',
        'tideSigil',
        'hearthSigil',
    ];
    // SPEC §15.4: the three legendary sigils' leaves under the sigil branch.
    const SPEC_15_PROPERTIES = ['vigilSigil', 'pyreSigil', 'gravelightSigil'];
    const PROGRESSION_FEATS =
        ('coal-on-steel brace-and-bite red-footwork anvil-discipline forge-momentum paid-in-blood last-rampart war-cadence broad-sentence ember-sovereign dread-of-the-hammer scarred-oath harvest-the-wound orbit-keeper moonward-scholar comet-reader mirror-of-rime constellation-keeper patient-wellspring weight-of-the-void nightglass-scholar eclipse-hunter firmament-keeper celestial-refrain memory-of-winter threefold-sky first-knife pocket-method crooked-measure open-flank hidden-palm tighten-the-wire smoke-dancer carrion-measure two-quiet-knives trapdoor-smile clean-exit razor-ledger ashen-mercy censer-keeper sower-of-blight funeral-watch ember-almoner choir-of-bone requiem-reader pilgrim-of-scars crowned-offering dawn-cantor bearer-of-burdens sepulchral-promise')
            .split(' ').map(id => `feat:${id}`);
    const PROGRESSION_RELICS =
        ('emberjaw-token cracked-war-anvil cinderbound-crown moonwell-lens nightglass-rosary fragment-of-the-third-sky whisperglass-die purse-of-borrowed-shadows ember-alms-bowl ossuary-prayer-wheel')
            .split(' ').map(id => `progression-${id}`);
    assert.equal(PROGRESSION_FEATS.length, 50);
    assert.equal(PROGRESSION_RELICS.length, 10);
    const NAMED = [
        ...PHASE_5A_PROPERTIES,
        ...PHASE_5B_PROPERTIES,
        ...PHASE_7_PROPERTIES,
        ...PHASE_8_PROPERTIES,
        ...PHASE_10B_PROPERTIES,
        ...SPEC_14_PROPERTIES,
        ...SPEC_15_PROPERTIES,
        ...PROGRESSION_FEATS,
        ...PROGRESSION_RELICS,
        'oathKept',
        'throw',
    ]; // Oath (2026-10-12) and authored Throw property (SPEC RangeAdvance, 2026-10-20).
    const ABILITY_TAGS =
        ('searing-edge guarded-strike bloodstep hammerfall forgewake crimson-reprisal last-stand war-tempo wide-cleave ember-crown dreadweight oathscar wound-harvest cinder-orbit lunar-guard comet-mark rime-mirror constellation mana-weave gravity-snare nightglass eclipse-window warded-casting celestial-echo cold-memory astral-convergence ash-opener discard-weave crooked-guard exposed-flank sleight-hand tether-cut smoke-edge carrion-finish paired-strikes trapdoor clean-escape razor-debt mercy-ash blood-censer blight-seed funeral-guard ember-tithe bone-chorus requiem-brand pilgrim-shelter scarred-rite dawn-rite burden-bearer sepulchral-pact')
            .split(' ').map(id => `ability:${id}`);
    assert.equal(ABILITY_TAGS.length, 50);
    const TACTICAL_TAGS = {
        camp: ['camp:physical', 'camp:spell'],
        maneuver: [
            'maneuver:attack',
            'maneuver:defend',
            'maneuver:counter',
            'maneuver:sweep',
            'maneuver:ranged',
            'maneuver:smash',
            'maneuver:casting',
        ],
        school: [
            'school:frost',
            'school:fire',
            'school:lightning',
            'school:force',
            'school:alteration',
            'school:illusion',
            'school:divine',
            'school:decay',
            'school:earth',
        ], // Earth: owner decision 5, 2026-10-12
        tradition: ['tradition:arcane', 'tradition:divine'],
        counterMode: ['counter:melee', 'counter:ranged', 'counter:spell'],
        range: ['range:melee', 'range:reach', 'range:ranged'],
        trait: [
            'trait:adequateReach',
            'trait:closing',
            'trait:conductive',
            'trait:counterstrike',
            'trait:flux',
            'trait:grounded',
            'trait:impact',
            'trait:insulated',
            'trait:mental',
            'trait:persistent',
            'trait:projectile',
            'trait:reaction',
            'trait:recurring',
            'trait:reveal',
            'trait:shattering',
            'trait:unavoidable',
            'trait:unreflectable',
        ],
    };
    for (const [domain, ids] of Object.entries(TACTICAL_TAGS))
    {
        assert.deepEqual(
            TAGS.filter(tag => tag.domain === domain).map(tag => tag.id).sort(),
            [...ids].sort(),
            `${domain} holds exactly its approved tactical identities`,
        );
    }
    // The damage types the owner added on 2026-10-12: Poison (decision 2), Psychic and Earth (decision 5).
    const ADDED_DAMAGE_TYPES = ['damage:poison', 'damage:psychic', 'damage:earth'];
    // FixCore's registered identity distinguishes trained basic spells from ordinary spells.
    const FIXCORE_TAGS = ['rank.cantrip'];
    // Zero-cost cards (SPEC 4.3): Momentum and Honed are presentational card tags; the ramp field carries the mechanic, so they are not trait: behaviour tags.
    const RAMP_TAGS = ['ramp.momentum', 'ramp.honed'];
    assert.deepEqual(tags.get('rank.cantrip'), {
        id: 'rank.cantrip',
        domain: 'card',
        label: 'Cantrip',
        color: '7FA8C9',
        glyph: '✦',
        visibility: '',
        blurb: tacticalMetadata['rank.cantrip'].blurb,
    });
    // Owner stance continuation: Target is an explicit card identity, distinct from a selector.
    const tacticalIds = [
        ...Object.values(TACTICAL_TAGS).flat(),
        'targeting:single',
        'targeting:area',
        'target',
        ...ADDED_DAMAGE_TYPES,
    ];
    assert.deepEqual(
        TAGS.filter(t => t.id.startsWith('ability:')).map(t => t.id).sort(),
        [...ABILITY_TAGS].sort(),
        'the fifty approved ability identities are exact',
    );
    for (const id of ABILITY_TAGS)
    {
        const tag = tags.get(id);
        assert.equal(tag.domain, 'technique');
        assert.ok(
            tag.label && tag.blurb && tag.glyph && tag.color,
            `${id} has visible presentation and an authored description`,
        );
    }
    const CARD_TAGS = ['bow', 'finesse', 'retreat', 'pullRetreat', 'bonusPoise', 'dexDamage'];
    assert.ok(
        addedTags.every((t) =>
            t.visibility || (t.domain === 'property' && NAMED.includes(t.id))
            || (CARD_TAGS.includes(t.id) && t.domain === 'card')
            || (ABILITY_TAGS.includes(t.id) && t.domain === 'technique')
            || tacticalIds.includes(t.id) || RAMP_TAGS.includes(t.id) || FIXCORE_TAGS.includes(t.id)
        ),
        'every tag that joined is a framework node, named property, Bow, approved ability, named tactical identity or exact FixCore identity',
    );
    assert.deepEqual(
        addedTags.filter((t) => !t.visibility).map((t) => t.id).sort(),
        [...NAMED, ...CARD_TAGS, ...ABILITY_TAGS, ...tacticalIds, ...FIXCORE_TAGS, ...RAMP_TAGS]
            .sort(),
        'the visible additions are exactly the named ones',
    );
    assert.equal(addedTags.length, TAGS.length - pre.tags.length);
});

test('every object states exactly one kind, the one its collection and type name', () =>
{
    let counted = 0;
    for (const spec of contentBundle.tagFamilies)
    {
        if (!spec.source || typeof spec.source !== 'string')
        {
            continue;
        }
        let node = REG;
        for (const part of spec.source.split('.'))
        {
            node = node && node[part];
        }
        const list = node && typeof node.all === 'function' ? node.all() : node;
        for (const def of list || [])
        {
            const kinds = objectKinds(REG, def);
            const want = spec.family === 'card'
                ? CARD_TYPE_KIND[def.type]
                : `classification.${spec.family}`;
            assert.deepEqual(kinds, [want], `${spec.family} '${def.id}' states its kind`);
            assert.ok(!def.tags.includes(want), `and the kind never joins '${def.id}'.tags`);
            counted += 1;
        }
    }
    // The original 513, forty cards, ten relics, fifty new class feats, and the
    // twenty existing mastery feats now participating in the kind registry.
    assert.equal(
        contentBundle.classSkillFeats.length,
        58,
        '12 crit feats removed (owner, 2026-11-20: crits and Precision are gone from Core)',
    );
    // Plus the two enemy reaction moves (gildedGuard, bindingRiposte; docs/combat-card-traits-contract.md).
    assert.equal(
        contentBundle.enemyMoves.length,
        237,
        'the scoped enemy move collection contains all 237 authored actions',
    );
    // Plus the twelve Poison, Psychic and Earth cards (owner decisions 2 and 5, 2026-10-12).
    const canonicalCollections = [
        contentBundle.cards,
        contentBundle.classes,
        contentBundle.relics,
        contentBundle.flasks,
        contentBundle.events,
        contentBundle.encounters,
        contentBundle.enemies,
        contentBundle.equipment.armaments,
        contentBundle.equipment.armour,
        contentBundle.equipment.basicCardProfiles,
        contentBundle.equipment.slots,
        contentBundle.equipment.startingKits,
        contentBundle.unlocks,
        contentBundle.companions,
        contentBundle.sigils,
        contentBundle.classSkillFeats,
        contentBundle.enemyMoves,
    ];
    assert.equal(
        counted,
        canonicalCollections.reduce((sum, rows) => sum + rows.length, 0),
        'the kind census covers every canonical collection, including newly authored Core cards',
    );
});

test('a node carries no numbers: every variable resolves through a binding to a balance row, and the ladder reads highest scope first', () =>
{
    for (const v of contentBundle.nodeVariables)
    {
        const value = resolveVariable(REG, v.nodeId, v.variable);
        assert.ok(
            Number.isFinite(value),
            `${v.nodeId}.${v.variable} resolves in the default scope`,
        );
    }
    assert.equal(
        resolveVariable(REG, 'siphon', 'restoreMana'),
        REG.balance.exposure.siphonRefund,
        'the value is the balance row, not a copy',
    );
    // The ladder, on a registries copy with one instance row on top.
    const scoped = createRegistries({
        ...contentBundle,
        balance: { ...contentBundle.balance, probe: { instance: 9 } },
        variableBindings: [...contentBundle.variableBindings, {
            scope: 'instance',
            scopeId: 'copy1',
            nodeId: 'siphon',
            variable: 'restoreMana',
            balancePath: 'probe.instance',
        }],
    });
    assert.equal(
        resolveVariable(scoped, 'siphon', 'restoreMana', { instanceId: 'copy1' }),
        9,
        'an instance binding wins for that copy',
    );
    assert.equal(
        resolveVariable(scoped, 'siphon', 'restoreMana', { instanceId: 'copy2' }),
        REG.balance.exposure.siphonRefund,
        'and another copy still reads the default',
    );
    assert.equal(
        resolveVariable(scoped, 'siphon', 'restoreMana'),
        REG.balance.exposure.siphonRefund,
        'no scope given reads the default',
    );
});

test("the tree is one tree: paths derive from parents, roots are domains, and the relation verbs are the framework's", () =>
{
    const tree = nodeTree(REG);
    assert.equal(
        tree.pathOf('lifecycle.recall.afterUse'),
        'lifecycle.recall.afterUse',
        "the framework's dotted path is derived from parentIds, not read off the id",
    );
    assert.equal(tree.rootOf('fx:blade'), 'presentation');
    assert.equal(tree.rootOf('siphon'), 'property');
    assert.equal(tree.rootOf('classification.attack'), 'classification');
    assert.deepEqual(tree.childrenOf('lifecycle.recall').sort(), [
        'lifecycle.recall.afterCardPlay',
        'lifecycle.recall.afterTurnDraw',
        'lifecycle.recall.afterUse',
    ]);
    assert.ok(tree.isUnder('classification.strike', 'classification'));
    assert.deepEqual(
        [...NODE_RELATIONS].sort(),
        [...RELATION_KINDS].sort(),
        'model/schemas.js NODE_RELATIONS and framework/schema.js RELATION_KINDS are one list',
    );
    assert.deepEqual(
        [...NODE_VISIBILITIES].sort(),
        [...PROPERTY_VISIBILITIES].sort(),
        'NODE_VISIBILITIES and PROPERTY_VISIBILITIES are one list',
    );
    assert.deepEqual(
        [...NODE_DOMAINS].sort(),
        [...PROPERTY_DOMAINS].sort(),
        'NODE_DOMAINS and PROPERTY_DOMAINS are one list',
    );
    assert.equal(
        tree.pathOf('classification.strike'),
        'classification.strike',
        'a framework path is the labels down the parent chain — never the id split',
    );
    const roots = contentBundle.nodes.filter((n) => !n.parentId).map((n) => n.id).sort();
    assert.deepEqual(
        roots,
        TAG_DOMAINS.map((d) => d.id).sort(),
        'every root is a domain and every domain is a root',
    );
});

test("the engine reads a card's kind, and the kind is the type for every shipped card", () =>
{
    // The switch: combat.js, triggers.js, combatAnimation.js,
    // consequence.js and the combat screen ask cardKind(def) — the kind tag —
    // instead of def.type. Feel-neutral because validate.js refuses a card whose
    // kind and type disagree; this is that refusal asserted the other way round.
    for (const def of REG.cards.all())
    {
        assert.equal(cardKind(def), def.type, `card '${def.id}' kind tag reads as its type`);
        assert.equal(
            cardPropertyInstances(def)[0].propertyId,
            CARD_TYPE_KIND[def.type],
            `the framework classifies '${def.id}' by its kind row`,
        );
    }
    assert.equal(
        cardKind({ id: 'noRow', type: 'attack' }),
        null,
        'a def with no kind row is no kind — never quietly its type',
    );
});

test("a relic sentence binds its powers' numbers by variable name, and reads the same", () =>
{
    // The switch: relicTokens(def, rules, registries) takes the rules' numbers
    // from nodeTokens — {poiseDamage} reads the variable poiseDamage through its
    // binding — not by counting op positions. Every token a relic sentence uses
    // that belongs to a rule is a declared variable of that node, and the number
    // it renders is the bound balance row.
    let bound = 0;
    for (const def of REG.relics.all())
    {
        const rules = relicPropertyRules(REG, def);
        if (!rules.length)
        {
            continue;
        }
        const byName = Object.assign({}, ...rules.map((r) => nodeTokens(REG, r.tag)));
        const tokens = relicTokens(def, rules, REG);
        for (const [token, value] of Object.entries(byName))
        {
            assert.equal(
                tokens[token],
                value,
                `relic '${def.id}' token {${token}} is the variable's bound value`,
            );
            bound += 1;
        }
    }
    assert.ok(bound >= 48, `${bound} rule tokens bound by name across the relics`);
    assert.equal(
        nodeTokens(REG, 'siphon')['restoreMana.2'],
        REG.balance.exposure.siphonRefundMastered,
        'a repeated token spells its variable restoreMana_2 as {restoreMana.2}',
    );
});

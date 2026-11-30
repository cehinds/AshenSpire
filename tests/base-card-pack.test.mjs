import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadBaseCardPack, validateBaseCardEffects } from '../tools/base-cards.mjs';
import { contentBundle } from '../src/content/index.js';
import { createRegistries, resolveCard } from '../src/model/registries.js';
import { validateContent } from '../src/model/validate.js';
import {
    resolveGameProfile,
    applyGameProfileToContent,
    bindGameProfileRegistries,
    projectGameCard,
} from '../src/model/gameProfile.js';
import { createRunState } from '../src/model/state.js';
import { createCombat, dispatch, previewCard } from '../src/engine/combat.js';
import { executeAction } from '../src/engine/actions.js';
import { createRng } from '../src/engine/rng.js';
import { rollCardRewardIds } from '../src/engine/encounters.js';
import { gameProfileRewardOffers } from '../src/model/gameProfileRewards.js';
import { addEnemyBurden, beginEnemyBurdens, endEnemyBurdens } from '../src/engine/enemyBurdens.js';
import { cardChoice } from '../src/model/cardChoices.js';
import { botCardTargetId } from '../tools/simbot.mjs';
import { cardPlainText } from '../src/ui/components/card.js';
import { compileGameProfiles } from '../tools/game-config.mjs';
import { resolveGameAuthor } from '../engine/kernel/gameConfig.js';

const pack = loadBaseCardPack();
const rows = pack.rows.filter(row => row.provenance.sourceProposal);
const source = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
function profile(modules = {})
{
    return resolveGameProfile({ formatVersion: 1, core: 'ashen.core@2.0.0', modules });
}
function registries(p = resolveGameProfile('core'))
{
    return bindGameProfileRegistries(
        createRegistries(applyGameProfileToContent(contentBundle, p)),
        p,
    );
}
const legacy = registries();
function fixture(cardId, reg = legacy)
{
    const ref = (id, i) => ({ instanceId: `base-test-${i}`, cardId: id, upgraded: false });
    const combat = createCombat({
        registries: reg,
        gameProfile: reg.gameProfile,
        rng: createRng(9),
        enemyIds: ['wanderingSoldier'],
        player: {
            classId: 'reaver',
            hp: 500,
            maxHp: 1000,
            maxStamina: 50,
            stamina: 40,
            maxMana: 50,
            mana: 40,
            energyMax: 50,
            drawPerTurn: 5,
            deck: Array.from({ length: 10 }, (_, i) => ref('base.strike', i)),
        },
    });
    combat.player.hp = 500;
    combat.player.maxHp = 1000;
    combat.player.stamina = 40;
    combat.player.mana = 40;
    combat.player.energy = 40;
    combat.piles.hand = [
        ref(cardId, 'selected'),
        ref('base.strike', 'hand1'),
        ref('base.strike', 'hand2'),
    ];
    combat.piles.draw = [
        ref('base.strike', 'draw1'),
        ref('base.strike', 'draw2'),
        ref('base.strike', 'draw3'),
    ];
    combat.piles.discard = [ref('base.strike', 'discard')];
    combat.piles.exhaust = [ref('base.strike', 'exhaust')];
    for (const enemy of combat.enemies)
    {
        enemy.hp = enemy.maxHp = 1000;
        enemy.block = 0;
    }
    return combat;
}
function play(combat)
{
    const ref = combat.piles.hand[0], def = resolveCard(combat.registries, ref);
    const plan = cardChoice(combat.registries, def, combat.player.classId, combat.player.stanceId);
    dispatch(combat, {
        type: 'playCard',
        cardInstanceId: ref.instanceId,
        targetId: botCardTargetId(combat.registries, combat, ref, combat.enemies[0].id),
        ...(plan
            ? { choice: plan.options.find(row => !row.active)?.id || plan.options[0]?.id }
            : {}),
    });
    for (let i = 0; combat.pendingCardChoice && i < 4; i++)
    {
        const choice = combat.pendingCardChoice;
        dispatch(combat, {
            type: 'chooseCards',
            cardInstanceIds: choice.candidateIds.slice(0, choice.count),
        });
    }
    assert.ok(!combat.pendingCardChoice);
    assert.ok(
        combat.eventLog.some(event =>
            event.type === 'cardResolved' && event.cardInstanceId === ref.instanceId
        ),
        def.id,
    );
    return ref;
}

test('both profile pins include the JSON pack and the expanded raw registry validates', () =>
{
    for (const p of [profile()])
    {
        assert.ok(p.lock.artifacts.some(row => row.path.endsWith('base-cards/cards.json')));
    }
    const result = validateContent(contentBundle);
    assert.equal(result.ok, true, JSON.stringify(result.errors));
    for (const row of rows)
    {
        assert.ok(legacy.cards.has(row.definition.id));
    }
    assert.equal(legacy.proposalStatusRules['base.greased'].behaviors.length > 0, true);
    assert.throws(
        () =>
            createRegistries({
                ...contentBundle,
                cards: [...contentBundle.cards, contentBundle.cards[0]],
            }),
        /Duplicate/,
    );
});
test('all 67 authored combat cards preview and resolve through the actual current engine', () =>
{
    for (const row of rows.filter(row => row.provenance.sourceProposal.entityKind === 'combatCard'))
    {
        const combat = fixture(row.definition.id);
        const before = combat.rng.getCounters();
        assert.doesNotThrow(
            () => previewCard(combat, combat.piles.hand[0].instanceId, combat.enemies[0].id),
            row.definition.id,
        );
        assert.deepEqual(combat.rng.getCounters(), before, 'preview must not spend RNG');
        assert.doesNotThrow(() => play(combat), row.definition.id);
    }
});
test('every admitted core combat card resolves through the unified engine with no disabled-resource variants failing', () =>
{
    for (const core of ['ashen.core@2.0.0'])
    {
        for (const include of [['sp', 'mp'], ['sp'], ['mp'], []])
        {
            const p = resolveGameProfile({
                    formatVersion: 1,
                    core,
                    modules: { resources: { include } },
                }),
                reg = registries(p);
            for (
                const card of p.content.cards.filter(row =>
                    row.id.startsWith('base.') && row.rarity !== 'special'
                )
            )
            {
                const combat = fixture(card.id, reg);
                assert.doesNotThrow(
                    () => play(combat),
                    `${core}: ${card.id} ${include.join(',') || 'none'}`,
                );
            }
        }
    }
});
const HOLD_BLOCK_STORED =
    rows.find(row => row.definition.id === 'base.retain-block').definition.effects
        .find(effect => effect.op === 'block').amount;
const HOLD_BLOCK_FACE = new RegExp(
    `Gain ${HOLD_BLOCK_STORED} Block; keep it 1 turn\\. \\+1 SP each play this fight \\(max \\+2\\)`,
);
test('Hold Block keeps all remaining protection for exactly its displayed number of turns', () =>
{
    for (const p of [profile()])
    {
        const reg = registries(p);
        for (const initialBlock of [0, 13])
        {
            for (const plays of [1, 2])
            {
                const combat = fixture('base.retain-block', reg);
                combat.player.block = initialBlock;
                // An empty enemy turn isolates expiration from incoming damage.
                for (const enemy of combat.enemies)
                {
                    enemy.intent = null;
                    enemy.plannedMoves = [];
                }
                for (let i = 0; i < plays; i++)
                {
                    combat.piles.hand.unshift({
                        cardId: 'base.retain-block',
                        instanceId: `hold-block-${i}`,
                    });
                    play(combat);
                }
                // Current's consecutive casting stance can amplify the second guard.
                // Retention must keep that actual protection too, rather than regranting
                // or capping it at the nominal amount printed on the unmodified card.
                const expectedBlock = combat.player.block;
                // Owner ruling 2026-11-28: Block is 1:1, so each play gives at least the stored amount.
                assert.ok(expectedBlock >= initialBlock + HOLD_BLOCK_STORED * plays);
                assert.match(cardPlainText(reg, { cardId: 'base.retain-block' }), HOLD_BLOCK_FACE);
                for (let turn = 0; turn < plays; turn++)
                {
                    for (const enemy of combat.enemies)
                    {
                        enemy.intent = null;
                        enemy.plannedMoves = [];
                    }
                    dispatch(combat, { type: 'endTurn' });
                    assert.equal(
                        combat.player.block,
                        expectedBlock,
                        `${p.core}: retain all remaining Block on turn ${turn + 1}`,
                    );
                    assert.equal(
                        combat.player.statuses['base.retain-block']?.stacks || 0,
                        plays - turn - 1,
                    );
                }
                for (const enemy of combat.enemies)
                {
                    enemy.intent = null;
                    enemy.plannedMoves = [];
                }
                dispatch(combat, { type: 'endTurn' });
                assert.equal(combat.player.block, 0, 'protection expires on the following turn');
            }
        }
    }
});
test('all three burden cards are real unplayable definitions and never normal rewards', () =>
{
    for (const row of rows.filter(row => row.definition.burden))
    {
        const combat = fixture(row.definition.id);
        assert.throws(() => play(combat), /unplayable|cannot play/i, row.definition.id);
        assert.equal(
            pack.groups['base.current-rewards'].members.includes(row.definition.id),
            false,
        );
    }
});
test('core keeps its ten-card starter and only admits compatible rewards with active dependencies', () =>
{
    const p = profile(),
        reg = registries(p),
        run = createRunState({ seed: 73, classId: 'reaver', registries: reg });
    assert.equal(run.deck.length, 10);
    assert.equal(run.deck.filter(card => card.cardId === 'greatswordSunderingHew').length, 1);
    assert.deepEqual(
        run.deck.filter(card => card.cardId.startsWith('base.')).map(card => card.cardId),
        [],
    );
    const admitted = new Set(p.content.cards.map(card => card.id));
    assert.ok(admitted.has('base.draw'));
    assert.ok(admitted.has('base.foresight'));
    for (
        const id of [
            'base.greased',
            'base.poison',
            'base.blight',
            'base.divine-strike',
            'base.persistent-protection',
            'base.retain',
            'base.break-ward',
        ]
    )
    {
        assert.equal(admitted.has(id), false, id);
    }
    const offer = gameProfileRewardOffers(reg, run, createRng(17), {
        offerId: 'base-core',
        source: 'normal',
    });
    for (const option of offer.options)
    {
        if (option.kind === 'combatCards')
        {
            assert.equal(reg.cards.get(option.id).type === 'status', false);
        }
    }
    // Core 2 cannot switch Defenses off: its starter decks name base.ethereal, which requires the module (so it is not in this list).
    for (const toggle of ['statuses', 'stances', 'equipment', 'stats', 'reactions', 'intent'])
    {
        const changed = profile({ [toggle]: false });
        for (const card of changed.content.cards.filter(card => card.id.startsWith('base.')))
        {
            const row = pack.rows.find(row => row.definition.id === card.id);
            assert.equal(row.requirements.modules.includes(toggle), false, `${toggle}: ${card.id}`);
            for (const effect of card.effects)
            {
                if (effect.op === 'applyStatus')
                {
                    assert.equal(
                        (pack.statusSource.rules[effect.status]?.requires.modules || []).includes(
                            toggle,
                        ),
                        false,
                        `${toggle}: ${card.id} status dependency`,
                    );
                }
            }
        }
    }
});
test('all admitted core cards resolve explicit SP/MP-off alternatives without disabled costs', () =>
{
    for (const include of [[], ['sp'], ['mp'], ['sp', 'mp']])
    {
        const p = profile({ resources: { include } }), reg = registries(p);
        for (const card of p.content.cards.filter(row => row.id.startsWith('base.')))
        {
            const projected = projectGameCard(p, card.id),
                resolved = resolveCard(reg, { cardId: card.id });
            if (!include.includes('sp'))
            {
                assert.equal(projected.staminaCost, 0, card.id);
            }
            if (!include.includes('mp'))
            {
                assert.equal(resolved.manaCost, 0, card.id);
            }
            assert.ok(projected.effects.length || projected.burden, card.id);
        }
    }
});
test('current rewards can draw the expanded authored pool and preserve old balanced definitions', () =>
{
    const selected = new Set();
    for (let seed = 1; seed <= 200; seed++)
    {
        for (
            const id of rollCardRewardIds(legacy, createRng(seed), {
                classId: 'reaver',
                pool: 'normal',
            })
        )
        {
            if (id.startsWith('base.'))
            {
                selected.add(id);
            }
        }
    }
    assert.ok(selected.size > 30, `${selected.size} base rewards actually drawn`);
    // Owner 2026-11-17: cards that need allies (base.needs-allies) join no pool until ally mechanics exist.
    for (const id of pack.groups['base.current-rewards'].members)
    {
        assert.equal(
            legacy.classes.get('reaver').cardPool.includes(id),
            !pack.groups['base.needs-allies'].members.includes(id),
            id,
        );
    }
    const old = contentBundle.cards.find(row => row.id === 'greatswordSunderingHew');
    // Owner ruling 2026-11-28: Sundering Hew stores its 1:1 damage, 8.
    assert.deepEqual([old.cost, old.manaCost, old.effects[0].amount], [2, 1, 8]);
});
test('closed opcode/formula/reference validation and duplicate author IDs fail by name', () =>
{
    for (
        const mutation of [
            card => card.effects = [{ op: 'fakeCardEffect' }],
            card =>
                card.effects = [{ op: 'damage', target: 'enemy', amount: { f: 'fakeFormula' } }],
            card =>
                card.effects = [{
                    op: 'applyStatus',
                    target: 'self',
                    status: 'missing-status',
                    stacks: 1,
                }],
        ]
    )
    {
        const changed = structuredClone(pack);
        mutation(changed.rows[0].definition);
        assert.throws(() => validateBaseCardEffects(changed), /base.persistent-protection/);
    }
    const { catalog, authors } = compileGameProfiles(), changed = structuredClone(catalog);
    changed.packs['ashen.base-cards@1.0.0'].content.baseCards.cards[1].definition.id =
        'base.persistent-protection';
    assert.throws(
        () => resolveGameAuthor(authors.core, changed),
        /duplicate.*base.persistent-protection/,
    );
});
test('authored rule clauses and namespaced numeric tokens survive the real card text projection', () =>
{
    for (
        const id of [
            'base.persistent-protection',
            'base.poison',
            'base.mirrors',
            'base.extra-weapon',
            'base.retain-block',
        ]
    )
    {
        const text = cardPlainText(legacy, { cardId: id });
        assert.equal(/[{}]/.test(text), false, text);
        assert.ok(text.length > 5);
    }
    assert.match(cardPlainText(legacy, { cardId: 'base.transmute' }), /cinders/);
    assert.match(
        cardPlainText(legacy, { cardId: 'base.one-use-scroll' }),
        /Foresight.*One play per combat/,
    );
});

test('generated Paralysis burdens consume their finite skips instead of recycling permanent action denial', () =>
{
    const ctx = fixture('base.strike'), enemy = ctx.enemies[0], skips = [];
    const drain = () =>
    {
        let jobs = 0;
        while (ctx.queue.length)
        {
            assert.ok(++jobs < 100);
            executeAction(ctx, ctx.queue.shift());
        }
    };
    addEnemyBurden(ctx, enemy, 'base.paralysis-status-card', 2);
    for (let turn = 0; turn < 3; turn++)
    {
        beginEnemyBurdens(ctx, enemy, 3);
        drain();
        skips.push(!!enemy.skipNextTurn);
        endEnemyBurdens(ctx, enemy);
        drain();
        enemy.skipNextTurn = false;
    }
    assert.deepEqual(skips, [true, true, false]);
    assert.equal(enemy.burdenPiles.exhaust.length, 2);
});

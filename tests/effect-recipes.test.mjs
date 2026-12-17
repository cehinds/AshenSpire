// Grit, the three stance matchups, Blight and the Great sword, authored only as recipes that
// carriers attach by name. No effect here has code of its own: every outcome is a headless fight.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatch } from '../src/engine/combat.js';
import { setProfileStance } from '../src/engine/gameProfileCombat.js';
import { EffectiveEntityAttributes } from '../src/model/entityModifiers.js';
import { ExpandBundleRecipes } from '../src/model/recipes.js';
import { contentBundle } from '../src/content/index.js';
import { ExpandFixtureWords, PlayFixtureCard, StartFixtureFight } from './combatRulesHarness.mjs';
import source from './fixtures/effect-recipes.json' with { type: 'json' };

const fixture = ExpandFixtureWords(source);
const { titles } = fixture;

function titled(...parts)
{
    return parts.join(titles.separator);
}

const FIRST = 0;
const NO_HAND = [];
const END_TURN = titles.endTurn;

function stacksOf(entity, statusId)
{
    return entity.statuses?.[statusId]?.stacks ?? FIRST;
}

function enterStance(combat, entity, maneuver)
{
    setProfileStance(combat, entity, {
        combatProfile: {
            ...fixture.stanceCarrier.combatProfile,
            maneuver,
        },
    });
}

function strikeAt(combat, cardId, row, index)
{
    const [enemy] = combat.enemies;
    enterStance(combat, enemy, row.enemyStance);
    enemy.block = row.enemyBlock ?? FIRST;
    const before = enemy.hp;
    PlayFixtureCard(combat, fixture, cardId, index);
    return before - enemy.hp;
}

function hpLostByStrike(relicIds)
{
    const combat = StartFixtureFight(fixture, NO_HAND, relicIds);
    const [enemy] = combat.enemies;
    const before = enemy.hp;
    PlayFixtureCard(combat, fixture, fixture.strikeId, FIRST);
    return before - enemy.hp;
}

function attributeChanges(relicIds)
{
    const combat = StartFixtureFight(fixture, NO_HAND, relicIds);
    const base = combat.player.attributes || {};
    return {
        base,
        live: EffectiveEntityAttributes(combat, combat.player, base),
    };
}

function relicBundle(relics, recipes)
{
    return {
        ...contentBundle,
        recipes,
        relics: [...contentBundle.relics, ...relics],
    };
}

for (const [name, row] of Object.entries({
    broken: fixture.matchups.brokenCase,
    held: fixture.matchups.heldCase,
    wrongStance: fixture.matchups.wrongStanceCase,
}))
{
    test(titled(titles.matchupBreak, name), () =>
    {
        const combat = StartFixtureFight(fixture, NO_HAND, row.relics);
        strikeAt(combat, fixture.smashId, row, FIRST);
        assert.equal(stacksOf(combat.enemies[FIRST], row.status), row.stacks);
    });
}

test(titles.successive, () =>
{
    const row = fixture.matchups.successive;
    const plain = StartFixtureFight(fixture, NO_HAND, []);
    const bonus = StartFixtureFight(fixture, NO_HAND, row.relics);
    row.extraPerPlay.forEach((extra, index) =>
    {
        const base = strikeAt(plain, fixture.attackId, row, index);
        const lifted = strikeAt(bonus, fixture.attackId, row, index);
        assert.equal(lifted - base, extra, titled(titles.play, index));
    });
});

test(titles.held, () =>
{
    const row = fixture.matchups.heldHit;
    const combat = StartFixtureFight(fixture, NO_HAND, row.relics);
    for (let turn = FIRST; turn < row.turns; turn += 1)
    {
        enterStance(combat, combat.player, row.playerStance);
        combat.player.block = row.playerBlock;
        enterStance(combat, combat.enemies[FIRST], row.enemyStance);
        dispatch(combat, { type: END_TURN });
    }
    const applied = combat.eventLog.filter(event => event.type === fixture.statusEvent
        && event.targetId === combat.enemies[FIRST].id
        && event.status === row.status);
    assert.equal(applied.length > FIRST, true);
});

for (const row of fixture.damageCases)
{
    test(titled(titles.recipe, row.name), () =>
    {
        assert.equal(hpLostByStrike(row.relics), hpLostByStrike([]) + row.extra);
    });
}

for (const row of [...fixture.attributeCases, fixture.swordCases.might])
{
    test(titled(titles.recipe, row.name ?? titles.blightName), () =>
    {
        const { base, live } = attributeChanges(row.relics);
        for (const [attribute, change] of Object.entries(row.changes))
        {
            assert.equal((live[attribute] ?? FIRST) - (base[attribute] ?? FIRST), change);
        }
    });
}

test(titles.blightSp, () =>
{
    const plain = StartFixtureFight(fixture, NO_HAND, []).player.maxStamina;
    const cursed = StartFixtureFight(fixture, NO_HAND, fixture.staminaCase.relics).player.maxStamina;
    assert.equal(cursed - plain, fixture.staminaCase.change);
});

test(fixture.swordCases.damage.name, () =>
{
    const row = fixture.swordCases.damage;
    assert.equal(hpLostByStrike(row.relics), hpLostByStrike([]) + row.extra);
});

for (const row of fixture.grit.scenarios)
{
    test(row.name, () =>
    {
        const combat = StartFixtureFight(fixture, NO_HAND, []);
        let before = FIRST;
        row.steps.forEach((step, index) =>
        {
            before = combat.player.block;
            if (step === END_TURN)
            {
                dispatch(combat, { type: END_TURN });
                combat.player.block = FIRST;
                return;
            }
            PlayFixtureCard(combat, fixture, step, index);
        });
        assert.equal(combat.player.block - before, row.lastGain);
    });
}

test(titles.effects, () =>
{
    const row = fixture.effectsRecipe;
    const combat = StartFixtureFight(fixture, NO_HAND, []);
    PlayFixtureCard(combat, fixture, row.cardId, FIRST);
    assert.equal(stacksOf(combat.enemies[FIRST], row.status), row.stacks);
});

test(fixture.sharing.$note, () =>
{
    const { recipeId, users, editedAmount } = fixture.sharing;
    const edited = fixture.recipes.map(recipe => (recipe.id === recipeId
        ? {
            ...recipe,
            triggers: recipe.triggers.map(trigger => (
                {
                    ...trigger,
                    do: trigger.do.map(effect => (
                        {
                            ...effect,
                            amount: editedAmount,
                        }
                    )),
                }
            )),
        }
        : recipe));
    const bundle = relicBundle(fixture.relics.filter(relic => users.includes(relic.id)), edited);
    const { bundle: expanded } = ExpandBundleRecipes(bundle);
    for (const id of users)
    {
        const relic = expanded.relics.find(row => row.id === id);
        const amounts = relic.triggers.flatMap(trigger => trigger.do.map(effect => effect.amount));
        assert.equal(amounts.includes(editedAmount), true, id);
    }
});

for (const [name, row] of Object.entries(fixture.refusals))
{
    test(titled(titles.refused, name), () =>
    {
        const relic = {
            ...fixture.relics[FIRST],
            id: row.relicId ?? row.cardId,
            triggers: [{ recipe: row.recipe }],
        };
        const recipes = row.recipes ?? fixture.recipes;
        const target = row.cardId
            ? {
                ...contentBundle,
                recipes,
                relics: [
                    ...contentBundle.relics,
                    {
                        ...relic,
                        triggers: [{ recipe: row.recipes[FIRST].id }],
                    },
                ],
            }
            : relicBundle([relic], recipes);
        const { problems } = ExpandBundleRecipes(target);
        assert.equal(problems.some(message => message.includes(row.message)), true);
    });
}

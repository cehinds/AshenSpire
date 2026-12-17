// balance.cardCharge names the card field the game charges for Stamina.
// Switching it switches what a fight charges and which field Studio's card form edits.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ReadRepoText } from './helpers/keyed-repo.mjs';
import { test } from 'node:test';
import { balance } from '../src/content/balance.js';
import { contentBundle } from '../src/content/index.js';
import { ChoiceModeCard, projectCardBehavior } from '../src/engine/cardBehavior.js';
import { cardPlayCosts, previewCard } from '../src/engine/combat.js';
import { HeadlessCardFace } from '../src/model/autoBalance.js';
import { applyUpgradeSteps } from '../src/model/cardUpgrade.js';
import { ProjectCardMechanicalValues } from '../src/model/cardMechanicalProjection.js';
import { CardDefinitionToScoreFace } from '../src/model/cardUpgradeCp.js';
import {
    rollUpgradeOptions,
    rollUpgradeStep,
    upgradeStepRng,
} from '../src/model/cardUpgradeSteps.js';
import { FaceCostProfile } from '../src/model/faceCosts.js';
import { ApplyGearCardRules } from '../src/model/gearEffects.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { NumericStaminaCost, StaminaCostOf, WriteStaminaCost } from '../src/model/chargedCost.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
    ProjectGameCardProbe,
    resolveGameProfile,
} from '../src/model/gameProfile.js';
import { createRegistries, resolveCard } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import {
    LoadChargedCostFields,
    ResolveChargedCostFields,
} from '../tools/score-studio/contentEditor/chargedCostField.js';
import { ContentSection } from '../tools/score-studio/contentEditor/contentSection.js';
import { CloneJson } from '../tools/score-studio/contentEditor/fieldPaths.js';
import { EDITOR_CONFIG } from './helpers/content-editor-config.mjs';

const TEXT_ENCODING = 'utf8';
const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url));
const CHARGED_KEY = 'chargedCost';
const CARD_FILE = 'cards.json';

function readJson(path)
{
    return JSON.parse(readFileSync(new URL(path, import.meta.url), TEXT_ENCODING));
}

// The fixture names its cards and gear rule by file, each kept in its own JSON file.
function readFixture(path)
{
    const fixture = readJson(path);
    const fromFile = (file) => readJson(`./fixtures/${file}`);
    fixture.card = fromFile(fixture.card);
    fixture.gearRule = fromFile(fixture.gearRule);
    fixture.multiHitOffer.card = fromFile(fixture.multiHitOffer.card);
    fixture.costGrowth.card = fromFile(fixture.costGrowth.card);
    return fixture;
}

const FIXTURE = readFixture('./fixtures/charged-cost-field.json');
const AUTHORED_RULES = JSON.parse(ReadRepoText(REPO_ROOT, FIXTURE.chargeRulesFile));

function rulesFor(charge)
{
    return {
        ...AUTHORED_RULES,
        ...charge.overrides,
    };
}

function engineRulesFor(charge)
{
    return {
        ...contentBundle.balance.cardCharge,
        ...charge.overrides,
    };
}

function profileRegistriesFor(charge, card = FIXTURE.card)
{
    const profile = resolveGameProfile(FIXTURE.profile);
    const content = {
        ...contentBundle,
        balance: {
            ...contentBundle.balance,
            cardCharge: engineRulesFor(charge),
        },
        cards: [
            ...contentBundle.cards,
            card,
        ],
    };
    return bindGameProfileRegistries(
        createRegistries(applyGameProfileToContent(content, profile)),
        profile,
    );
}

function combatFor(charge, card = FIXTURE.card)
{
    const registries = profileRegistriesFor(charge, card);
    const run = createRunState({
        registries,
        classId: FIXTURE.run.classId,
        seed: FIXTURE.run.seed,
    });
    const combat = createRunCombat({
        registries,
        run,
        rng: createRng(FIXTURE.run.seed),
        enemyIds: FIXTURE.run.enemyIds,
    });
    combat.player.stamina = FIXTURE.run.stamina;
    combat.piles.hand.push({
        instanceId: card.id,
        cardId: card.id,
    });
    return combat;
}

function chargedFormField(charge)
{
    const fields = ResolveChargedCostFields(
        EDITOR_CONFIG.fieldSets[FIXTURE.fieldSet],
        rulesFor(charge),
    );
    const authoredFields = EDITOR_CONFIG.fieldSets[FIXTURE.fieldSet];
    const index = authoredFields.findIndex((field) => field[CHARGED_KEY]);
    return fields[index];
}

// Model code without registries reads the authored setting, so these tests switch it in place.
function withAuthoredCharge(charge, run)
{
    const shipped = { ...balance.cardCharge };
    Object.assign(balance.cardCharge, charge.overrides);
    try
    {
        run();
    }
    finally
    {
        Object.assign(balance.cardCharge, shipped);
    }
}

function rolledKinds(card, swap)
{
    return Array.from({ length: swap.rolls }, (unused, index) =>
    {
        const rng = upgradeStepRng(index, swap.seedLabel, index);
        return rollUpgradeStep(card, [], 0, rng)?.k;
    });
}

function applyFormValue(field, card, value)
{
    const section = {
        selected: {
            file: CARD_FILE,
            Read: () => card,
        },
        store: {
            MarkChanged: () =>
            {},
        },
        AfterChange: () =>
        {},
    };
    ContentSection.prototype.ApplyField.call(section, field, value);
}

for (const charge of FIXTURE.charges)
{
    test(`${charge.name}: a fight charges the ${charge.chargedField} field`, () =>
    {
        const combat = combatFor(charge);
        const expected = FIXTURE.card[charge.chargedField];
        assert.equal(cardPlayCosts(combat, FIXTURE.card.id).stamina, expected);
        assert.equal(previewCard(combat, FIXTURE.card.id, combat.player.id).staminaCost, expected);
    });

    test(`${charge.name}: the authored cost reads the charged field, else the fallback`, () =>
    {
        const rules = rulesFor(charge);
        assert.equal(StaminaCostOf(FIXTURE.card, rules), FIXTURE.card[charge.chargedField]);
        const fallbackOnly = {
            [rules.fallbackCostField]: FIXTURE.fallback.amount,
        };
        assert.equal(StaminaCostOf(fallbackOnly, rules), FIXTURE.fallback.amount);
        const variableOnly = {
            [rules.fallbackCostField]: FIXTURE.fallback.variableCost,
        };
        assert.equal(
            NumericStaminaCost(variableOnly, FIXTURE.fallback.missing, rules),
            FIXTURE.fallback.missing,
        );
    });

    test(`${charge.name}: the Studio card form edits ${charge.chargedField}`, () =>
    {
        const field = chargedFormField(charge);
        assert.equal(field.path, charge.chargedField);
        assert.deepEqual(field.alsoWrites, charge.mirrorFields);
        assert.equal(field.label, charge.label);
        const card = CloneJson(FIXTURE.card);
        applyFormValue(field, card, FIXTURE.newValue);
        [charge.chargedField, ...charge.mirrorFields].forEach((path) =>
        {
            assert.equal(card[path], FIXTURE.newValue, path);
        });
    });

    test(`${charge.name}: the Studio card editor writes every cost field`, () =>
    {
        const card = WriteStaminaCost(CloneJson(FIXTURE.card), FIXTURE.newValue, rulesFor(charge));
        assert.equal(StaminaCostOf(card, rulesFor(charge)), FIXTURE.newValue);
        charge.mirrorFields.forEach((path) => assert.equal(card[path], FIXTURE.newValue, path));
    });
}

for (const charge of FIXTURE.charges)
{
    test(`${charge.name}: a cost upgrade lowers what the fight charges`, () =>
    {
        const combat = combatFor(charge);
        const upgradedId = `${FIXTURE.card.id}.upgraded`;
        combat.piles.hand.push({
            instanceId: upgradedId,
            cardId: FIXTURE.card.id,
            upgraded: true,
            upgradeSteps: FIXTURE.costUpgrade.upgradeSteps,
        });
        const expected = FIXTURE.card[charge.chargedField] - FIXTURE.costUpgrade.cut;
        assert.equal(cardPlayCosts(combat, upgradedId).stamina, expected);
    });

    test(`${charge.name}: a cost cut starts from the charged price, fallback included`, () =>
    {
        const rules = engineRulesFor(charge);
        const keep = FIXTURE.chargedOnlyCut;
        const oneField = {
            ...FIXTURE.card,
            [rules.chargedCostField.sp]: undefined,
            [rules.fallbackCostField]: undefined,
            [keep.keepField]: keep.amount,
        };
        const cut = applyUpgradeSteps(oneField, FIXTURE.costUpgrade.upgradeSteps, rules);
        assert.equal(StaminaCostOf(cut, rules), keep.amount - FIXTURE.costUpgrade.cut);
    });

    test(`${charge.name}: a multi-hit upgrade is offered only within the charged SP`, () =>
    {
        const offer = FIXTURE.multiHitOffer;
        const registries = createRegistries({
            ...contentBundle,
            balance: {
                ...contentBundle.balance,
                cardCharge: engineRulesFor(charge),
            },
        });
        const limits = {
            ...offer.limits,
            registries,
        };
        const offered = Array.from({ length: offer.rolls }, (unused, index) =>
        {
            const rng = upgradeStepRng(index, offer.seedLabel, 0);
            return rollUpgradeOptions(offer.card, [], 0, rng, limits, offer.count);
        }).flat().some((step) => step.k === offer.stepKind);
        assert.equal(offered, offer.offeredWhenCharged[charge.chargedField]);
    });

    test(`${charge.name}: the mechanical projection prices with the registries' rules`, () =>
    {
        const registries = profileRegistriesFor(charge);
        const projected = ProjectCardMechanicalValues(FIXTURE.card, { registries }).card;
        assert.equal(projected.resourceCosts.sp, FIXTURE.card[charge.chargedField]);
    });

    test(`${charge.name}: the upgrade scorer reads the registries' charged field`, () =>
    {
        const registries = createRegistries({
            ...contentBundle,
            balance: {
                ...contentBundle.balance,
                cardCharge: engineRulesFor(charge),
            },
        });
        const face = CardDefinitionToScoreFace(FIXTURE.card, { registries });
        assert.equal(face.sp, FIXTURE.card[charge.chargedField]);
    });

    test(`${charge.name}: a choice mode prices the fight's charged field`, () =>
    {
        const definition = {
            ...FIXTURE.card,
            choiceModes: [FIXTURE.choiceMode],
        };
        const context = {
            registries: {
                balance: {
                    cardCharge: engineRulesFor(charge),
                },
            },
        };
        const priced = ChoiceModeCard(definition, null, context);
        assert.equal(priced.staminaCost, FIXTURE.card[charge.chargedField]);
    });

    test(`${charge.name}: a profile-owned card projects the charged field`, () =>
    {
        const subject = {
            gameProfile: {
                ...FIXTURE.profileCard,
                content: {
                    cards: [FIXTURE.card],
                },
            },
            balance: {
                cardCharge: engineRulesFor(charge),
            },
        };
        const projected = ProjectGameCardProbe(subject, FIXTURE.card.id);
        assert.equal(projected.resourceCosts.sp, FIXTURE.card[charge.chargedField]);
    });

    test(`${charge.name}: a profile card without the charged field is charged its fallback`, () =>
    {
        const rules = engineRulesFor(charge);
        const fallbackOnly = { ...FIXTURE.card };
        delete fallbackOnly[rules.chargedCostField.sp];
        const subject = {
            gameProfile: {
                ...FIXTURE.profileCard,
                content: {
                    cards: [fallbackOnly],
                },
            },
            balance: {
                cardCharge: rules,
            },
        };
        const projected = ProjectGameCardProbe(subject, FIXTURE.card.id);
        assert.equal(projected.resourceCosts.sp, FIXTURE.card[rules.fallbackCostField]);
    });

    test(`${charge.name}: a gear rule keeps the charged price`, () =>
    {
        const rules = engineRulesFor(charge);
        const geared = ApplyGearCardRules([FIXTURE.gearRule], FIXTURE.card, {}, rules);
        assert.equal(StaminaCostOf(geared, rules), FIXTURE.card[charge.chargedField]);
    });

    test(`${charge.name}: an X cost is never charged as a number`, () =>
    {
        const charged = NumericStaminaCost(
            FIXTURE.variableCard,
            FIXTURE.fallback.missing,
            rulesFor(charge),
        );
        assert.equal(typeof charged, typeof FIXTURE.fallback.missing);
    });

    test(`${charge.name}: the auto-balancer reads the charged field`, () =>
    {
        withAuthoredCharge(charge, () =>
        {
            assert.equal(HeadlessCardFace(FIXTURE.card).sp, FIXTURE.card[charge.chargedField]);
        });
    });

    test(`${charge.name}: an X-cost card is never offered a cost swap`, () =>
    {
        const swap = FIXTURE.variableCostSwap;
        withAuthoredCharge(charge, () =>
        {
            swap.cardIds.forEach((id) =>
            {
                const card = contentBundle.cards.find((candidate) => candidate.id === id);
                assert.ok(card, id);
                const swaps = rolledKinds(card, swap).filter((kind) => kind === swap.stepKind);
                assert.deepEqual(swaps, []);
            });
        });
    });
}

test('a Core game starts when a new charged field falls back to staminaCost', () =>
{
    const charge = FIXTURE.newChargedField;
    const combat = combatFor(charge);
    const expected = FIXTURE.card[charge.overrides.fallbackCostField];
    assert.ok(combat.enemies.length > 0);
    assert.equal(cardPlayCosts(combat, FIXTURE.card.id).stamina, expected);
});

test('an out-of-combat face shows the price of a new charged field', () =>
{
    const charge = FIXTURE.newChargedField;
    const registries = profileRegistriesFor(charge);
    const field = charge.overrides.chargedCostField.sp;
    const card = {
        ...resolveCard(registries, { cardId: FIXTURE.faceCardId }),
        [field]: FIXTURE.newFieldFacePrice,
    };
    assert.equal(FaceCostProfile(registries, card).stamina, FIXTURE.newFieldFacePrice);
});

test('an out-of-combat face shows an X charged field as variable', () =>
{
    const charge = FIXTURE.newChargedField;
    const registries = profileRegistriesFor(charge);
    const field = charge.overrides.chargedCostField.sp;
    const variable = FIXTURE.variableFace;
    const card = {
        ...resolveCard(registries, { cardId: FIXTURE.faceCardId }),
        cost: variable.cost,
        [field]: variable.chargedValue,
    };
    assert.equal(FaceCostProfile(registries, card).variable, true);
});

test('an X in a new charged field spends all held Stamina in a fight', () =>
{
    const variable = FIXTURE.variablePayment;
    const card = {
        ...FIXTURE.card,
        ...variable.fields,
    };
    const combat = combatFor(FIXTURE.newChargedField, card);
    combat.player.stamina = variable.heldStamina;
    assert.equal(cardPlayCosts(combat, card.id).stamina, variable.heldStamina);
});

test('a choice mode keeps an X in a new charged field', () =>
{
    const variable = FIXTURE.variableChoice;
    const card = {
        ...FIXTURE.card,
        ...variable.fields,
    };
    const combat = combatFor(FIXTURE.newChargedField, card);
    combat.player.stamina = variable.heldStamina;
    assert.equal(cardPlayCosts(combat, card.id).stamina, variable.heldStamina);
});

test('a graded ability is charged its derived action price', () =>
{
    const graded = FIXTURE.gradedAbility;
    const [shipped] = FIXTURE.charges;
    const combat = combatFor(shipped);
    const instanceId = `${graded.cardId}.${graded.abilityRank}`;
    combat.piles.hand.push({
        instanceId,
        cardId: graded.cardId,
        abilityRank: graded.abilityRank,
    });
    assert.equal(cardPlayCosts(combat, instanceId).stamina, graded.stamina);
});

function newFieldContext(plays = {})
{
    return {
        registries: {
            balance: {
                cardCharge: engineRulesFor(FIXTURE.newChargedField),
            },
        },
        player: {
            abilityRiders: {
                instanceUsesCombat: plays,
            },
        },
    };
}

test('a rising cost grows a new charged field', () =>
{
    const growth = FIXTURE.costGrowth;
    const instanceId = growth.card.id;
    const context = newFieldContext({ [instanceId]: growth.plays });
    const instance = {
        instanceId,
        cardId: growth.card.id,
    };
    const grown = projectCardBehavior(context, instance, growth.card, { applyGear: false });
    const rules = context.registries.balance.cardCharge;
    assert.equal(grown[rules.chargedCostField.sp], growth.grownPrice);
});

test('a choice mode grows a new charged field', () =>
{
    const growth = FIXTURE.costGrowth;
    const definition = {
        ...growth.card,
        choiceModes: [growth.choiceMode],
    };
    const context = newFieldContext();
    const priced = ChoiceModeCard(definition, growth.choiceMode.id, context);
    const rules = context.registries.balance.cardCharge;
    assert.equal(priced[rules.chargedCostField.sp], growth.grownPrice);
});

test('a new charged field with a fallback offers the shipped upgrades', () =>
{
    const offer = FIXTURE.multiHitOffer;
    const offersFor = (charge) =>
    {
        const registries = createRegistries({
            ...contentBundle,
            balance: {
                ...contentBundle.balance,
                cardCharge: engineRulesFor(charge),
            },
        });
        const limits = {
            ...offer.limits,
            registries,
        };
        return Array.from({ length: offer.rolls }, (unused, index) =>
        {
            const rng = upgradeStepRng(index, offer.seedLabel, 0);
            return rollUpgradeOptions(offer.card, [], 0, rng, limits, offer.count);
        });
    };
    const [shipped] = FIXTURE.charges;
    assert.deepEqual(offersFor(FIXTURE.newChargedField), offersFor(shipped));
});

test('the form reads the charge rules from the file its field names', async () =>
{
    const [switched] = FIXTURE.charges.filter((charge) => Object.keys(charge.overrides).length);
    const loaded = [];
    const store = {
        Load: async (path) => loaded.push(path),
        Root: () => rulesFor(switched),
    };
    const fields = await LoadChargedCostFields(EDITOR_CONFIG.fieldSets[FIXTURE.fieldSet], store);
    assert.deepEqual(loaded, [FIXTURE.chargeRulesFile]);
    assert.ok(fields.some((field) => field.path === switched.chargedField));
});

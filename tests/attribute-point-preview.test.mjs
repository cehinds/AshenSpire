// The preview prices one more attribute point exactly as the live rules and the allocation do.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-point-preview.json' with { type: 'json' };
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import {
    resolveGameProfile,
    applyGameProfileToContent,
    bindGameProfileRegistries,
} from '../src/model/gameProfile.js';
import {
    attributePointGains,
    largestAttributeGain,
    attributeGainSummary,
    AttributeHandReceipts,
} from '../src/model/attributePointPreview.js';
import { progressionStats } from '../src/ui/models/ProgressionInspectionModel.js';
import { fixCoreRules } from '../src/model/fixCoreRulesCache.js';
import { createRunCombat } from './withoutWeaknesses.mjs';
import { createRng } from '../src/engine/rng.js';
import { profileHandSize } from '../src/engine/gameProfileCombat.js';
import { sourceRatingValue } from '../src/model/combatRatings.js';
import { gameProfileEffectiveAttributes } from '../src/model/gameProfileGear.js';
import { withModalDom } from './helpers/dom.mjs';
import { MountRewards } from '../src/ui/screens/reward.js';
import { allocateAttributePoint, rederivePools } from '../src/model/levelup.js';
import { openCharacterSheet } from '../src/ui/screens/characterSheet.js';
import { attributeCardModels } from '../src/model/creationBrief.js';

const { names, stats, attributes, selectors } = fixture;
const REASON = fixture.rederiveReason;
const NUMERIC_SUMMARY = new RegExp(fixture.numericSummaryPattern);
const TRADITION_WORD = new RegExp(fixture.traditionWordPattern);

function build(mutate = null)
{
    const profile = resolveGameProfile(fixture.profile);
    const content = applyGameProfileToContent(contentBundle, profile);
    const registries = bindGameProfileRegistries(createRegistries(content), profile);
    const run = createRunState({
        seed: fixture.seed,
        classId: fixture.classId,
        registries,
    });
    mutate?.(run);
    return { registries, run };
}

function buildLegacy()
{
    const registries = createRegistries(contentBundle);
    const run = createRunState({
        seed: fixture.legacy.seed,
        classId: fixture.legacy.classId,
        registries,
    });
    run.combatExpansionVersion = fixture.legacy.combatExpansionVersion;
    return { registries, run };
}

function ruleRows(run)
{
    return run.derivedStatRuleSnapshot.rules.rules;
}

function coefficient(run, statId, attributeId)
{
    return ruleRows(run)[statId][attributeId];
}

function gainFor(registries, run, attributeId, statId)
{
    return attributePointGains(registries, run, attributeId).find(gain => gain.statId === statId);
}

function gainIds(registries, run, attributeId)
{
    return attributePointGains(registries, run, attributeId).map(gain => gain.statId);
}

function liveHand(registries, run)
{
    const combat = createRunCombat({
        registries,
        run,
        rng: createRng(fixture.seed),
        enemyIds: fixture.enemyIds,
    });
    return profileHandSize(combat);
}

function handCapacity(registries, run)
{
    return AttributeHandReceipts(registries, run).capacity.value;
}

function poolTotals(registries, run)
{
    return {
        [stats.hp]: run.maxHp,
        [stats.mana]: run.maxMana,
        [stats.stamina]: run.maxStamina,
        [stats.handSize]: handCapacity(registries, run),
    };
}

function progressionRow(registries, run, rowId)
{
    return progressionStats(registries, run).rows.find(row => row.id === rowId);
}

function rewardOptions(registries, run)
{
    const { receipt } = fixture;
    return {
        registries,
        run,
        receiptOnly: true,
        onDone()
        {
        },
        onPersist()
        {
        },
        onAllocateStat: id => allocateAttributePoint(registries, run, id),
        rewards: {
            title: receipt.title,
            xpGains: {
                level: receipt.xpLevel,
                tracks: {},
            },
            xpBefore: {
                character: { ...run.level },
                tracks: {},
            },
        },
    };
}

function shownSummaries()
{
    return [...document.querySelectorAll(selectors.summary)].map(node => node.textContent);
}

function assertConsecutivePoint(attributeId, beforePoints)
{
    const { registries, run } = build(character =>
    {
        character.attributes[attributeId] = beforePoints;
        character.level.unspentPoints = 1;
    });
    rederivePools(registries, run, REASON);
    const effectiveBefore = gameProfileEffectiveAttributes(registries, run)[attributeId];
    if (attributeId === attributes.guard)
    {
        assert.equal(effectiveBefore, beforePoints - fixture.heavyArmourAgilityOffset);
    }
    const predicted = new Map(
        attributePointGains(registries, run, attributeId)
            .map(gain => [gain.statId, gain.delta]),
    );
    const before = poolTotals(registries, run);
    assert.equal(progressionRow(registries, run, stats.handSize).value, before[stats.handSize]);
    allocateAttributePoint(registries, run, attributeId);
    assert.equal(gameProfileEffectiveAttributes(registries, run)[attributeId], effectiveBefore + 1);
    const after = poolTotals(registries, run);
    for (const statId of Object.keys(before))
    {
        const label = `${attributeId} ${beforePoints}->${beforePoints + 1}: ${statId}`;
        assert.equal(after[statId] - before[statId], predicted.get(statId) || 0, label);
    }
    assert.equal(progressionRow(registries, run, stats.draw).value, after[stats.handSize]);
}

function assertSavedMagicChannel(channel)
{
    const { savedMagic } = fixture;
    const { registries, run } = build(character =>
    {
        character.attributes[attributes.spell] = savedMagic.spellValue;
        ruleRows(character)[stats.pr] = { ...savedMagic.savedPrRow };
        character.level.unspentPoints = 1;
    });
    const card = {
        school: channel.school,
        combatProfile: savedMagic.combatProfile,
    };
    const live = () =>
    {
        const combat = createRunCombat({
            registries,
            run,
            rng: createRng(fixture.seed),
            enemyIds: fixture.enemyIds,
        });
        return sourceRatingValue(combat, combat.player, stats.pr, undefined, false, card);
    };
    const gain = gainFor(registries, run, attributes.spell, channel.statId);
    assert.equal(gain.before, live());
    const savedCoefficient = savedMagic.savedPrRow[attributes.spell];
    assert.equal(gain.delta, savedCoefficient, `${channel.statId} scales by the saved coefficient`);
    allocateAttributePoint(registries, run, attributes.spell);
    assert.equal(gain.after, live());
}

test(names.leadingGain, () =>
{
    const { registries, run } = build();
    for (const [attributeId, statId] of Object.entries(fixture.leadingGain))
    {
        const gain = largestAttributeGain(registries, run, attributeId);
        assert.equal(gain?.statId, statId, attributeId);
        assert.equal(gain.delta, coefficient(run, statId, attributeId), attributeId);
    }
});

test(names.fullList, () =>
{
    const { registries, run } = build();
    const health = attributePointGains(registries, run, attributes.health);
    const hp = health.find(gain => gain.statId === stats.hp);
    assert.equal(hp?.delta, coefficient(run, stats.hp, attributes.health));
    assert.ok(health.every(gain => gain.delta !== 0));
    assert.ok(attributeGainSummary(health).includes(hp.text));
    assert.ok(coefficient(run, stats.ward, attributes.spell), 'the rules still author a Ward gain');
    assert.ok(!gainIds(registries, run, attributes.spell).includes(stats.ward));
    run.attributes[attributes.spell] = fixture.handProbeValue;
    assert.equal(gainFor(registries, run, attributes.spell, stats.openingHand)?.delta, 1);
    for (const attributeId of [attributes.guard, attributes.spell])
    {
        const ids = gainIds(registries, run, attributeId);
        assert.ok(fixture.hitRollStats.every(statId => !ids.includes(statId)), attributeId);
    }
});

test(names.authoredGain, () =>
{
    const { registries, run } = build(character =>
    {
        const rules = structuredClone(character.derivedStatRuleSnapshot);
        rules.rules.rules[stats.hp][attributes.health] = fixture.authoredHpGain;
        character.derivedStatRuleSnapshot = rules;
    });
    const gain = largestAttributeGain(registries, run, attributes.health);
    assert.equal(gain.delta, fixture.authoredHpGain);
    assert.ok(gain.text.includes(String(fixture.authoredHpGain)));
});

test(names.victoryReceipt, () =>
{
    const { registries, run } = build();
    run.level.unspentPoints = 1;
    withModalDom(() =>
    {
        document.body.classList.add(fixture.receipt.reducedMotionClass);
        const app = document.createElement(fixture.receipt.appTag);
        document.body.append(app);
        MountRewards(app, rewardOptions(registries, run));
        assert.equal(app.querySelector(selectors.inlineAllocation), null, 'no inline panel');
        app.querySelector(selectors.rewardStatPoints).click();
        assert.equal(document.querySelectorAll(selectors.gainBadge).length, 0, 'no numeric badges');
        assert.ok(shownSummaries().includes(fixture.receipt.healthSummary));
    });
});

test(names.allocationNames, () =>
{
    const { registries, run } = build();
    run.level.unspentPoints = 1;
    const expected = progressionStats(registries, run).attributes.map(row => row.face.mainSummary);
    withModalDom(() =>
    {
        const sheet = openCharacterSheet({
            registries,
            run,
            onChange()
            {
            },
        });
        sheet.panel.querySelector(selectors.progressionPoints).click();
        assert.equal(document.querySelectorAll(selectors.gainBadge).length, 0, 'no numeric badges');
        const summaries = shownSummaries();
        assert.deepEqual(summaries, expected);
        assert.ok(summaries.every(text => !NUMERIC_SUMMARY.test(text)));
        sheet.close();
    });
    const cards = attributeCardModels(registries, run.attributes, { gainContext: { run } });
    const health = cards.find(card => card.id === attributes.health);
    const largestHealth = largestAttributeGain(registries, run, attributes.health);
    assert.equal(health.mainGain.text, largestHealth.text);
    assert.ok(cards.every(card => Array.isArray(card.gains)));
});

test(names.blightMana, () =>
{
    const { registries, run } = build(character =>
    {
        character.attributes[attributes.spell] = fixture.blight.spellValue;
        character.level.unspentPoints = 1;
    });
    run.ashenBlight = { milestones: fixture.blight.milestones };
    const predicted = gainFor(registries, run, attributes.spell, stats.mana)?.delta ?? 0;
    // The milestone was injected after birth: settle its one-off bonus first.
    rederivePools(registries, run, REASON);
    const before = run.maxMana;
    allocateAttributePoint(registries, run, attributes.spell);
    assert.equal(run.maxMana - before, predicted, 'preview equals the real allocation');
    assert.equal(predicted, coefficient(run, stats.mana, attributes.spell));
});

test(names.legacyEnergy, () =>
{
    const { legacy } = fixture;
    const core = build();
    assert.ok(!gainIds(core.registries, core.run, legacy.energyAttribute).includes(stats.energy));
    const { registries, run } = buildLegacy();
    run.attributes[legacy.energyAttribute] = legacy.energyThresholdValue;
    rederivePools(registries, run, REASON);
    const predicted = gainFor(registries, run, legacy.energyAttribute, stats.energy);
    run.level.unspentPoints = 1;
    const before = run.energyMax;
    allocateAttributePoint(registries, run, legacy.energyAttribute);
    assert.equal(predicted?.delta, 1);
    assert.equal(run.energyMax - before, predicted.delta);
});

test(names.configuredHand, () =>
{
    const { registries, run } = build();
    run.attributes[attributes.spell] = fixture.handProbeValue;
    const shown = handCapacity(registries, run);
    for (const statId of fixture.handStats)
    {
        const gain = gainFor(registries, run, attributes.spell, statId);
        assert.equal(gain?.delta, 1, `${statId} +1`);
        assert.equal(gain.before, shown, statId);
    }
    assert.equal(gainFor(registries, run, attributes.spell, stats.arcaneMagic)?.delta, 1);
});

test(names.consecutivePoints, () =>
{
    for (const attributeId of fixture.consecutiveAttributes)
    {
        for (const beforePoints of fixture.consecutiveValues)
        {
            assertConsecutivePoint(attributeId, beforePoints);
        }
    }
});

test(names.unarmouredStamina, () =>
{
    for (const beforePoints of fixture.unarmouredAgilityValues)
    {
        const { registries, run } = build(character =>
        {
            character.loadout.sets.armor = [];
            character.attributes[attributes.guard] = beforePoints;
            character.level.unspentPoints = 1;
        });
        rederivePools(registries, run, REASON);
        const expected = coefficient(run, stats.stamina, attributes.guard);
        const effective = gameProfileEffectiveAttributes(registries, run);
        assert.equal(effective[attributes.guard], beforePoints);
        const before = run.maxStamina;
        const predicted = gainFor(registries, run, attributes.guard, stats.stamina);
        assert.equal(predicted?.delta || 0, expected, `${beforePoints} preview`);
        allocateAttributePoint(registries, run, attributes.guard);
        assert.equal(run.maxStamina - before, expected, `${beforePoints} allocation`);
    }
});

test(names.genericMagic, () =>
{
    const { registries, run } = build();
    run.fixCoreRules = structuredClone(fixCoreRules(run));
    delete run.fixCoreRules.spellTraditionsVersion;
    assert.ok(gainIds(registries, run, attributes.martial).includes(stats.pr));
    const spellIds = gainIds(registries, run, attributes.spell);
    assert.ok(!spellIds.includes(stats.arcaneMagic) && !spellIds.includes(stats.divineMagic));
    const rows = progressionStats(registries, run).attributes;
    const spellRow = rows.find(row => row.id === attributes.spell);
    assert.doesNotMatch(spellRow.face.mainSummary, TRADITION_WORD);
});

test(names.handProperty, () =>
{
    const setup = character =>
    {
        character.attributes[attributes.spell] = fixture.handProbeValue;
        character.level.unspentPoints = 1;
    };
    const plain = build(setup);
    const { registries, run } = build(character =>
    {
        setup(character);
        character.itemProps = structuredClone(fixture.handProperty.itemProps);
    });
    const guarded = () => JSON.stringify({
        attributes: run.attributes,
        itemProps: run.itemProps,
        deck: run.deck,
    });
    const protectedState = guarded();
    const shown = handCapacity(registries, run);
    assert.equal(guarded(), protectedState, 'reading the hand never mutates the run');
    assert.equal(shown, handCapacity(plain.registries, plain.run) + fixture.handProperty.bonus);
    assert.equal(shown, liveHand(registries, run));
    const predicted = gainFor(registries, run, attributes.spell, stats.handSize);
    assert.equal(predicted.before, shown);
    assert.equal(predicted.delta, 1);
    allocateAttributePoint(registries, run, attributes.spell);
    assert.equal(handCapacity(registries, run), shown + 1);
    assert.equal(progressionRow(registries, run, stats.handSize).value, liveHand(registries, run));
    assert.equal(progressionRow(registries, run, stats.draw).value, liveHand(registries, run));
});

test(names.savedMagicCoefficient, () =>
{
    for (const channel of fixture.savedMagic.channels)
    {
        assertSavedMagicChannel(channel);
    }
});

test(names.legacyHandRows, () =>
{
    const { registries, run } = buildLegacy();
    const rows = ruleRows(run);
    for (const [statId, patch] of Object.entries(fixture.legacyHandRows.rows))
    {
        Object.assign(rows[statId], patch);
    }
    for (const sample of fixture.legacyHandRows.cases)
    {
        run.attributes[attributes.spell] = sample.value;
        const ids = gainIds(registries, run, attributes.spell);
        const shown = sample.includes.every(statId => ids.includes(statId));
        const hidden = sample.excludes.every(statId => !ids.includes(statId));
        assert.ok(shown, `${sample.value} includes`);
        assert.ok(hidden, `${sample.value} excludes`);
    }
});

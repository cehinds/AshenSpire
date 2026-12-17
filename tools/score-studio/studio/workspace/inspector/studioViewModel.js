// The adapter for the sections only Studio has: the card's upgrade, its appearances, art layers,
// scoring override and score parts as rows { id, label, tip, text, ... }. A row with choices is
// edited through the action id and arguments it names (studioEdits.js); one without is a
// read-out. Nothing here changes the card.
import inspector from '../config/inspector.json' with { type: 'json' };
import appearancesConfig from '../../cardAppearances.json' with { type: 'json' };
import { RankName } from '../../../../../src/model/combatPower.js';
import { StudioText } from '../../../studioText.js';
import { state } from '../../studioState.js';
import { IsTargetlessOp, TARGET_OPTIONS, TargetLabel } from '../../featureDefaults.js';
import { AttributeLabel } from '../../dynamicChoices.js';
import { UpgradeCostOf, UpgradeCostPools } from '../../upgradeEdit.js';
import { AppearancesOf } from '../../cardAppearances.js';
import {
    ArtBackgroundTintPresets,
    ArtLayerList,
    ArtLayersCustomised,
} from '../../cardArtRows.js';
import { EffectName, StatusName } from './effectsViewModel.js';
import { ReadableName } from './readableName.js';

const {
    studioSections,
    effects,
    triggersSection,
} = inspector;
const {
    targetRow,
    triggerUpgrade,
    sectionSubPaths,
    overrideKeys,
    rowIdPrefixes,
    rowIds,
    actions: studioActions,
    wordKeys,
} = studioSections;
const { wordIds: triggerUpgradeWords } = triggerUpgrade;
const PLUS_GLYPH = triggersSection.glyphs.plus;
const STUDIO_TEXT = studioSections.textPath;
const PATH_SEP = studioSections.pathSeparator;
const FIRST_NUMBER = 0;
const CHANGE_ATTRIBUTE_OP = studioSections.changeAttributeOp;
const SIGNED_CHOICE_MIN = studioSections.signedChoiceMin;
const LIMIT_MIN = studioSections.limitMin;
const LIMIT_PER_COMBAT = triggerUpgrade.limitFields.perCombat;
const LIMIT_PER_TURN = triggerUpgrade.limitFields.perTurn;

/** What the rows read from outside the card: the files, the art, the override and the score. */
export const DefaultStudioDeps = Object.freeze({
    upgradeCostOf: UpgradeCostOf,
    baseCostOf: (def, pool) => (pool === UpgradeCostPools.sp
        ? def.staminaCost ?? def.cost ?? FIRST_NUMBER
        : def.manaCost ?? FIRST_NUMBER),
    appearancesOf: AppearancesOf,
    layersOf: ArtLayerList,
    layersCustomised: ArtLayersCustomised,
    tintPresetsOf: ArtBackgroundTintPresets,
    overrideOf: (def) => def.scoringOverride || state.scoring.overrides?.[def.id] || null,
    maxRank: () => state.scoring.rank?.maxRank ?? FIRST_NUMBER,
    rankNameOf: RankName,
});

function studioWords(path, tokens)
{
    return StudioText([STUDIO_TEXT, path].join(PATH_SEP), tokens);
}

function numberChoices(max)
{
    return Array.from(
        { length: max + 1 },
        (unused, value) => (
            {
                value,
                label: String(value),
            }
        ),
    );
}

function rangeTo(max)
{
    return {
        min: FIRST_NUMBER,
        max,
    };
}

function valueFieldOf(effect)
{
    return studioSections.valueFields.find((field) => Number.isFinite(effect[field]));
}

function upgradeEffectName(effect)
{
    if (effect.op === effects.statusOp)
    {
        return StatusName(effect.status);
    }
    if (effect.op === CHANGE_ATTRIBUTE_OP && effect.attribute)
    {
        return AttributeLabel(effect.attribute);
    }
    return EffectName(effect.op);
}

function targetChoices(current)
{
    const targets = TARGET_OPTIONS.includes(current)
        ? TARGET_OPTIONS
        : [...TARGET_OPTIONS, current];
    return targets.map((target) => (
        {
            value: target,
            label: TargetLabel(target),
        }
    ));
}

function upgradeTargetRow(effect, index)
{
    if (IsTargetlessOp(effect.op))
    {
        return null;
    }
    const name = upgradeEffectName(effect);
    const current = effect.target || TARGET_OPTIONS[FIRST_NUMBER];
    return {
        id: `${targetRow.idPrefix}${index}`,
        label: studioWords(targetRow.labelKey, { name }),
        tip: studioWords(targetRow.tipKey, { name }),
        text: TargetLabel(current),
        value: current,
        choices: targetChoices(current),
        action: targetRow.action,
        args: [index],
        changed: targetRow.changedKey,
    };
}

function upgradeEffectRow(effect, index)
{
    const field = valueFieldOf(effect);
    if (!field)
    {
        return null;
    }
    const name = upgradeEffectName(effect);
    return {
        id: `${rowIdPrefixes.effect}${index}`,
        label: name,
        tip: studioWords(wordKeys.upgradeValueTip, { name }),
        text: String(effect[field]),
        value: effect[field],
        choices: numberChoices(studioSections.countMax),
        allowNumber: true,
        range: rangeTo(studioSections.countMax),
        removeIndex: index,
        action: studioActions.upgradeValue,
        args: [index, field],
        changed: wordKeys.upgradeChanged,
    };
}

function upgradeCostRow(def, pool, deps)
{
    const value = deps.upgradeCostOf(def, pool);
    const label = studioWords([sectionSubPaths.upgrade, pool].join(PATH_SEP));
    const sameText = studioWords(wordKeys.upgradeSame);
    return {
        id: `${rowIdPrefixes.cost}${pool}`,
        label,
        tip: studioWords(wordKeys.upgradeCostTip, {
            pool: label,
            base: deps.baseCostOf(def, pool),
        }),
        text: value === null
            ? sameText
            : String(value),
        value,
        choices: [
            { value: null, label: sameText },
            ...numberChoices(studioSections.costMax),
        ],
        allowNumber: true,
        range: rangeTo(studioSections.costMax),
        action: studioActions.upgradeCost,
        args: [pool],
        changed: wordKeys.upgradeChanged,
    };
}

function positiveNumberChoices(max)
{
    return Array.from(
        { length: max },
        (unused, index) => (
            {
                value: index + 1,
                label: String(index + 1),
            }
        ),
    );
}

function signedNumberChoices(max)
{
    const choices = [];
    for (let value = SIGNED_CHOICE_MIN; value <= max; value += 1)
    {
        if (value === FIRST_NUMBER)
        {
            continue;
        }
        choices.push({
            value,
            label: value > FIRST_NUMBER
                ? `${PLUS_GLYPH}${value}`
                : String(value),
        });
    }
    return choices;
}

function upgradeTriggerEffectRow(effect, triggerIndex, doIndex)
{
    const field = valueFieldOf(effect);
    if (!field)
    {
        return null;
    }
    const name = upgradeEffectName(effect);
    const displayIndex = triggerIndex + LIMIT_MIN;
    const isSigned = effect.op === CHANGE_ATTRIBUTE_OP;
    const rawValue = effect[field];
    const label = studioWords(triggerUpgradeWords.effectLabel, {
        index: displayIndex,
        name,
    });
    return {
        id: `${triggerUpgrade.prefix}${triggerIndex}${triggerUpgrade.doSegment}${doIndex}`,
        label,
        tip: studioWords(triggerUpgradeWords.effectTip, {
            index: displayIndex,
            name,
        }),
        text: isSigned && rawValue > FIRST_NUMBER
            ? `${PLUS_GLYPH}${rawValue}`
            : String(rawValue),
        value: rawValue,
        choices: isSigned
            ? signedNumberChoices(studioSections.countMax)
            : numberChoices(studioSections.countMax),
        allowNumber: true,
        range: isSigned
            ? {
                min: -studioSections.countMax,
                max: studioSections.countMax,
            }
            : rangeTo(studioSections.countMax),
        action: triggerUpgrade.valueAction,
        args: [triggerIndex, doIndex, field],
        changed: triggerUpgrade.changedKey,
    };
}

function upgradeTriggerLimitRow(trigger, baseTrigger, triggerIndex, limitKind)
{
    const isCombat = limitKind === LIMIT_PER_COMBAT;
    const hasCurrent = isCombat
        ? Boolean(trigger.once || trigger[LIMIT_PER_COMBAT])
        : Boolean(trigger[LIMIT_PER_TURN]);
    const hasBase = isCombat
        ? Boolean(baseTrigger?.once || baseTrigger?.[LIMIT_PER_COMBAT])
        : Boolean(baseTrigger?.[LIMIT_PER_TURN]);
    if (!hasCurrent && !hasBase)
    {
        return null;
    }
    const current = isCombat
        ? (trigger[LIMIT_PER_COMBAT] ?? (trigger.once ? LIMIT_MIN : null))
        : (trigger[LIMIT_PER_TURN] ?? null);
    const displayIndex = triggerIndex + LIMIT_MIN;
    const labelKey = isCombat
        ? triggerUpgradeWords.limitCombatLabel
        : triggerUpgradeWords.limitTurnLabel;
    const tipKey = isCombat
        ? triggerUpgradeWords.limitCombatTip
        : triggerUpgradeWords.limitTurnTip;
    const unlimitedText = studioWords(triggerUpgradeWords.unlimited);
    return {
        id: `${triggerUpgrade.prefix}${triggerIndex}${triggerUpgrade.limitSeparator}${limitKind}`,
        label: studioWords(labelKey, { index: displayIndex }),
        tip: studioWords(tipKey, { index: displayIndex }),
        text: current === null
            ? unlimitedText
            : String(current),
        value: current,
        choices: [
            {
                value: null,
                label: unlimitedText,
            },
            ...positiveNumberChoices(studioSections.countMax),
        ],
        allowNumber: true,
        range: {
            min: LIMIT_MIN,
            max: studioSections.countMax,
        },
        action: triggerUpgrade.limitAction,
        args: [triggerIndex, limitKind],
        changed: triggerUpgrade.changedKey,
    };
}

function upgradeTriggerRows(def)
{
    const triggers = def.upgrade?.triggers ?? def.triggers ?? [];
    if (!triggers.length)
    {
        return [];
    }
    const baseTriggers = def.triggers || [];
    return triggers.flatMap((trigger, triggerIndex) =>
    {
        const baseTrigger = baseTriggers[triggerIndex];
        const effectRows = (trigger?.do || [])
            .map((effect, doIndex) => upgradeTriggerEffectRow(effect, triggerIndex, doIndex))
            .filter(Boolean);
        const turnLimitRow = upgradeTriggerLimitRow(
            trigger,
            baseTrigger,
            triggerIndex,
            LIMIT_PER_TURN,
        );
        const combatLimitRow = upgradeTriggerLimitRow(
            trigger,
            baseTrigger,
            triggerIndex,
            LIMIT_PER_COMBAT,
        );
        const rows = [...effectRows];
        if (turnLimitRow)
        {
            rows.push(turnLimitRow);
        }
        if (combatLimitRow)
        {
            rows.push(combatLimitRow);
        }
        return rows;
    });
}

/** The upgrade's rows: each changed effect's number and target, trigger upgrades, then the SP and MP cost. */
export function UpgradeRows(def, deps = DefaultStudioDeps)
{
    const changed = (def.upgrade?.effects || [])
        .flatMap((effect, index) => [
            upgradeEffectRow(effect, index),
            upgradeTargetRow(effect, index),
        ])
        .filter(Boolean);
    const triggers = upgradeTriggerRows(def);
    const costs = studioSections.costPools.map((pool) => upgradeCostRow(def, pool, deps));
    return [...changed, ...triggers, ...costs];
}

function starterLabel(entry)
{
    if (entry.isShared)
    {
        return StudioText(appearancesConfig.text.sharedLabel);
    }
    const key = `${appearancesConfig.classTextPrefix}${entry.key}`;
    const words = StudioText(key);
    return words === key
        ? entry.key
        : words;
}

function deckText(decks)
{
    if (!decks.length)
    {
        return studioWords(wordKeys.appearancesNone);
    }
    return decks
        .map((deck) => deck.copies > 1
            ? studioWords(wordKeys.appearancesDeckCopies, {
                name: deck.name,
                count: deck.copies,
            })
            : deck.name)
        .join(studioSections.poolSeparator);
}

function poolText(pools)
{
    if (!pools.length)
    {
        return studioWords(wordKeys.appearancesNone);
    }
    return pools
        .map((pool) => studioWords(wordKeys.appearancesPoolEntry, {
            pool: ReadableName(pool.poolId),
            key: pool.tagKey || pool.scopeKey,
        }))
        .join(studioSections.poolSeparator);
}

function starterRow(entry)
{
    const name = starterLabel(entry);
    return {
        id: `${rowIdPrefixes.starter}${entry.key}`,
        label: studioWords(wordKeys.appearancesStarter, { name }),
        tip: studioWords(wordKeys.appearancesStarterTip, { name }),
        text: String(entry.copies),
        value: entry.copies,
        choices: numberChoices(studioSections.copiesMax),
        allowNumber: false,
        action: studioActions.starterCopies,
        args: [entry.key],
        changed: wordKeys.appearancesChanged,
        changedOne: studioSections.starter.changedOne,
        undoable: false,
        confirm: {
            ...studioSections.starter.confirm,
            tokens: {
                deck: name,
                file: appearancesConfig.files.starterDeck,
            },
        },
    };
}

/** Where the card is used: its custom decks, a copies row per starter deck and its pools. */
export function AppearanceRows(def, deps = DefaultStudioDeps)
{
    const found = deps.appearancesOf(def);
    return [
        {
            id: rowIds.decks,
            label: studioWords(wordKeys.appearancesDecks),
            tip: studioWords(wordKeys.appearancesDecksTip),
            text: deckText(found.decks),
        },
        ...found.starterDecks.map(starterRow),
        {
            id: rowIds.pools,
            label: studioWords(wordKeys.appearancesPools),
            tip: studioWords(wordKeys.appearancesPoolsTip),
            text: poolText(found.cardPools),
        },
    ];
}

function tintChoicesOf(layer, deps)
{
    const artCfg = studioSections.art;
    const keys = artCfg.textKeys;
    const presets = deps.tintPresetsOf?.() ?? [];
    const bg = layer.backgroundColor || {};
    const autoSwatch = bg.defaultColor || artCfg.tintAutoFallbackColor;
    const presetChoices = presets.map((preset) => (
        {
            value: preset.color,
            label: studioWords(artCfg.tintPresetPrefix + preset.id),
            hint: preset.color,
            swatch: preset.color,
        }
    ));
    return [
        {
            value: undefined,
            label: StudioText(keys.tintAutoFull),
            swatch: autoSwatch,
        },
        {
            value: artCfg.tintNoneValue,
            label: StudioText(keys.tintNoneFull),
            swatch: artCfg.tintNoneValue,
        },
        ...presetChoices,
    ];
}

function tintLabelFor(bg, choices)
{
    const artCfg = studioSections.art;
    const keys = artCfg.textKeys;
    if (bg.value === undefined)
    {
        return StudioText(keys.tintAuto);
    }
    if (bg.value === artCfg.tintNoneValue)
    {
        return StudioText(keys.tintNone);
    }
    const matched = choices.find((choice) =>
        typeof choice.value === artCfg.stringType
        && choice.value.toLowerCase() === bg.value.toLowerCase());
    return matched
        ? matched.label.split(artCfg.tintLabelSeparator)[FIRST_NUMBER]
        : bg.value;
}

function backgroundTintOf(layer, deps)
{
    if (!layer.isBackground && !layer.backgroundColor)
    {
        return null;
    }
    const bg = layer.backgroundColor || {};
    const choices = tintChoicesOf(layer, deps);
    return {
        value: bg.value,
        defaultColor: bg.defaultColor ?? null,
        effectiveColor: bg.effectiveColor ?? null,
        label: tintLabelFor(bg, choices),
        tip: StudioText(studioSections.art.textKeys.tintTip),
        choices,
    };
}

function defaultLayerTransform(layer)
{
    const base = studioSections.art.defaultTransform;
    return {
        ...base,
        opacity: layer.defaultOpacity ?? base.opacity,
    };
}

function artLayerRow(layer, shownChoices, deps)
{
    const artCfg = studioSections.art;
    const baseTransform = defaultLayerTransform(layer);
    const transform = layer.transform
        ? {
            ...baseTransform,
            ...layer.transform,
        }
        : baseTransform;
    const source = layer.source || artCfg.defaultSource;
    return {
        id: `${rowIdPrefixes.layer}${layer.id}`,
        layerId: layer.id,
        label: layer.label,
        tip: layer.canHide
            ? studioWords(wordKeys.artTip, { name: layer.label })
            : studioWords(wordKeys.artLockedTip, { name: layer.label }),
        text: layer.shown
            ? studioWords(wordKeys.artShown)
            : studioWords(wordKeys.artHidden),
        value: layer.shown,
        choices: shownChoices,
        locked: !layer.canHide,
        action: studioActions.artShown,
        args: [layer.id],
        changed: wordKeys.artChanged,
        fixed: Boolean(layer.fixed),
        isBackground: Boolean(layer.isBackground),
        isCustom: Boolean(layer.isCustom),
        isLocked: Boolean(layer.isLocked),
        source,
        sourceLabel: studioWords(artCfg.sourcePrefix + source),
        sourceTip: studioWords(artCfg.sourceTipPrefix + source),
        box: layer.box || null,
        gripTip: layer.fixed
            ? studioWords(wordKeys.artGripFixedTip)
            : studioWords(wordKeys.artGripTip),
        defaultOpacity: baseTransform.opacity,
        transform,
        hasTransform: Boolean(layer.hasTransform),
        backgroundTint: backgroundTintOf(layer, deps),
        asset: {
            value: layer.ownAsset ?? null,
            effectiveId: layer.assetId ?? null,
            name: layer.assetName ?? '',
            thumbUrl: layer.thumbUrl ?? null,
            choices: layer.assetChoices ?? [],
            tip: studioWords(wordKeys.artAssetTip, {
                name: layer.label,
                asset: layer.assetName,
            }),
            changed: wordKeys.artAssetChanged,
        },
    };
}

/** One row per art layer, top first, each Shown or Hidden, with its asset and thumbnail. */
export function ArtRows(def, deps = DefaultStudioDeps)
{
    const shownChoices = [
        { value: true, label: studioWords(wordKeys.artShown) },
        { value: false, label: studioWords(wordKeys.artHidden) },
    ];
    return deps.layersOf(def).map((layer) => artLayerRow(layer, shownChoices, deps));
}

/** The Reset to default layers row; it has something to drop only once the card holds choices. */
export function ArtResetRow(def, deps = DefaultStudioDeps)
{
    const customised = Boolean(deps.layersCustomised?.(def));
    return {
        id: rowIds.artReset,
        label: studioWords(wordKeys.artResetLabel),
        text: studioWords(wordKeys.artReset),
        tip: customised
            ? studioWords(wordKeys.artResetTip)
            : studioWords(wordKeys.artResetOffTip),
        disabled: !customised,
        action: studioActions.artReset,
        args: [],
        changed: wordKeys.artResetDone,
    };
}

function rankChoices(deps)
{
    return [
        { value: null, label: studioWords(wordKeys.overrideAuto) },
        ...numberChoices(deps.maxRank()).map((choice) => (
            {
                value: choice.value,
                label: deps.rankNameOf(choice.value),
            }
        )),
    ];
}

function overrideRow(key, values)
{
    const baseKey = [sectionSubPaths.override, key].join(PATH_SEP);
    return {
        id: key,
        label: studioWords(baseKey),
        tip: studioWords(`${baseKey}${wordKeys.tipSuffix}`),
        ...values,
        action: studioActions.override,
        args: [key],
        changed: studioSections.overrideChanged[key] ?? studioSections.overrideChanged.default,
    };
}

/** The override switch and, while it is on, the rank and CP it fixes. */
export function OverrideRows(def, deps = DefaultStudioDeps)
{
    const override = deps.overrideOf(def);
    const onLabel = studioWords(wordKeys.overrideOn);
    const offLabel = studioWords(wordKeys.overrideOff);
    const autoLabel = studioWords(wordKeys.overrideAuto);
    const switchRow = overrideRow(overrideKeys.enabled, {
        text: override
            ? onLabel
            : offLabel,
        value: Boolean(override),
        choices: [
            { value: true, label: onLabel },
            { value: false, label: offLabel },
        ],
    });
    if (!override)
    {
        return [switchRow];
    }
    const rank = Number.isInteger(override.rank)
        ? override.rank
        : null;
    const cp = Number.isFinite(override.cp)
        ? override.cp
        : null;
    return [
        switchRow,
        overrideRow(overrideKeys.rank, {
            text: rank === null
                ? autoLabel
                : deps.rankNameOf(rank),
            value: rank,
            choices: rankChoices(deps),
        }),
        overrideRow(overrideKeys.cp, {
            text: cp === null
                ? autoLabel
                : String(cp),
            value: cp,
            choices: [{ value: null, label: autoLabel }],
            allowNumber: true,
        }),
    ];
}

export { PartRows } from './scorePartsRows.js';

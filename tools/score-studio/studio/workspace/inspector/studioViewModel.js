// The adapter for the sections only Studio has: the card's upgrade, its appearances, art layers,
// scoring override and score parts as rows { id, label, tip, text, ... }. A row with choices is
// edited through the action id and arguments it names (studioEdits.js); one without is a
// read-out. Nothing here changes the card.
import inspector from '../config/inspector.json' with { type: 'json' };
import appearancesConfig from '../../cardAppearances.json' with { type: 'json' };
import { RankName } from '../../../../../src/model/combatPower.js';
import { StudioText } from '../../../studioText.js';
import { state } from '../../studioState.js';
import { ScoreCardEntry } from '../../cardModel.js';
import { DescribePartKey, FeatureTitleText } from '../../featureText.js';
import { FormatScore } from '../../inspectorScore.js';
import { PartsWithAreaSplit } from '../../scorePartsSplit.js';
import { IsTargetlessOp, TARGET_OPTIONS, TargetLabel } from '../../featureDefaults.js';
import { UpgradeCostOf, UpgradeCostPools } from '../../upgradeEdit.js';
import { AppearancesOf } from '../../cardAppearances.js';
import { ArtLayerList, ArtLayersCustomised } from '../../cardArtRows.js';
import { EffectName, StatusName } from './effectsViewModel.js';

const { studioSections, effects } = inspector;
const { targetRow } = studioSections;
const STUDIO_TEXT = 'workspaceInspector.studio';
const FIRST_NUMBER = 0;
const NO_PARTS = {};

/** What the rows read from outside the card: the files, the art, the override and the score. */
export const DefaultStudioDeps = Object.freeze({
    upgradeCostOf: UpgradeCostOf,
    baseCostOf: (def, pool) => (pool === UpgradeCostPools.sp
        ? def.staminaCost ?? def.cost ?? FIRST_NUMBER
        : def.manaCost ?? FIRST_NUMBER),
    appearancesOf: AppearancesOf,
    layersOf: ArtLayerList,
    layersCustomised: ArtLayersCustomised,
    overrideOf: (def) => def.scoringOverride || state.scoring.overrides?.[def.id] || null,
    maxRank: () => state.scoring.rank?.maxRank ?? FIRST_NUMBER,
    scoreOf: (def) => ScoreCardEntry(def),
    partsOf: (scored) => PartsWithAreaSplit(scored, state.scoring) || NO_PARTS,
    partTipOf: (key) =>
    {
        const info = DescribePartKey(key);
        return info
            ? FeatureTitleText(info)
            : '';
    },
    formatScore: FormatScore,
    rankNameOf: RankName,
});

function studioWords(path, tokens)
{
    return StudioText(`${STUDIO_TEXT}.${path}`, tokens);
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
    return studioSections.valueFields
        .find((field) => typeof effect[field] === 'number' && Number.isFinite(effect[field]));
}

function upgradeEffectName(effect)
{
    return effect.op === effects.statusOp
        ? StatusName(effect.status)
        : EffectName(effect.op);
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
        id: `effect:${index}`,
        label: name,
        tip: studioWords('upgrade.valueTip', { name }),
        text: String(effect[field]),
        value: effect[field],
        choices: numberChoices(studioSections.countMax),
        allowNumber: true,
        range: rangeTo(studioSections.countMax),
        action: 'upgradeValue',
        args: [index, field],
        changed: 'upgrade.changed',
    };
}

function upgradeCostRow(def, pool, deps)
{
    const value = deps.upgradeCostOf(def, pool);
    const label = studioWords(`upgrade.${pool}`);
    return {
        id: `cost:${pool}`,
        label,
        tip: studioWords('upgrade.costTip', { pool: label, base: deps.baseCostOf(def, pool) }),
        text: value === null
            ? studioWords('upgrade.same')
            : String(value),
        value,
        choices: [
            { value: null, label: studioWords('upgrade.same') },
            ...numberChoices(studioSections.costMax),
        ],
        allowNumber: true,
        range: rangeTo(studioSections.costMax),
        action: 'upgradeCost',
        args: [pool],
        changed: 'upgrade.changed',
    };
}

/** The upgrade's rows: each changed effect's number and target, then the SP and MP cost. */
export function UpgradeRows(def, deps = DefaultStudioDeps)
{
    const changed = (def.upgrade?.effects || [])
        .flatMap((effect, index) => [
            upgradeEffectRow(effect, index),
            upgradeTargetRow(effect, index),
        ])
        .filter(Boolean);
    const costs = studioSections.costPools.map((pool) => upgradeCostRow(def, pool, deps));
    return [...changed, ...costs];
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
        return studioWords('appearances.none');
    }
    return decks
        .map((deck) => deck.copies > 1
            ? studioWords('appearances.deckCopies', { name: deck.name, count: deck.copies })
            : deck.name)
        .join(studioSections.poolSeparator);
}

function poolText(pools)
{
    if (!pools.length)
    {
        return studioWords('appearances.none');
    }
    return pools
        .map((pool) => studioWords('appearances.poolEntry', {
            pool: pool.poolId,
            key: pool.tagKey || pool.scopeKey,
        }))
        .join(studioSections.poolSeparator);
}

function starterRow(entry)
{
    const name = starterLabel(entry);
    return {
        id: `starter:${entry.key}`,
        label: studioWords('appearances.starter', { name }),
        tip: studioWords('appearances.starterTip', { name }),
        text: String(entry.copies),
        value: entry.copies,
        choices: numberChoices(studioSections.copiesMax),
        allowNumber: false,
        action: 'starterCopies',
        args: [entry.key],
        changed: 'appearances.changed',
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
            id: 'decks',
            label: studioWords('appearances.decks'),
            tip: studioWords('appearances.decksTip'),
            text: deckText(found.decks),
        },
        ...found.starterDecks.map(starterRow),
        {
            id: 'pools',
            label: studioWords('appearances.pools'),
            tip: studioWords('appearances.poolsTip'),
            text: poolText(found.cardPools),
        },
    ];
}

function artLayerRow(layer, shownChoices)
{
    return {
        id: `layer:${layer.id}`,
        layerId: layer.id,
        label: layer.label,
        tip: layer.canHide
            ? studioWords('art.tip', { name: layer.label })
            : studioWords('art.lockedTip', { name: layer.label }),
        text: layer.shown
            ? studioWords('art.shown')
            : studioWords('art.hidden'),
        value: layer.shown,
        choices: shownChoices,
        locked: !layer.canHide,
        action: 'artShown',
        args: [layer.id],
        changed: 'art.changed',
        fixed: Boolean(layer.fixed),
        gripTip: layer.fixed
            ? studioWords('art.gripFixedTip')
            : studioWords('art.gripTip'),
        asset: {
            value: layer.ownAsset ?? null,
            name: layer.assetName ?? '',
            thumbUrl: layer.thumbUrl ?? null,
            choices: layer.assetChoices ?? [],
            tip: studioWords('art.assetTip', { name: layer.label, asset: layer.assetName }),
            changed: 'art.assetChanged',
        },
    };
}

/** One row per art layer, top first, each Shown or Hidden, with its asset and thumbnail. */
export function ArtRows(def, deps = DefaultStudioDeps)
{
    const shownChoices = [
        { value: true, label: studioWords('art.shown') },
        { value: false, label: studioWords('art.hidden') },
    ];
    return deps.layersOf(def).map((layer) => artLayerRow(layer, shownChoices));
}

/** The Reset to default layers row; it has something to drop only once the card holds choices. */
export function ArtResetRow(def, deps = DefaultStudioDeps)
{
    const customised = Boolean(deps.layersCustomised?.(def));
    return {
        id: 'art:reset',
        label: studioWords('art.resetLabel'),
        text: studioWords('art.reset'),
        tip: customised
            ? studioWords('art.resetTip')
            : studioWords('art.resetOffTip'),
        disabled: !customised,
        action: 'artReset',
        args: [],
        changed: 'art.resetDone',
    };
}

function rankChoices(deps)
{
    return [
        { value: null, label: studioWords('override.auto') },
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
    return {
        id: key,
        label: studioWords(`override.${key}`),
        tip: studioWords(`override.${key}Tip`),
        ...values,
        action: 'override',
        args: [key],
        changed: 'override.changed',
    };
}

/** The override switch and, while it is on, the rank and CP it fixes. */
export function OverrideRows(def, deps = DefaultStudioDeps)
{
    const override = deps.overrideOf(def);
    const switchRow = overrideRow('enabled', {
        text: override
            ? studioWords('override.on')
            : studioWords('override.off'),
        value: Boolean(override),
        choices: [
            { value: true, label: studioWords('override.on') },
            { value: false, label: studioWords('override.off') },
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
        overrideRow('rank', {
            text: rank === null
                ? studioWords('override.auto')
                : deps.rankNameOf(rank),
            value: rank,
            choices: rankChoices(deps),
        }),
        overrideRow('cp', {
            text: cp === null
                ? studioWords('override.auto')
                : String(cp),
            value: cp,
            choices: [{ value: null, label: studioWords('override.auto') }],
            allowNumber: true,
        }),
    ];
}

/** The CP and rank, then each part of the score that is not zero, the biggest first. */
export function PartRows(def, deps = DefaultStudioDeps)
{
    const scored = deps.scoreOf(def);
    const parts = Object.entries(deps.partsOf(scored))
        .filter(([, value]) => deps.formatScore(value) !== deps.formatScore(FIRST_NUMBER))
        .sort(([, first], [, second]) => Math.abs(second) - Math.abs(first));
    return [
        {
            id: studioSections.scoreRowIds.cp,
            label: studioWords('scoreParts.cp'),
            tip: studioWords('scoreParts.cpTip'),
            text: String(Math.round(scored.cp)),
        },
        {
            id: studioSections.scoreRowIds.rank,
            label: studioWords('scoreParts.rank'),
            tip: studioWords('scoreParts.rankTip'),
            text: deps.rankNameOf(scored.rank),
        },
        ...parts.map(([key, value]) => (
            {
                id: `part:${key}`,
                label: key,
                tip: deps.partTipOf(key),
                text: deps.formatScore(value),
            }
        )),
    ];
}

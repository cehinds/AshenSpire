// The spoils strip of the one victory screen: what a won fight paid, drawn above the card choice.
// Presentation only. Every number comes from the saved victory receipt (cinders, stones, XP gains),
// so a reload shows the same strip and nothing is paid or recomputed here.
import { el } from '../kit/index.js';
import { t } from '../strings.js';
import { rewardProgress } from '../../model/rewardprogress.js';
import { orderedXpRows, scopeXpProgress } from '../../model/rewardXpPresentation.js';
import { smithingStoneRowCopy, smithingStonesPaid } from '../../model/rewardplan.js';
import { LevelUpPointsButton } from './progressionCards.js';

const PERCENT_FULL = 100;
const FRACTION_FULL = 1;
const BAR_CLASS = 'rp-bar rp-layered-bar';
const BAR_READY_CLASS = 'rp-bar-ready';
const BAR_ROLE = 'progressbar';
const BAR_MIN_VALUE = '0';
const BAR_ANIMATE_OFF = '0';
const CLASSES = {
    under: 'rp-under',
    over: 'rp-over',
    barText: 'rp-bar-text',
    row: 'reward-progress-row',
    name: 'rp-name',
    level: 'rp-level',
    next: 'rp-next',
    gain: 'rp-gain',
    cinders: 'spoils-line spoils-cinders',
    stone: 'spoils-line spoils-stone',
    strip: 'victory-spoils',
    progress: 'reward-progress',
    progressList: 'reward-progress-list',
    points: 'spoils-points',
};
const TEXT_IDS = {
    xp: 'reward.progress.xp',
    barText: 'reward.progress.barText',
    character: 'reward.progress.character',
    level: 'reward.progress.level',
    capped: 'reward.progress.capped',
    next: 'reward.progress.next',
    gained: 'reward.progress.gained',
    cinders: 'reward.spoils.cinders',
    stripLabel: 'reward.spoils.aria',
    progressHeading: 'reward.progress.heading',
};

function barClass(row)
{
    return row.fraction >= FRACTION_FULL
        ? `${BAR_CLASS} ${BAR_READY_CLASS}`
        : BAR_CLASS;
}

function barLayers(target)
{
    const under = el('span', { class: CLASSES.under });
    const over = el('span', { class: CLASSES.over });
    under.style.width = `${target}%`;
    over.style.width = `${target}%`;
    return [
        under,
        over,
    ];
}

function barWords(
    row,
    shown,
    total,
)
{
    const barText = t(
        TEXT_IDS.barText,
        {
            shown,
            total,
        },
    );
    const barLabel = t(
        TEXT_IDS.xp,
        {
            xp: shown,
            next: total,
            level: row.level + 1,
        },
    );
    return {
        barText,
        barLabel,
    };
}

function xpBar(
    row,
    shown,
    total,
)
{
    const target = Math.max(0, Math.min(PERCENT_FULL, row.fraction * PERCENT_FULL));
    const [under, over] = barLayers(target);
    const { barText, barLabel } = barWords(
        row,
        shown,
        total,
    );
    return el(
        'div',
        {
            class: barClass(row),
            role: BAR_ROLE,
            'aria-valuemin': BAR_MIN_VALUE,
            'aria-valuemax': String(total),
            'aria-valuenow': String(shown),
            'aria-label': barLabel,
            dataset: {
                animate: BAR_ANIMATE_OFF,
                target: String(target),
                track: row.id,
                kind: row.kind,
            },
        },
        [
            under,
            over,
            el('span', { class: CLASSES.barText, text: barText }),
        ],
    );
}

function nextLevelText(row)
{
    return row.capped
        ? t(TEXT_IDS.capped)
        : t(TEXT_IDS.next, { level: row.level + 1 });
}

function gainNode(row)
{
    if (!row.gained)
    {
        return null;
    }
    return el(
        'span',
        {
            class: CLASSES.gain,
            text: t(TEXT_IDS.gained, { xp: row.gained }),
        },
    );
}

function xpRow(row)
{
    const shown = Math.min(row.xp, row.xpToNext || row.xp);
    const total = row.xpToNext || row.xp;
    const bar = xpBar(
        row,
        shown,
        total,
    );
    const levelText = t(TEXT_IDS.level, { level: row.level });
    return el(
        'li',
        {
            class: CLASSES.row,
            dataset: {
                kind: row.kind,
                track: row.id,
                gained: String(row.gained),
            },
        },
        [
            el('span', { class: CLASSES.name, text: t(TEXT_IDS.character) }),
            el('span', { class: CLASSES.level, text: levelText }),
            bar,
            el('span', { class: CLASSES.next, text: nextLevelText(row) }),
            gainNode(row),
        ],
    );
}

function cinderLine(cinders)
{
    const text = t(
        TEXT_IDS.cinders,
        {
            gained: cinders.gained,
            total: cinders.total,
        },
    );
    return el(
        'p',
        {
            class: CLASSES.cinders,
            dataset: {
                gained: String(cinders.gained),
            },
            text,
        },
    );
}

function spoilsLines(receipt)
{
    const lines = [];
    if (receipt.cinders && Number.isFinite(receipt.cinders.gained))
    {
        lines.push(cinderLine(receipt.cinders));
    }
    if (smithingStonesPaid(receipt.smithingStoneReceipt))
    {
        const stoneTitle = smithingStoneRowCopy(receipt.smithingStoneReceipt, t).title;
        lines.push(el('p', { class: CLASSES.stone, text: stoneTitle }));
    }
    return lines;
}

function progressRows(
    registries,
    run,
    receipt,
)
{
    if (!receipt.xpGains)
    {
        return [];
    }
    const progress = scopeXpProgress(rewardProgress(
        registries,
        run,
        receipt.xpGains,
        { maxSkills: Infinity },
    ));
    return orderedXpRows(progress);
}

function progressSection(rows)
{
    if (!rows.length)
    {
        return null;
    }
    return el(
        'section',
        {
            class: CLASSES.progress,
            'aria-label': t(TEXT_IDS.progressHeading),
        },
        [
            el(
                'ul',
                { class: CLASSES.progressList },
                rows.map(xpRow),
            ),
        ],
    );
}

// The attribute points: a compact control, never a gate. It opens the level-up modal;
// ignoring it banks the points (the Armoury spends them later).
function pointsSpender(
    registries,
    run,
    {
        settings,
        onAllocateStat,
        onPersist,
    },
)
{
    const spender = el('div', { class: CLASSES.points });
    const draw = () =>
    {
        const points = LevelUpPointsButton(
            registries,
            run,
            {
                settings,
                onAllocateStat,
                onChange: () =>
                {
                    onPersist?.();
                    draw();
                },
            },
        );
        spender.replaceChildren(
            ...(points
                ? [points]
                : []),
        );
    };
    draw();
    return spender;
}

/**
 * VictorySpoils(registries, run, receipt, { settings, onAllocateStat, onPersist }) → the strip.
 * Lines, in order: Cinders +n (total), the Smithing Stone when one dropped, the Character XP bar,
 * and a compact "n points to spend" control that opens the level-up modal.
 */
export function VictorySpoils(
    registries,
    run,
    receipt,
    {
        settings = {},
        onAllocateStat = null,
        onPersist = null,
    } = {},
)
{
    const lines = spoilsLines(receipt);
    const rows = progressRows(
        registries,
        run,
        receipt,
    );
    const strip = el(
        'section',
        { class: CLASSES.strip, 'aria-label': t(TEXT_IDS.stripLabel) },
        [
            ...lines,
            progressSection(rows),
        ],
    );
    const spender = pointsSpender(
        registries,
        run,
        {
            settings,
            onAllocateStat,
            onPersist,
        },
    );
    strip.append(spender);
    return strip;
}

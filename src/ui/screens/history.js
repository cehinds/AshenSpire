// src/ui/screens/history.js — run history + aggregate win rates (SPEC §3.12, §9 M4)
//
// Reads the last 20 run results recorded by save.recordResult (sote_meta_v1)
// and shown most-recent-first. Also surfaces the win-rate telemetry the M3
// balance notes call for: overall and per-class win %.
//
// ON THE KIT: a Pane on the page — Eyebrow + Title·M + Subtitle (the tally),
// a StatStrip of per-class chips, one Row per run (Glyph = outcome, label =
// class, StatusText = where it ended, trail = outcome StatePill · custom Tag ·
// seed), and a ButtonRow foot.

import { t } from '../strings.js';
import {
    el,
    pane,
    row,
    pill,
    tagChip,
    statusText,
    statStrip,
    chip,
    button,
    buttonRow,
    flavour,
    hairline,
} from '../kit/index.js';

const PERCENT = 100;
const VICTORY_ACT_FALLBACK = 3;
const LOSS_ACT_FALLBACK = 1;
const MISSING_VALUE = '—';
const HISTORY_CLASSES = Object.freeze({
    screen: 'screen history-screen',
    pane: 'history',
    row: 'hx-row',
    seed: 'hx-seed',
    byClass: 'hx-byclass',
});
const OUTCOME_GLYPHS = Object.freeze({
    victory: 'reward',
    loss: 'madness',
});
const OUTCOME_TONES = Object.freeze({
    victory: 'current',
    loss: 'loss',
});
const BUTTON_ROW_SIZE = 'short';

function plural(count)
{
    return count === 1
        ? ''
        : 's';
}

function className(result)
{
    return result.className || result.class || MISSING_VALUE;
}

function tallyByClass(standardRuns)
{
    const byClass = {};
    for (const result of standardRuns)
    {
        const classKey = className(result);
        byClass[classKey] = byClass[classKey] || {
            runs: 0,
            wins: 0,
        };
        const tally = byClass[classKey];
        tally.runs += 1;
        if (result.victory)
        {
            tally.wins += 1;
        }
    }
    return byClass;
}

function reachedText(result)
{
    if (result.victory)
    {
        return `Act ${result.act || VICTORY_ACT_FALLBACK} cleared`;
    }
    const floor = result.floor != null
        ? result.floor
        : MISSING_VALUE;
    return `Act ${result.act || LOSS_ACT_FALLBACK} · Floor ${floor}`;
}

function fightsText(result)
{
    if (result.fightsWon == null)
    {
        return '';
    }
    return ` · ${result.fightsWon} fight${plural(result.fightsWon)}`;
}

function customTag(result)
{
    if (!result.custom)
    {
        return null;
    }
    const ascension = result.ascension
        ? ` A${result.ascension}`
        : '';
    return tagChip({
        label: `Custom${ascension}`,
        attrs: {
            'aria-label': 'Custom Climb (excluded from win rate)',
        },
    });
}

function resultTrail(result)
{
    return [
        pill({
            label: result.victory
                ? 'Rune restored'
                : 'Perished',
            on: !!result.victory,
        }),
        customTag(result),
        result.seed
            ? statusText(result.seed, { class: HISTORY_CLASSES.seed })
            : null,
    ];
}

function resultRow(result)
{
    const outcome = result.victory
        ? 'victory'
        : 'loss';
    return row({
        tag: 'div',
        setting: true,
        glyph: OUTCOME_GLYPHS[outcome],
        label: className(result),
        status: `${reachedText(result)}${fightsText(result)}`,
        trail: resultTrail(result),
        tone: OUTCOME_TONES[outcome],
        className: HISTORY_CLASSES.row,
    });
}

function classStrip(byClass)
{
    const chips = Object.entries(byClass).map(([classKey, tally]) =>
        chip({ key: classKey, value: `${tally.wins}/${tally.runs}` })
    );
    return statStrip(chips, { class: HISTORY_CLASSES.byClass });
}

function paneChildren(
    rows,
    byClass,
    back,
)
{
    if (!rows.length)
    {
        return [
            flavour('The spire remembers those who climb it.'),
            buttonRow({ size: BUTTON_ROW_SIZE, buttons: [back] }),
        ];
    }
    return [
        classStrip(byClass),
        hairline(),
        ...rows,
        buttonRow({ size: BUTTON_ROW_SIZE, buttons: [back] }),
    ];
}

function tallySubtitle(results, standardRuns)
{
    if (!results.length)
    {
        return 'No runs recorded yet';
    }
    const total = standardRuns.length;
    const wins = standardRuns.filter((result) => result.victory).length;
    const winPercent = total
        ? Math.round((wins / total) * PERCENT)
        : 0;
    const customCount = results.length - total;
    const customNote = customCount
        ? ` · ${customCount} custom (not counted)`
        : '';
    return `${total} standard run${
        plural(total)
    } · ${wins} won · ${winPercent}% win rate${customNote}`;
}

function backButton()
{
    // tests/escape-back.test.mjs reads this id literal beside its data-back mark.
    return button({
        label: t('common.back'),
        role: 'exit',
        id: 'hx-back',
        attrs: {
            'data-back': '',
        },
    });
}

export function MountHistory(app, { meta, onBack })
{
    const results = (meta.results || []).slice().reverse(); // most recent first
    // Win-rate telemetry counts STANDARD runs only, so custom modifiers can't
    // skew the balance numbers (SPEC §10).
    const standardRuns = results.filter((result) => !result.custom);
    const byClass = tallyByClass(standardRuns);
    const rows = results.map(resultRow);

    const back = backButton();
    const panel = pane({
        eyebrow: 'Records',
        title: 'Run history',
        subtitle: tallySubtitle(
            results,
            standardRuns,
        ),
        children: paneChildren(
            rows,
            byClass,
            back,
        ),
        attrs: {
            class: HISTORY_CLASSES.pane,
        },
    });

    app.innerHTML = '';
    app.appendChild(el(
        'div',
        { class: HISTORY_CLASSES.screen },
        panel,
    ));
    back.addEventListener('click', onBack);
    back.focus({ preventScroll: true });
}

/** @deprecated Use MountHistory. */
export const mountHistory = MountHistory;

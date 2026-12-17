import { DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { RunRules } from '../ruleSimulation.js';
import config from '../authoring.json' with { type: 'json' };
import lab from '../ruleLab.json' with { type: 'json' };

const { classes, words } = lab;

function activations(result)
{
    return result.fires.reduce((sum, amount) => sum + amount, 0);
}

/**
 * Replay a draft's inputs with the original card and report changed final values.
 * @param {object} baseline Detached card as it was when the lab opened.
 * @param {object} draft Completed run, with normalized inputs.
 * @returns {Array} Changed tracked metrics and trigger counts.
 */
export function OutcomeChanges(baseline, draft)
{
    const card = { ...baseline, triggers: baseline.triggers ?? [] };
    const original = RunRules(card, draft.settings);
    const changes = config.scenario.trace.map(({ key, label }) => ({
        label: config.words[label],
        before: original.after[key],
        after: draft.after[key],
    }));
    changes.push({
        label: words.fires,
        before: activations(original),
        after: activations(draft),
    });
    return changes.filter(({ before, after }) => before !== after);
}

function resultRows(changes)
{
    const rows = El(DomTag.Div, classes.facts);
    for (
        const {
            label,
            before,
            after,
        } of changes
    )
    {
        rows.append(
            El(
                DomTag.Span,
                '',
                label,
            ),
            El(
                DomTag.Strong,
                '',
                [before, after].join(config.arrow),
            ),
        );
    }
    return rows;
}

/**
 * Show the result of two engine runs separately from per-step combat values.
 * @param {object} baseline Editor entry snapshot.
 * @param {object} result Full draft run.
 * @returns {HTMLElement} Compact changes panel.
 */
export function Impact(baseline, result)
{
    const panel = El(DomTag.Section, classes.review);
    panel.append(El(
        DomTag.Strong,
        '',
        words.compareHeader,
    ));
    try
    {
        const changes = OutcomeChanges(baseline, result);
        const rows = resultRows(changes);
        panel.append(
            changes.length
                ? rows
                : El(
                    DomTag.Span,
                    '',
                    words.unchanged,
                ),
        );
    }
    catch (error)
    {
        const message = [words.baseline, error.message].join(config.separator);
        panel.append(El(
            DomTag.Span,
            config.classes.error,
            message,
        ));
    }
    return panel;
}

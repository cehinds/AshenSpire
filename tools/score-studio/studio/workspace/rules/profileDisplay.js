import { DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import author from '../authoring.json' with { type: 'json' };
import config from './debug.json' with { type: 'json' };
import { NodePaths } from './nodeProfile.js';

const { styles, words } = config;
const text = (...parts) => parts.join(author.space);

/**
 * Summarize actual calls at a queue boundary, including changes from nested actions.
 * @param {object} row Aggregate calls of one rule node.
 * @returns {string} Last return value, state changes and wall time.
 */
export function Reading(row)
{
    const values = [];
    if (row.last !== undefined)
    {
        values.push(String(row.last));
        if (row.calls > 1)
        {
            values.push(text(row.passed, words.passCount));
        }
    }
    for (const [field, delta] of Object.entries(row.deltas))
    {
        const signed = delta > 0
            ? words.positive + delta
            : delta;
        values.push(text(author.words[field] ?? field, signed));
    }
    if (row.calls > 1)
    {
        values.push(text(row.calls, words.nodeCalls));
    }
    values.push(text(row.elapsed.toFixed(config.profileDigits), words.ms));
    return values.join(author.separator);
}

function update(target, { frame, nodes })
{
    const {
        label,
        key,
        number,
    } = target;
    const row = nodes.get(key);
    const decision = frame?.step.decisions.find(item => item.number === number);
    const message = [decision?.reason, row && Reading(row)].filter(Boolean);
    label.textContent = message.join(author.separator) || (frame
        ? words.unmapped
        : '');
    label.classList.toggle(styles.value, Boolean(row));
    label.hidden = !frame;
}

/**
 * Keep the graph mounted across steps and scenario changes. Refresh only its data and controls.
 * @param {object} view Live Rule Lab editor.
 * @param {Function} controls Buttons shared with the Debug page.
 * @returns {object} Node attachment points and the draft path for property edits.
 */
export function Monitor(view, controls)
{
    const paths = NodePaths(view.card.triggers ?? []);
    const targets = [];
    const panel = El(DomTag.Div, styles.grid);
    view.drawDebug = () =>
    {
        const frame = view.debugger.frames.at(-1);
        const nodes = new Map(frame?.nodes.map(node => [node.key, node]));
        const hint = frame
            ? words.profileHint
            : words.stepPrompt;
        panel.replaceChildren(
            controls(view),
            El(
                DomTag.Span,
                styles.small,
                hint,
            ),
        );
        targets.forEach(target => update(target, { frame, nodes }));
    };
    return {
        panel,
        paths,
        badge(item, number)
        {
            const label = El(DomTag.Span, styles.metric);
            targets.push({
                label,
                number,
                key: paths.get(item),
            });
            return label;
        },
    };
}

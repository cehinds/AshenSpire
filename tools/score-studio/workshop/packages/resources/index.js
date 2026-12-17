import { DomAttr, DomTag } from '../../../studio/kit/dom.js';
import { Button, El } from '../../dom.js';
import { EditResources } from './editor.js';
import { Formula, Signed, Simulation, Validate } from './model.js';
import config from './resources.json' with { type: 'json' };

const { words, classes, types } = config;

function balance(view, row)
{
    const input = El(DomTag.Input, classes.amount);
    input.type = row.control === config.policy.stepper
        ? types.number
        : types.range;
    input.min = row.min;
    input.max = row.max;
    input.setAttribute(DomAttr.ariaLabel, row.name);
    input.onchange = () => view.update(view.run.set(row, input.valueAsNumber));
    const amount = El(DomTag.Strong, classes.value);
    const bar = El(DomTag.Div, classes.meter);
    const fill = El(DomTag.Div, classes.running);
    bar.append(fill);
    view.updates.push(() =>
    {
        const value = view.run.read(row);
        input.value = value;
        amount.textContent = [value, row.max].join(words.slash);
        fill.style.width = (value - row.min) / (row.max - row.min)
            * config.percent + config.unit;
    });
    const controls = El(DomTag.Div, classes.tools);
    controls.append(El(DomTag.Strong, classes.title, row.name), amount, input);
    if (view.inspect)
    {
        controls.append(Button(words.inspect, classes.inspect, () => view.inspect(row.id)));
    }
    return [controls, bar];
}

function control(view, row, action)
{
    const button = Button('', classes.action, () => view.update(view.run.use(row, action)));
    const sign = action.delta > 0
        ? classes.gain
        : classes.spend;
    const amount = El(DomTag.Strong, sign, Signed(action.delta));
    const label = El(DomTag.Span, classes.tools);
    label.append(El(DomTag.Strong, '', action.name), amount);
    const hint = El(DomTag.Span, classes.meta);
    hint.textContent = [words.score, Formula(action, action.variable)].join(words.join);
    button.append(label, hint);
    return button;
}

function resource(view, row)
{
    const card = El(DomTag.Section, classes.group);
    const actions = El(DomTag.Div, classes.pair);
    actions.append(...row.actions.map(action => control(view, row, action)));
    card.append(...balance(view, row), actions);
    return card;
}

function mount({ root, settings, report, inspect })
{
    const run = Simulation(settings);
    const host = El(DomTag.Div, classes.lab);
    const top = El(DomTag.Div, classes.top);
    const score = El(DomTag.Strong, classes.score);
    const trace = El(DomTag.Div, classes.trace);
    const latest = El(DomTag.Div, classes.log);
    latest.setAttribute(types.live, types.polite);
    const undo = Button(words.undo, classes.undo, () => view.update(run.undo()));
    const view = {
        run,
        inspect,
        updates: [],
        update(message)
        {
            view.updates.forEach(paint => paint());
            score.textContent = [words.score, run.score()].join(words.space);
            undo.disabled = !run.canUndo();
            latest.textContent = run.trace[0] ?? words.empty;
            const earlier = run.trace.slice(1).map(line => El(DomTag.Div, classes.meta, line));
            trace.replaceChildren(latest, ...earlier);
            trace.scrollTop = 0;
            if (message)
            {
                report(message);
            }
        },
    };
    const cards = settings.definitions.map(row => resource(view, row));
    top.append(El(DomTag.Strong, classes.heading, settings.title), score, undo);
    if (cards.length > 1)
    {
        const filter = El(DomTag.Select);
        filter.setAttribute(DomAttr.ariaLabel, words.filter);
        filter.append(El(DomTag.Option, '', words.all));
        for (const row of settings.definitions)
        {
            filter.append(El(DomTag.Option, '', row.name));
        }
        filter.onchange = () => cards.forEach((card, index) =>
        {
            card.hidden = filter.selectedIndex > 0 && filter.selectedIndex !== index + 1;
        });
        top.append(filter);
    }
    host.append(El(DomTag.Span, classes.meta, words.tag), top, ...cards,
        El(DomTag.Strong, classes.heading, words.trace), trace);
    root.replaceChildren(host);
    view.update();
}

export const packages = [{
    manifest: config.manifest,
    editors: { definitions: EditResources },
    validate: Validate,
    mount,
}];

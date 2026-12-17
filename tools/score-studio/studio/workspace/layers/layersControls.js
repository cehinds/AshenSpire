// The Layers panel's top bar (search, view choice) and footer (opacity, blend, show all, unlock
// all, reset). Each control reports to the handlers it is given; none edits anything itself.
import config from './layers.json' with { type: 'json' };
import uiConfig from '../../../contentEditor/contentEditorUi.json' with { type: 'json' };
import { BindNumberInput } from '../../../contentEditor/formKit/numberInput.js';
import { gameBalance } from '../../../engineAdapter.js';
import { DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { PercentFromOpacity } from './layersModel.js';

const { classes, words, events, views } = config;

function option(label, value)
{
    const node = El(DomTag.Option, undefined, label);
    node.value = value;
    return node;
}

function button(label, onActivate)
{
    const node = El(DomTag.Button, classes.button, label);
    node.type = config.tags.button;
    node.addEventListener(events.click, onActivate);
    return node;
}

/** The bar: the search box and the choice of which views the eye reaches. */
export function BarNode(state, onChange)
{
    const bar = El(DomTag.Div, classes.bar);
    const search = El(DomTag.Input, classes.search);
    search.type = config.tags.search;
    search.placeholder = words.search;
    search.value = state.search;
    search.addEventListener(events.input, () =>
    {
        state.search = search.value;
        onChange();
    });
    const view = El(DomTag.Select, classes.viewSelect);
    view.title = words.view;
    view.append(option(words.currentView, views.current), option(words.allViews, views.all));
    view.value = state.viewChoice;
    view.addEventListener(events.change, () =>
    {
        state.viewChoice = view.value;
        onChange();
    });
    bar.append(search, view);
    return bar;
}

function opacityBox(opacity, onCommit)
{
    const input = El(DomTag.Input, classes.search);
    input.type = config.tags.number;
    BindNumberInput(input, {
        settings: uiConfig.formKit.numberInput,
        value: PercentFromOpacity(opacity, config.opacityPercent),
        step: config.opacityStep,
        onCommit: (text, number) => onCommit(number),
    });
    return input;
}

function blendSelect(blend, onChange)
{
    const select = El(DomTag.Select, classes.viewSelect);
    gameBalance.cardViews.layerStyle.blends
        .forEach((name) => select.append(option(name, name)));
    select.value = blend;
    select.addEventListener(events.change, () => onChange(select.value));
    return select;
}

function labelled(text, control)
{
    const row = El(DomTag.Div, classes.footerRow);
    row.append(El(DomTag.Span, classes.name, text), control);
    return row;
}

/** The footer. `target` is the one selected style row (or null); `handlers` run its changes. */
export function FooterNode(target, handlers)
{
    const footer = El(DomTag.Div, classes.footer);
    if (target)
    {
        footer.append(
            labelled(words.opacity, opacityBox(target.opacity, handlers.opacity)),
            labelled(words.blend, blendSelect(target.blend, handlers.blend)),
        );
    }
    const actions = El(DomTag.Div, classes.footerRow);
    actions.append(
        button(words.showAll, handlers.showAll),
        button(words.unlockAll, handlers.unlockAll),
        button(words.reset, handlers.reset),
    );
    footer.append(actions);
    return footer;
}

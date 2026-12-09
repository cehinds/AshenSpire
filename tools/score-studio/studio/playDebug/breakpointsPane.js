// The Breakpoints pane: add a rule (a condition and what it waits for), see every rule with its
// on/off switch and hit count, and remove or reset them. The kinds are data (breakpointKinds.json).
import config from './playWatch.json' with { type: 'json' };
import {
    DomEvent,
    DomTag,
    InputType,
} from '../kit/dom.js';
import { El } from '../workspace/kit/el.js';
import {
    AddBreakpoint,
    BreakpointRules,
    RemoveBreakpoint,
    ResetBreakpointHits,
    SetBreakpointEnabled,
    SubscribeBreakpoints,
} from './breakpointStore.js';
import {
    BreakpointKind,
    BreakpointKinds,
    BreakpointSides,
    BreakpointWords,
    InputWords,
    RuleProblem,
    RuleText,
} from './breakpointRules.js';
import {
    AppendControls,
    Classes,
    OnEnter,
    PaneButton,
    PaneInput,
    PaneNote,
    PaneNumber,
    PaneRoot,
} from './paneKit.js';
import { Suggestions } from './playSuggest.js';

const {
    classes,
    glyphs,
    inputKinds,
} = config;
const NO_RULES = 0;
const NO_TEXT = '';
const LABEL_KEY = 'label';

function option(value, label)
{
    const node = El(DomTag.Option, NO_TEXT, label);
    node.value = value;
    return node;
}

function kindSelect(onChange)
{
    const select = El(DomTag.Select, classes.input);
    select.title = BreakpointWords('kindLabel');
    select.append(...BreakpointKinds().map((kind) => option(
        kind.id,
        InputWords(kind.id, LABEL_KEY),
    )));
    select.addEventListener(DomEvent.Change, onChange);
    return select;
}

function sideSelect()
{
    const select = El(DomTag.Select, classes.input);
    select.append(...BreakpointSides().map((side) => option(
        side,
        BreakpointWords(`sides.${side}`),
    )));
    return select;
}

function inputControl(kind, input)
{
    const label = InputWords(kind.id, input.key);
    if (input.input === inputKinds.choice)
    {
        return sideSelect();
    }
    return input.input === inputKinds.number
        ? PaneNumber(label)
        : PaneInput(label, () => Suggestions(input.list));
}

function ruleRow(rule)
{
    const row = El(DomTag.Div, Classes(classes.row, rule.enabled
        ? NO_TEXT
        : classes.rowOff));
    const toggle = El(DomTag.Input);
    toggle.type = InputType.checkbox;
    toggle.checked = rule.enabled;
    toggle.title = BreakpointWords('enabledTip');
    toggle.addEventListener(DomEvent.Change, () => SetBreakpointEnabled(rule.id, toggle.checked));
    const hits = El(DomTag.Span, classes.hits, `${glyphs.times}${rule.hits}`);
    hits.title = BreakpointWords('hitsTip');
    const remove = PaneButton(glyphs.remove, BreakpointWords('removeTip'), () =>
    {
        RemoveBreakpoint(rule.id);
    });
    row.append(toggle, El(DomTag.Span, classes.label, RuleText(rule)), hits, remove);
    return row;
}

function drawList(list)
{
    const rules = BreakpointRules();
    if (rules.length === NO_RULES)
    {
        list.replaceChildren(PaneNote(BreakpointWords('empty'), classes.empty));
        return;
    }
    list.replaceChildren(...rules.map(ruleRow));
}

function valuesOf(controls)
{
    return Object.fromEntries([...controls].map(([key, control]) => [key, control.value]));
}

function clearTyped(controls)
{
    controls.forEach((control) =>
    {
        if (control.localName !== DomTag.Select)
        {
            control.value = NO_TEXT;
        }
    });
}

// The condition picker and the inputs that go with it; Add makes the rule or says what is missing.
function buildForm(problem)
{
    const form = El(DomTag.Div, classes.head);
    const inputs = El(DomTag.Span, classes.head);
    const state = { controls: new Map() };
    const select = kindSelect(() => drawInputs());

    function drawInputs()
    {
        const kind = BreakpointKind(select.value);
        state.controls = new Map(kind.inputs.map((input) => [
            input.key,
            inputControl(kind, input),
        ]));
        inputs.replaceChildren();
        AppendControls(inputs, ...state.controls.values());
        problem.textContent = NO_TEXT;
    }

    function add()
    {
        const values = valuesOf(state.controls);
        const missing = RuleProblem(select.value, values, BreakpointRules());
        problem.textContent = missing
            ? BreakpointWords(missing)
            : NO_TEXT;
        if (!missing)
        {
            AddBreakpoint(select.value, values);
            clearTyped(state.controls);
        }
    }

    drawInputs();
    OnEnter(inputs, add);
    form.append(
        PaneNote(BreakpointWords('kindLabel'), classes.muted),
        select,
        inputs,
        PaneButton(BreakpointWords('add'), BreakpointWords('addTip'), add),
    );
    return form;
}

/** The Breakpoints pane's content. */
export function CreateBreakpointsPane()
{
    const list = El(DomTag.Div, classes.list);
    const root = PaneRoot(SubscribeBreakpoints(() => drawList(list)));
    const problem = PaneNote(NO_TEXT, classes.bad);
    const reset = PaneButton(
        BreakpointWords('resetHits'),
        BreakpointWords('resetHitsTip'),
        ResetBreakpointHits,
    );
    root.append(
        buildForm(problem),
        problem,
        PaneNote(BreakpointWords('hint'), classes.muted),
        list,
        reset,
    );
    drawList(list);
    return root;
}

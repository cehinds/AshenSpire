// A small popover at a card field: the weight's number and its multiply switch. Edits go through
// StageWeightChange, so the Weights view shows them at once; Apply rescores the cards.
import config from './fieldWeightPopover.json' with { type: 'json' };
import {
    ShownWeightEntry,
    StageWeightChange,
} from './fieldWeightEdit.js';
import { ApplyPendingWeights } from './weightStaging.js';
import { TextGroup } from './kit/text.js';
import { Capitalise } from './studioCore.js';
import { OpenAnchoredSurface, SurfaceKinds } from './kit/floatingSurface.js';
import {
    DomEvent,
    DomTag,
    InputType,
    DomAttr,
} from './kit/dom.js';

const popoverText = TextGroup(config.textGroup);
const NO_CLASS = config.noClass;

function make(
    tag,
    className,
    text = '',
)
{
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
}

function labelled(text, control)
{
    const row = make(DomTag.Label, config.rowClass);
    row.append(
        make(
            DomTag.Span,
            NO_CLASS,
            text,
        ),
        control,
    );
    return row;
}

function makeButton(text)
{
    const button = make(
        DomTag.Button,
        config.buttonClass,
        text,
    );
    button.type = InputType.button;
    return button;
}

export class FieldWeightPopover
{
    #popover = null;
    #release = null;

    get IsOpen()
    {
        return Boolean(this.#popover);
    }

    Open(anchor, weightKey, preview = null)
    {
        this.Close();
        const entry = ShownWeightEntry(weightKey);
        if (!entry)
        {
            return;
        }
        const popover = make(DomTag.Div, config.popoverClass);
        popover.setAttribute(DomAttr.role, config.role);
        popover.dataset.weightKey = weightKey;
        const heading = Capitalise(popoverText.heading({ field: entry.label }));
        popover.append(
            make(
                DomTag.Div,
                config.headingClass,
                heading,
            ),
            ...(preview ? [preview] : []),
            ...this.#controls(weightKey, entry),
        );
        const layer = anchor.closest(config.layerSelector) || document.body;
        layer.append(popover);
        this.#popover = popover;
        this.#release = OpenAnchoredSurface(anchor, popover, {
            variant: SurfaceKinds.editor,
            margin: config.edgeMarginPx,
            close: () => this.Close(),
        });
        popover.querySelector(DomTag.Input)?.focus();
    }

    Close()
    {
        this.#release?.();
        this.#release = null;
        this.#popover?.remove();
        this.#popover = null;
    }

    #controls(weightKey, entry)
    {
        const number = make(DomTag.Input, config.inputClass);
        number.type = InputType.number;
        number.step = String(entry.step);
        number.value = String(entry.val);
        number.setAttribute(DomAttr.ariaLabel, popoverText.weight());
        number.addEventListener(DomEvent.Change, () =>
        {
            const value = Number(number.value);
            if (Number.isFinite(value))
            {
                StageWeightChange(weightKey, { value });
            }
        });
        number.addEventListener(DomEvent.KeyDown, event =>
        {
            if (event.key === KeyName.Enter)
            {
                number.blur();
            }
        });
        const rows = [labelled(popoverText.weight(), number)];
        if (entry.mult)
        {
            rows.push(this.#multiplyRow(
                weightKey,
                entry,
                number,
            ));
        }
        rows.push(this.#actions(weightKey, number));
        return rows;
    }

    #multiplyRow(
        weightKey,
        entry,
        number,
    )
    {
        const box = make(DomTag.Input, NO_CLASS);
        box.type = InputType.checkbox;
        box.checked = entry.mult.value;
        box.addEventListener(DomEvent.Change, () =>
        {
            StageWeightChange(weightKey, { multiply: box.checked });
            const fresh = ShownWeightEntry(weightKey);
            number.value = String(fresh.val);
            number.step = String(fresh.step);
        });
        const row = labelled(popoverText.multiply(), box);
        row.title = popoverText.multiplyTip();
        return row;
    }

    #actions(weightKey, number)
    {
        const actions = make(DomTag.Div, config.actionsClass);
        const apply = makeButton(popoverText.apply());
        apply.title = popoverText.applyTip();
        apply.addEventListener(DomEvent.Click, () =>
        {
            ApplyPendingWeights();
            number.value = String(ShownWeightEntry(weightKey).val);
        });
        const close = makeButton(popoverText.close());
        close.addEventListener(DomEvent.Click, () => this.Close());
        actions.append(apply, close);
        return actions;
    }
}

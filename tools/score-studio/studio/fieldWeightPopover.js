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
import { MenuPosition } from './workspace/kit/menuPlace.js';
import {
    DomEvent,
    DomTag,
    InputType,
    DomAttr,
    KeyName,
} from './kit/dom.js';

const popoverText = TextGroup(config.textGroup);
const NO_CLASS = config.noClass;
const CAPTURE = config.capture;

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

function pixels(value)
{
    return `${value}${config.pixelUnit}`;
}

function placeNear(popover, anchor)
{
    const { width, height } = popover.getBoundingClientRect();
    const place = MenuPosition({
        anchorBox: anchor.getBoundingClientRect(),
        hostBox: {
            left: 0,
            top: 0,
            width: window.innerWidth,
            height: window.innerHeight,
        },
        zoom: 1,
        menuSize: { width, height },
        edgePx: config.edgeMarginPx,
    });
    popover.style.overflowY = config.scrollOverflow;
    popover.style.maxHeight = pixels(place.maxHeight);
    popover.style.left = pixels(place.left);
    popover.style.top = pixels(place.top);
}

export class FieldWeightPopover
{
    #popover = null;
    #unbind = [];

    get IsOpen()
    {
        return Boolean(this.#popover);
    }

    Open(anchor, weightKey)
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
            ...this.#controls(weightKey, entry),
        );
        const layer = anchor.closest(config.layerSelector) || document.body;
        layer.append(popover);
        this.#popover = popover;
        placeNear(popover, anchor);
        this.#bind();
        popover.querySelector(DomTag.Input)?.focus();
    }

    Close()
    {
        this.#popover?.remove();
        this.#popover = null;
        for (const unbind of this.#unbind)
        {
            unbind();
        }
        this.#unbind = [];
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

    // Escape and an outside press close only the popover, never the dialog behind it.
    #bind()
    {
        const onKey = event =>
        {
            if (event.key !== KeyName.Escape)
            {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            this.Close();
        };
        const onPointer = event =>
        {
            if (!this.#popover.contains(event.target))
            {
                this.Close();
            }
        };
        document.addEventListener(
            DomEvent.KeyDown,
            onKey,
            CAPTURE,
        );
        document.addEventListener(
            DomEvent.PointerDown,
            onPointer,
            CAPTURE,
        );
        this.#unbind = [
            () => document.removeEventListener(
                DomEvent.KeyDown,
                onKey,
                CAPTURE,
            ),
            () => document.removeEventListener(
                DomEvent.PointerDown,
                onPointer,
                CAPTURE,
            ),
        ];
    }
}

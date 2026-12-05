// A small popover at a card field: the weight's number and its multiply switch. Edits go through
// StageWeightChange, so the Weights view shows them at once; Apply rescores the cards.
import config from './fieldWeightPopover.json' with { type: 'json' };
import {
    ShownWeightEntry,
    StageWeightChange,
} from './fieldWeightEdit.js';
import { ApplyPendingWeights } from './weightStaging.js';
import { StudioText } from '../studioText.js';
import { Capitalise } from './studioCore.js';
import { MenuPosition } from './workspace/kit/menuPlace.js';

const Text = Object.freeze({
    heading: 'contextMenu.weightPopover.heading',
    weight: 'contextMenu.weightPopover.weight',
    multiply: 'contextMenu.weightPopover.multiply',
    multiplyTip: 'contextMenu.weightPopover.multiplyTip',
    apply: 'contextMenu.weightPopover.apply',
    applyTip: 'contextMenu.weightPopover.applyTip',
    close: 'contextMenu.weightPopover.close',
});
const DomEvent = Object.freeze({
    change: 'change',
    click: 'click',
    keyDown: 'keydown',
    pointerDown: 'pointerdown',
});
const Tag = Object.freeze({
    div: 'div',
    span: 'span',
    label: 'label',
    input: 'input',
    button: 'button',
});
const Attr = Object.freeze({
    role: 'role',
    ariaLabel: 'aria-label',
});
const ESCAPE_KEY = 'Escape';
const ENTER_KEY = 'Enter';
const BUTTON_TYPE = 'button';
const NO_CLASS = '';
const CAPTURE = true;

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
    const row = make(Tag.label, config.rowClass);
    row.append(
        make(
            Tag.span,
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
        Tag.button,
        config.buttonClass,
        text,
    );
    button.type = BUTTON_TYPE;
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
        const popover = make(Tag.div, config.popoverClass);
        popover.setAttribute(Attr.role, config.role);
        popover.dataset.weightKey = weightKey;
        const heading = Capitalise(StudioText(Text.heading, { field: entry.label }));
        popover.append(
            make(
                Tag.div,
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
        popover.querySelector(Tag.input)?.focus();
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
        const number = make(Tag.input, config.inputClass);
        number.type = config.inputType;
        number.step = String(entry.step);
        number.value = String(entry.val);
        number.setAttribute(Attr.ariaLabel, StudioText(Text.weight));
        number.addEventListener(DomEvent.change, () =>
        {
            const value = Number(number.value);
            if (Number.isFinite(value))
            {
                StageWeightChange(weightKey, { value });
            }
        });
        number.addEventListener(DomEvent.keyDown, event =>
        {
            if (event.key === ENTER_KEY)
            {
                number.blur();
            }
        });
        const rows = [labelled(StudioText(Text.weight), number)];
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
        const box = make(Tag.input, NO_CLASS);
        box.type = config.checkboxType;
        box.checked = entry.mult.value;
        box.addEventListener(DomEvent.change, () =>
        {
            StageWeightChange(weightKey, { multiply: box.checked });
            const fresh = ShownWeightEntry(weightKey);
            number.value = String(fresh.val);
            number.step = String(fresh.step);
        });
        const row = labelled(StudioText(Text.multiply), box);
        row.title = StudioText(Text.multiplyTip);
        return row;
    }

    #actions(weightKey, number)
    {
        const actions = make(Tag.div, config.actionsClass);
        const apply = makeButton(StudioText(Text.apply));
        apply.title = StudioText(Text.applyTip);
        apply.addEventListener(DomEvent.click, () =>
        {
            ApplyPendingWeights();
            number.value = String(ShownWeightEntry(weightKey).val);
        });
        const close = makeButton(StudioText(Text.close));
        close.addEventListener(DomEvent.click, () => this.Close());
        actions.append(apply, close);
        return actions;
    }

    // Escape and an outside press close only the popover, never the dialog behind it.
    #bind()
    {
        const onKey = event =>
        {
            if (event.key !== ESCAPE_KEY)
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
            DomEvent.keyDown,
            onKey,
            CAPTURE,
        );
        document.addEventListener(
            DomEvent.pointerDown,
            onPointer,
            CAPTURE,
        );
        this.#unbind = [
            () => document.removeEventListener(
                DomEvent.keyDown,
                onKey,
                CAPTURE,
            ),
            () => document.removeEventListener(
                DomEvent.pointerDown,
                onPointer,
                CAPTURE,
            ),
        ];
    }
}

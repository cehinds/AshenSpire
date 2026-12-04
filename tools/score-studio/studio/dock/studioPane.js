// The dock workspace's panes: one parent with a title bar, and a class per family that JSON
// picks. A pane holds one existing Studio element and only ever moves it.
import workspace from './dockWorkspace.json' with { type: 'json' };
import { CreateElement } from './dockDom.js';

const DOM = workspace.dom;
const { classes: CLASSES, attributes: ATTRIBUTES, tags: TAGS } = DOM;
const ACTIONS = DOM.paneActions;
const CLICK = DOM.events.click;

// The parent of every pane. Behaviour that differs between panes comes from the resolved family
// flags (foldable, closable, autoHide), never from a pane id.
export class StudioPane
{
    #foldButton = null;
    #pinButton = null;

    constructor(entry, options = {})
    {
        this.entry = entry;
        this.text = options.text ?? ((key) => key);
        this.actions = options.actions ?? {};
        this.isActive = false;
        this.isShown = false;
        this.isFolded = false;
        this.Body = CreateElement(TAGS.block, CLASSES.paneBody);
        this.Element = CreateElement(
            TAGS.block,
            CLASSES.pane,
            `${CLASSES.panePrefix}${entry.family}`,
        );
        this.Element.setAttribute(ATTRIBUTES.pane, entry.id);
        this.Buttons = this.HasTitleBar || entry.ownHeader
            ? this.#buildButtons()
            : null;
        this.Head = this.HasTitleBar
            ? this.#buildHead()
            : null;
        if (this.Head)
        {
            this.Element.append(this.Head);
        }
        this.Element.append(this.Body);
    }

    get Id()
    {
        return this.entry.id;
    }

    /** Takes a changed registry entry that needs no new pane (a title, say). */
    UpdateEntry(entry)
    {
        this.entry = entry;
    }

    // A pane made at runtime brings its own title; the others name a text key.
    get Title()
    {
        return this.entry.title ?? this.text(this.entry.titleKey);
    }

    // A pane whose Studio content has its own header shows only a slim strip in the dock.
    get HasTitleBar()
    {
        return !this.entry.ownHeader;
    }

    // Moves a Studio element into the pane body; one that is already there stays put.
    Mount(node)
    {
        if (node.parentNode !== this.Body)
        {
            this.Body.append(node);
        }
    }

    SetActive(on)
    {
        if (on === this.isActive)
        {
            return;
        }
        this.isActive = on;
        this.Element.classList.toggle(CLASSES.active, on);
        if (on)
        {
            this.OnActivate();
        }
    }

    SetShown(on)
    {
        if (on === this.isShown)
        {
            return;
        }
        this.isShown = on;
        if (on)
        {
            this.OnShow();
        }
    }

    Fold(on)
    {
        this.isFolded = on;
        this.Element.classList.toggle(CLASSES.folded, on);
        this.#foldButton?.setGlyph(on);
    }

    // The pin button offers auto hide while the pane is pinned, and to keep it open after.
    SetPinned(isPinned)
    {
        this.#pinButton?.setPinned(isPinned);
    }

    // Hooks for a family to react when it becomes the active tab or is shown again.
    OnActivate()
    {
    }

    OnShow()
    {
    }

    #buildHead()
    {
        const head = CreateElement(TAGS.block, CLASSES.paneHead);
        const title = CreateElement(TAGS.block, CLASSES.paneTitle);
        title.textContent = this.Title;
        head.append(title, this.Buttons);
        return head;
    }

    #buildButtons()
    {
        const buttons = CreateElement(TAGS.block, CLASSES.paneButtons);
        const wanted = [
            [this.entry.autoHide, ACTIONS.pin, () => this.actions.onPin?.(this.Id)],
            [this.entry.foldable, ACTIONS.fold, () => this.Fold(!this.isFolded)],
            [this.entry.closable, ACTIONS.close, () => this.actions.onClose?.(this.Id)],
        ];
        for (const [isWanted, action, handler] of wanted)
        {
            if (isWanted)
            {
                buttons.append(this.#actionButton(action, handler));
            }
        }
        return buttons;
    }

    #actionButton(action, handler)
    {
        const words = DOM.paneActionText[action];
        const button = CreateElement(TAGS.button, CLASSES.paneButton);
        button.setAttribute(ATTRIBUTES.action, action);
        button.textContent = this.text(words.glyph);
        button.title = this.text(words.tip);
        button.addEventListener(CLICK, handler);
        if (action === ACTIONS.fold)
        {
            this.#foldButton = this.#foldToggle(button, words);
        }
        if (action === ACTIONS.pin)
        {
            this.#pinButton = this.#pinToggle(button);
        }
        return button;
    }

    #pinToggle(button)
    {
        return {
            setPinned: (isPinned) =>
            {
                const words = isPinned
                    ? DOM.paneActionText.pin
                    : DOM.paneActionText.unpin;
                button.textContent = this.text(words.glyph);
                button.title = this.text(words.tip);
            },
        };
    }

    #foldToggle(button, words)
    {
        return {
            setGlyph: (folded) =>
            {
                const glyphKey = folded
                    ? DOM.foldedGlyph
                    : words.glyph;
                const tipKey = folded
                    ? DOM.foldedTip
                    : words.tip;
                button.textContent = this.text(glyphKey);
                button.title = this.text(tipKey);
            },
        };
    }
}

// Documents live in the centre tab group: the tab is the title, so there is no title bar.
export class DocumentPane extends StudioPane
{
    get HasTitleBar()
    {
        return false;
    }
}

// Tools live in the side docks and can auto hide to an edge strip.
export class ToolPane extends StudioPane
{
}

// The Properties inspector: a tool that is always there.
export class InspectorPane extends ToolPane
{
}

// A section torn off another pane: the Studio section keeps its own header, the dock a slim strip.
export class SectionPane extends ToolPane
{
}

/** The pane classes a family's `class` field can name. */
export const PANE_CLASSES = Object.freeze(
    {
        DocumentPane,
        ToolPane,
        InspectorPane,
        SectionPane,
    },
);

/** The pane class a resolved registry entry names; a family with no class is a StudioPane. */
export function CreatePane(entry, options)
{
    const PaneClass = PANE_CLASSES[entry.class] ?? StudioPane;
    return new PaneClass(entry, options);
}

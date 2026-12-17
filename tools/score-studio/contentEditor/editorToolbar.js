// The Game content toolbar: unified searchable section/entry dropdown, "Not saved" pill, status
// line, and configured action buttons.
import { Button, El } from './dom.js';
import { SectionSearchBox } from './sectionSearchBox.js';
import { DomTag } from '../studio/kit/dom.js';

export class EditorToolbar
{
    /** `onSection(id)` runs on a section pick; `onAction(action)` on a button press. */
    constructor({
        ui,
        sections,
        onSection,
        onFilter,
        getEntries,
        onSelectEntry,
        searchEverywhere,
        onSelectGlobal,
        onAction,
    })
    {
        this.classes = ui.classes;
        this.status = El(DomTag.Span, { className: this.classes.status });
        this.dirtyPill = El(
            DomTag.Span,
            {
                className: this.classes.dirtyPill,
                text: ui.text.notSaved,
            },
        );
        this.dirtyPill.hidden = true;
        this.sectionSearch = new SectionSearchBox({
            sections,
            onSection,
            onFilter,
            getEntries,
            onSelectEntry,
            searchEverywhere,
            onSelectGlobal,
        });
        this.sectionSelect = this.sectionSearch.input;
        const pairs = ui.buttons.map((spec) => [spec.action, this.ActionButton(spec, onAction)]);
        this.ui = ui;
        this.buttons = new Map(pairs);
        this.hostSettings = ui.headerHost;
        this.isHosted = false;
        this.element = El(DomTag.Div, { className: this.classes.toolbar }, [
            this.sectionSearch.element,
            this.dirtyPill,
            this.status,
            ...this.buttons.values(),
        ]);
        this.ShowUnsaved([]);
    }

    DirtyButtons()
    {
        return this.hostSettings.dirtyActions.map((action) => this.buttons.get(action));
    }

    /**
     * Moves the section picker and the Save and Revert buttons into a section header's slots;
     * the toolbar row then shows only an error status.
     */
    Attach({ title, actions })
    {
        title.replaceChildren(this.sectionSearch.element);
        actions.replaceChildren(...this.DirtyButtons());
        this.isHosted = true;
        this.element.classList.add(this.classes.toolbarMerged);
    }

    /** Puts the picker and the buttons back into the toolbar row. */
    Detach()
    {
        if (!this.isHosted)
        {
            return;
        }
        const [save, ...rest] = this.DirtyButtons();
        this.element.prepend(this.sectionSearch.element);
        this.status.after(save, ...rest);
        this.isHosted = false;
        this.element.classList.remove(this.classes.toolbarMerged);
    }

    /** Menu rows for the header's ⋮: the buttons that fold away from the header. */
    MenuEntries()
    {
        const selector = this.hostSettings.menuButtonSelector;
        return [...this.element.querySelectorAll(selector)].map((button) => ({
            label: button.textContent,
            tip: button.title,
            run: () => button.click(),
        }));
    }

    ActionButton(spec, onAction)
    {
        const overflow = spec.overflow
            ? ` ${this.classes.overflowable}`
            : '';
        const className = `${this.classes[spec.className]}${overflow}`;
        return Button(spec.text, className, () => onAction(spec.action), spec.title);
    }

    // Buttons marked overflowable (and any added here) fold into one More button when narrow.
    AddOverflow(extraButtons)
    {
        for (const button of extraButtons)
        {
            button.classList.add(this.classes.overflowable);
        }
        const more = Button(
            this.ui.text.moreMark,
            this.classes.more,
            () => this.element.classList.toggle(this.classes.moreOpen),
            this.ui.text.more,
        );
        this.element.append(more);
    }

    ShowSection(sectionId, filterText = '')
    {
        this.sectionSearch.ShowSection(sectionId, filterText);
    }

    SetStatus(text, isError = false)
    {
        this.status.textContent = text;
        this.status.classList.toggle(this.classes.error, isError);
    }

    /** Shows the pill while `files` is not empty; its hover lists them. */
    ShowUnsaved(files)
    {
        const isClean = files.length === 0;
        this.dirtyPill.hidden = isClean;
        this.dirtyPill.title = files;
        for (const button of this.DirtyButtons())
        {
            button.hidden = isClean;
        }
    }

    SetDisabled(actions, isDisabled)
    {
        for (const action of actions)
        {
            this.buttons.get(action).disabled = isDisabled;
        }
    }
}

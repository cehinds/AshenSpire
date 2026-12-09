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
        this.element = El(DomTag.Div, { className: this.classes.toolbar }, [
            this.sectionSearch.element,
            this.dirtyPill,
            this.status,
            ...this.buttons.values(),
        ]);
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
        this.dirtyPill.hidden = files.length === 0;
        this.dirtyPill.title = files;
    }

    SetDisabled(actions, isDisabled)
    {
        for (const action of actions)
        {
            this.buttons.get(action).disabled = isDisabled;
        }
    }
}

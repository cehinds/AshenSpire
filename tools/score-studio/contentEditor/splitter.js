// The drag handle between the file list and the editor: width kept in this browser, within
// the bounds in contentEditorUi.json; a double-click puts it back.
import { El } from './dom.js';
import { DomTag } from '../studio/kit/dom.js';

const POINTER_DOWN = 'pointerdown';
const POINTER_MOVE = 'pointermove';
const POINTER_UP = 'pointerup';
const DOUBLE_CLICK = 'dblclick';
const PIXELS = 'px';

export class Splitter
{
    // `layout` ({ Get, Set }) keeps the width with the project; without it, in this browser.
    constructor(
        listPane,
        ui,
        layout = null,
    )
    {
        this.layout = layout;
        this.listPane = listPane;
        this.settings = ui.splitter;
        this.element = El(DomTag.Div, {
            className: ui.classes.splitter,
            title: ui.text.splitterTip,
        });
        this.Apply(this.Stored());
        this.element.addEventListener(POINTER_DOWN, event => this.Start(event));
        this.element.addEventListener(DOUBLE_CLICK, () => this.Reset());
    }

    Stored()
    {
        if (this.layout)
        {
            return this.layout.Get() || this.settings.default;
        }
        try
        {
            const width = Number(localStorage.getItem(this.settings.storage));
            return width || this.settings.default;
        }
        catch
        {
            return this.settings.default;
        }
    }

    Clamp(width)
    {
        return Math.min(this.settings.max, Math.max(this.settings.min, width));
    }

    Apply(width)
    {
        const clamped = this.Clamp(width);
        this.listPane.style.setProperty(this.settings.cssVariable, `${clamped}${PIXELS}`);
        return clamped;
    }

    Save(width)
    {
        if (this.layout)
        {
            this.layout.Set(width);
            return;
        }
        try
        {
            localStorage.setItem(this.settings.storage, String(width));
        }
        catch
        {
            // The width is a convenience; the next visit starts from the default.
        }
    }

    Start(event)
    {
        event.preventDefault();
        const left = this.listPane.getBoundingClientRect().left;
        const move = moved => this.Apply(moved.clientX - left);
        const stop = (ended) =>
        {
            window.removeEventListener(POINTER_MOVE, move);
            window.removeEventListener(POINTER_UP, stop);
            this.Save(this.Apply(ended.clientX - left));
        };
        window.addEventListener(POINTER_MOVE, move);
        window.addEventListener(POINTER_UP, stop);
    }

    Reset()
    {
        this.Save(this.Apply(this.settings.default));
    }
}

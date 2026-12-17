// The Changes panel: the change list since dev, then Ship, which polls the server's ship job
// and streams its lines here until the pull request link shows. Words live in changeListUi.json.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { ChangeList } from './changeList.js';
import { Button, El, TextInput } from './dom.js';
import { DomTag } from '../studio/kit/dom.js';

export class ShipPanel
{
    /** `unsavedFiles()` lists unsaved edits; `onBusy(isBusy)` runs as a ship starts and ends. */
    constructor({ shipUi, checkLines, api, unsavedFiles, onBusy })
    {
        this.ui = shipUi;
        this.text = shipUi.text;
        this.classes = shipUi.classes;
        this.checkLines = checkLines;
        this.api = api;
        this.unsavedFiles = unsavedFiles;
        this.onBusy = onBusy;
        this.next = 0;
        this.failedPolls = 0;
        this.changeList = new ChangeList(shipUi);
        this.toggle = Button(
            this.text.toggle,
            this.classes.toggle,
            () => this.Toggle(),
            this.text.toggleTitle,
        );
        this.element = this.Build();
        this.element.hidden = true;
    }

    Build()
    {
        this.title = TextInput('', () => {}, { className: this.classes.titleInput });
        this.title.placeholder = this.text.titlePlaceholder;
        this.shipButton = Button(
            this.text.ship,
            this.classes.shipButton,
            () => this.Ship(),
            this.text.shipTitle,
        );
        this.status = El(DomTag.Div, { className: this.classes.status });
        this.log = El(DomTag.Div, { className: this.classes.log });
        this.link = El(DomTag.Anchor, {
            className: this.classes.link,
            attributes: {
                target: this.ui.linkTarget,
                rel: this.ui.linkRel,
            },
        });
        this.link.hidden = true;
        const shipBar = El(DomTag.Div, { className: this.classes.shipBar }, [
            this.title,
            this.shipButton,
        ]);
        return El(DomTag.Div, { className: this.classes.panel }, [
            this.changeList.element,
            shipBar,
            this.status,
            this.log,
            this.link,
        ]);
    }

    IsOpen()
    {
        return !this.element.hidden;
    }

    Toggle()
    {
        this.element.hidden = this.IsOpen();
        this.toggle.classList.toggle(this.classes.toggleOpen, this.IsOpen());
        if (this.IsOpen())
        {
            this.Refresh();
        }
    }

    /** Reloads the change list while the panel is open; returns the files listed. */
    async Refresh()
    {
        if (!this.IsOpen())
        {
            return [];
        }
        this.changeList.ShowLoading();
        try
        {
            const changes = await this.api.ListChanges();
            this.changeList.Show(changes);
            return changes.files;
        }
        catch (error)
        {
            this.changeList.ShowError(error.message);
            return [];
        }
    }

    SetStatus(text, isError = false)
    {
        this.status.textContent = text;
        this.status.classList.toggle(this.classes.error, isError);
    }

    LineClass(line)
    {
        if (line.startsWith(this.checkLines.failPrefix))
        {
            return this.classes.logFail;
        }
        return line.startsWith(this.checkLines.passPrefix)
            ? this.classes.logPass
            : '';
    }

    AppendLines(lines)
    {
        const shown = lines.map((line) => El(DomTag.Div, {
            className: this.LineClass(line),
            text: line,
        }));
        this.log.append(...shown);
    }

    SaveFirstMessage()
    {
        const unsaved = this.unsavedFiles();
        if (unsaved.length === 0)
        {
            return '';
        }
        const files = unsaved.join(this.text.listSeparator);
        return FillTemplate(this.text.saveFirst, { files });
    }

    // Asked again after the list loads: the form stays editable while it loads.
    /** The plain reason Ship cannot start yet, or '' when it can. */
    async Refusal()
    {
        const before = this.SaveFirstMessage();
        if (before)
        {
            return before;
        }
        const files = await this.Refresh();
        if (files.length === 0)
        {
            return this.text.nothingToShip;
        }
        return this.SaveFirstMessage();
    }

    async Ship()
    {
        const refusal = await this.Refusal();
        if (refusal)
        {
            this.SetStatus(refusal, true);
            return;
        }
        try
        {
            const status = await this.api.StartShip(this.title.value);
            this.Follow(status);
        }
        catch (error)
        {
            this.SetStatus(error.message, true);
        }
    }

    SetBusy(isBusy)
    {
        this.shipButton.disabled = isBusy;
        this.onBusy(isBusy);
    }

    /** Shows a ship status, then keeps polling until the job finishes. */
    Follow(status)
    {
        this.SetBusy(true);
        this.SetStatus(this.text.shipping);
        this.log.replaceChildren();
        this.link.hidden = true;
        this.next = 0;
        this.Take(status);
    }

    Take(status)
    {
        this.AppendLines(status.lines);
        this.next = status.next;
        this.failedPolls = 0;
        this.log.scrollTop = this.log.scrollHeight;
        if (status.finished)
        {
            this.Done(status);
            return;
        }
        setTimeout(() => this.Poll(), this.ui.timing.pollMs);
    }

    async Poll()
    {
        try
        {
            this.Take(await this.api.ShipStatus(this.next));
        }
        catch (error)
        {
            this.PollFailed(error);
        }
    }

    // One lost poll must not free Save while the server still ships; give up only after many.
    PollFailed(error)
    {
        this.SetStatus(error.message, true);
        this.failedPolls += 1;
        if (this.failedPolls >= this.ui.timing.pollRetries)
        {
            this.SetBusy(false);
            return;
        }
        setTimeout(() => this.Poll(), this.ui.timing.pollMs);
    }

    Done(status)
    {
        this.SetBusy(false);
        if (!status.ok)
        {
            this.SetStatus(this.text.shipFailed, true);
            return;
        }
        if (!status.url)
        {
            this.SetStatus(this.text.noPull);
            return;
        }
        this.SetStatus(this.text.shipped);
        this.link.href = status.url;
        this.link.textContent = status.url;
        this.link.hidden = false;
        this.Refresh();
    }

    /** Picks up a ship already running, as after a page reload. */
    async Resume()
    {
        try
        {
            const status = await this.api.ShipStatus(0);
            if (!status.running)
            {
                return;
            }
            if (!this.IsOpen())
            {
                this.Toggle();
            }
            this.Follow(status);
        }
        catch
        {
            // Without the server there is nothing to resume; the change list says so when opened.
        }
    }
}

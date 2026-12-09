// The Balance impact panel shows old and new CP, difficulty and tier crossings.
// After typing pauses it sends saved and unsaved values to a worker that scores both.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { El } from './dom.js';
import { ImpactSources } from './impactSources.js';
import { ImpactBody, ImpactSummary } from './impactView.js';
import { DomTag, DomEvent } from '../studio/kit/dom.js';

const WORKER_OPTIONS = {
    type: 'module',
};
const MESSAGE_CONTENT = 'content';
const MESSAGE_GROUPS = 'groups';
const NO_CHANGE = {
    groups: [],
    crossings: [],
    changedCount: 0,
};

export class ImpactPanel
{
    // `config` is balanceImpact.json; `folderUrl` is where the worker module lives.
    constructor({
        store,
        config,
        folderUrl,
        onUpdate = null,
    })
    {
        this.config = config;
        this.classes = config.classes;
        this.text = config.text;
        this.flags = config.flags;
        this.numbers = config.numbers;
        this.workerUrl = new URL(config.worker, folderUrl);
        this.sources = new ImpactSources(store, config.subjects);
        this.requestId = this.numbers.zero;
        this.worker = null;
        this.hasChanges = this.flags.no;
        this.hasError = this.flags.no;
        this.onUpdate = onUpdate;
        this.Build();
    }

    Build()
    {
        this.summary = El(DomTag.Summary, { className: this.classes.summary });
        this.body = El(DomTag.Div, { className: this.classes.body });
        const hint = El(DomTag.Div, { className: this.classes.hint, text: this.text.hint });
        this.element = El(DomTag.Details, {
            className: this.classes.root,
        }, [
            this.summary,
            hint,
            this.body,
        ]);
        this.ShowResult(NO_CHANGE);
    }

    Worker()
    {
        if (!this.worker)
        {
            this.worker = new Worker(this.workerUrl, WORKER_OPTIONS);
            this.worker.addEventListener(DomEvent.Message, (event) => this.OnMessage(event.data));
            this.worker.addEventListener(DomEvent.Error, (event) => this.OnWorkerError(event));
        }
        return this.worker;
    }

    // Called on every edit; scoring waits until typing pauses for the configured time.
    Schedule()
    {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.RunContent(), this.config.debounceMs);
    }

    async RunContent()
    {
        try
        {
            await this.sources.Ready();
        }
        catch (error)
        {
            this.ShowError(error.message);
            return;
        }
        if (!this.sources.HasChanges())
        {
            this.requestId += 1;
            this.ShowResult(NO_CHANGE);
            return;
        }
        const { before, after } = this.sources.Snapshot();
        this.Post({
            type: MESSAGE_CONTENT,
            config: this.config,
            before,
            after,
        });
    }

    // For changes scored elsewhere, such as a feature switch: groups as impactCompare.js takes.
    CompareGroups(before, after)
    {
        clearTimeout(this.timer);
        this.Post({
            type: MESSAGE_GROUPS,
            before,
            after,
        });
    }

    Post(message)
    {
        this.requestId += 1;
        this.SetWorking(true);
        this.Worker().postMessage({
            ...message,
            id: this.requestId,
        });
    }

    // A worker that failed to load is dropped, so the next edit starts a fresh one.
    OnWorkerError(event)
    {
        this.worker.terminate();
        this.worker = null;
        this.ShowError(event.message);
    }

    // Only the newest request is drawn; an older answer arriving late is dropped.
    OnMessage({ id, result, error })
    {
        if (id !== this.requestId)
        {
            return;
        }
        if (error)
        {
            this.ShowError(error);
            return;
        }
        this.ShowResult(result);
    }

    SetWorking(working)
    {
        this.element.classList.toggle(this.classes.working, working);
        if (working)
        {
            this.summary.textContent = this.Title(this.text.working);
        }
    }

    Title(detail)
    {
        return FillTemplate(this.text.heading, { title: this.text.title, detail });
    }

    ShowResult(compare)
    {
        this.SetWorking(this.flags.no);
        this.hasChanges = Boolean(compare?.changedCount > this.numbers.zero);
        this.hasError = this.flags.no;
        this.element.classList.remove(this.classes.error);
        this.summary.textContent = this.Title(ImpactSummary(compare, this.config));
        this.body.replaceChildren(...ImpactBody(compare, this.config));
        this.onUpdate?.();
    }

    ShowError(message)
    {
        this.SetWorking(this.flags.no);
        this.hasError = this.flags.yes;
        this.element.classList.add(this.classes.error);
        this.summary.textContent = FillTemplate(this.text.failed, { error: message });
        this.body.replaceChildren();
        this.onUpdate?.();
    }
}

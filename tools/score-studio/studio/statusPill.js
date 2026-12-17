// The topbar's live status pill: "Stock build" or "Local deploy: N lists (strategy)", read from the
// shared deploy status. Clicking it opens the Deploy & Lists pane.
import topbarConfig from './deployTopbar.json' with { type: 'json' };
import {
    DeployStatus,
    OnDeployStatusChanged,
} from './deployStatus.js';
import {
    DeployText,
    DeployPluralText,
    Words,
} from './deployText.js';
import { RevealDeployPane } from './deployPaneRegistry.js';
import { Render } from '../dialogKit.js';
import {
    DomEvent,
    DomTag,
    InputType,
} from './kit/dom.js';

const {
    classes: Classes,
    ids: Ids,
    values: Values,
} = topbarConfig;

function statusWords(status)
{
    if (status.unavailable)
    {
        return DeployText(Words.topbar.statusUnknown);
    }
    return status.active
        ? DeployPluralText(
            Words.topbar.statusDeployed,
            status.listCount,
            { strategy: status.mergeStrategy },
        )
        : DeployText(Words.topbar.statusStock);
}

export class StatusPill
{
    constructor()
    {
        this.dot = Render({
            tag: DomTag.Span,
            className: Classes.pillDot,
        });
        this.label = Render({ tag: DomTag.Span });
        this.root = Render(
            {
                tag: DomTag.Button,
                type: InputType.button,
                id: Ids.pill,
                className: Classes.pill,
                title: DeployText(Words.topbar.statusTip),
            },
            [
                this.dot,
                this.label,
            ],
        );
        this.root.addEventListener(DomEvent.Click, RevealDeployPane);
        OnDeployStatusChanged(status => this.#paint(status));
        this.#paint(DeployStatus());
    }

    get Element()
    {
        return this.root;
    }

    #paint(status)
    {
        this.label.textContent = statusWords(status);
        this.root.classList.toggle(
            Classes.pillLive,
            status.active,
        );
    }
}

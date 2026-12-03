// The topbar's live status pill: "Stock build" or "Local deploy: N lists (strategy)", read from the
// shared deploy status. Clicking it opens the Deploy & Lists pane.
import topbarConfig from './deployTopbar.json' with { type: 'json' };
import menuConfig from './kit/vsMenu.json' with { type: 'json' };
import {
    DeployStatus,
    OnDeployStatusChanged,
} from './deployStatus.js';
import {
    DeployText,
    Words,
} from './deployText.js';
import { RevealDeployPane } from './deployPaneRegistry.js';
import { Render } from '../dialogKit.js';

const {
    classes: Classes,
    ids: Ids,
    tags: Tags,
    values: Values,
} = topbarConfig;

function statusWords(status)
{
    if (status.unavailable)
    {
        return DeployText(Words.topbar.statusUnknown);
    }
    return status.active
        ? DeployText(
            Words.topbar.statusDeployed,
            {
                count: status.listCount,
                strategy: status.mergeStrategy,
            },
        )
        : DeployText(Words.topbar.statusStock);
}

export class StatusPill
{
    constructor()
    {
        this.dot = Render({
            tag: Tags.span,
            className: Classes.pillDot,
        });
        this.label = Render({ tag: Tags.span });
        this.root = Render(
            {
                tag: Tags.button,
                type: Values.buttonType,
                id: Ids.pill,
                className: Classes.pill,
                title: DeployText(Words.topbar.statusTip),
            },
            [
                this.dot,
                this.label,
            ],
        );
        this.root.addEventListener(menuConfig.events.click, RevealDeployPane);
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

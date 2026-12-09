// The Deploy & Lists pane's Filter button: which list kinds show, and Only deployed. The button
// carries a count of what differs from showing everything.
import paneConfig from './deployPane.json' with { type: 'json' };
import manifestConfig from './deployManifest.json' with { type: 'json' };
import {
    DeployText,
    Words,
} from './deployText.js';
import {
    RenderMenuCheck,
    RenderMenuHead,
    RenderMenuSeparator,
} from './kit/vsMenuParts.js';
import { OpenDeployPopover } from './deployPopover.js';
import { Render } from '../dialogKit.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
} from './kit/dom.js';

const {
    classes: Classes,
    values: Values,
} = paneConfig;
const FilterWords = Words.pane.filter;
const KindIds = Object.values(manifestConfig.kinds).map(kind => kind.id);
const NONE = 0;

export class DeployFilter
{
    #shownKinds = new Set(KindIds);
    #onlyDeployed = false;
    #onChange;

    /** `onChange()` runs after the choice changes. */
    constructor(onChange)
    {
        this.#onChange = onChange;
        this.badge = Render({
            tag: DomTag.Span,
            className: Classes.count,
        });
        this.button = Render(
            {
                tag: DomTag.Button,
                type: InputType.button,
                className: Classes.control,
            },
            [
                DeployText(FilterWords.label),
                this.badge,
                Render({
                    tag: DomTag.Span,
                    textContent: DeployText(FilterWords.caret),
                }),
            ],
        );
        this.button.setAttribute(DomAttr.ariaHasPopup, Values.popupMenu);
        this.button.addEventListener(DomEvent.Click, () => OpenDeployPopover(
            this.button,
            () => this.#buildMenu(),
            { alignRight: true },
        ));
        this.#paint();
    }

    get Element()
    {
        return this.button;
    }

    get OnlyDeployed()
    {
        return this.#onlyDeployed;
    }

    /** True when the list passes the kind and Only deployed choices. */
    Allows(list, isDeployed)
    {
        return this.#shownKinds.has(list.kind)
            && (!this.#onlyDeployed || isDeployed);
    }

    /** Shows every kind again, for a list the pane must reveal. */
    ShowAll()
    {
        this.#shownKinds = new Set(KindIds);
        this.#onlyDeployed = false;
        this.#paint();
    }

    #changes()
    {
        return (KindIds.length - this.#shownKinds.size) + Number(this.#onlyDeployed);
    }

    #paint()
    {
        const changes = this.#changes();
        this.badge.hidden = changes === NONE;
        this.badge.textContent = String(changes);
    }

    #setKind(kind, isShown)
    {
        if (isShown)
        {
            this.#shownKinds.add(kind);
        }
        else
        {
            this.#shownKinds.delete(kind);
        }
        this.#changed();
    }

    #changed()
    {
        this.#paint();
        this.#onChange();
    }

    #buildMenu()
    {
        return [
            RenderMenuHead(DeployText(FilterWords.head)),
            ...KindIds.map(kind => RenderMenuCheck({
                label: DeployText(FilterWords[kind]),
                checked: this.#shownKinds.has(kind),
                onChange: isShown => this.#setKind(kind, isShown),
            })),
            RenderMenuSeparator(),
            RenderMenuCheck({
                label: DeployText(FilterWords.onlyDeployed),
                checked: this.#onlyDeployed,
                onChange: (isOnly) =>
                {
                    this.#onlyDeployed = isOnly;
                    this.#changed();
                },
            }),
        ];
    }
}

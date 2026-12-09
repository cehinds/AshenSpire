// The Deploy & Lists pane's head: the "Deploy N & Play" split button. Its caret opens Reset to
// stock, Promote… and the merge strategy, so a folded or narrow pane still deploys.
import paneConfig from './deployPane.json' with { type: 'json' };
import {
    DeployText,
    Words,
} from './deployText.js';
import {
    RenderMenuHead,
    RenderMenuItem,
    RenderMenuSeparator,
} from './kit/vsMenuParts.js';
import {
    CloseDeployPopover,
    OpenDeployPopover,
} from './deployPopover.js';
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
const HeadWords = Words.pane.head;
const FooterWords = Words.pane.footer;

function strategyWord(strategy)
{
    return FooterWords.strategies[strategy]
        ? DeployText(FooterWords.strategies[strategy])
        : strategy;
}

export class DeployHead
{
    #handlers;
    #state = {
        count: 0,
        strategy: null,
        strategies: [],
        unavailable: false,
    };

    /** `handlers`: onDeploy(), onReset(), onPromote() and onStrategy(strategy). */
    constructor(handlers)
    {
        this.#handlers = handlers;
        this.main = Render({
            tag: DomTag.Button,
            type: InputType.button,
            className: Classes.primary,
            title: DeployText(HeadWords.deployTip),
        });
        this.main.addEventListener(DomEvent.Click, () => handlers.onDeploy());
        this.caret = Render({
            tag: DomTag.Button,
            type: InputType.button,
            className: Classes.primary,
            textContent: DeployText(HeadWords.caret),
        });
        this.caret.setAttribute(DomAttr.ariaLabel, DeployText(HeadWords.caretLabel));
        this.caret.setAttribute(DomAttr.ariaHasPopup, Values.popupMenu);
        this.caret.addEventListener(DomEvent.Click, () => this.#openMenu());
        this.root = Render(
            {
                tag: DomTag.Div,
                className: Classes.head,
            },
            [
                Render(
                    {
                        tag: DomTag.Div,
                        className: Classes.split,
                    },
                    [
                        this.main,
                        this.caret,
                    ],
                ),
            ],
        );
        this.Sync(this.#state);
    }

    get Element()
    {
        return this.root;
    }

    /** Shows the deployed count, the merge strategy and whether deploying is possible. */
    Sync(state)
    {
        this.#state = {
            ...this.#state,
            ...state,
        };
        const { count, unavailable } = this.#state;
        this.main.textContent = DeployText(HeadWords.deployPlay, { count });
        for (const button of [
            this.main,
            this.caret,
        ])
        {
            button.disabled = unavailable;
        }
        this.caret.title = unavailable
            ? DeployText(Words.pane.unavailable)
            : '';
    }

    #openMenu()
    {
        OpenDeployPopover(this.caret, () => this.#buildMenu(), { alignRight: true });
    }

    #buildMenu()
    {
        const pick = run => () =>
        {
            CloseDeployPopover();
            run();
        };
        return [
            RenderMenuItem({
                label: DeployText(FooterWords.reset),
                onPick: pick(() => this.#handlers.onReset()),
            }),
            RenderMenuItem({
                label: DeployText(FooterWords.promote),
                onPick: pick(() => this.#handlers.onPromote()),
            }),
            RenderMenuSeparator(),
            RenderMenuHead(DeployText(FooterWords.mergeHead)),
            ...this.#state.strategies.map(strategy => RenderMenuItem({
                label: strategyWord(strategy),
                selected: strategy === this.#state.strategy,
                onPick: pick(() => this.#handlers.onStrategy(strategy)),
            })),
        ];
    }
}

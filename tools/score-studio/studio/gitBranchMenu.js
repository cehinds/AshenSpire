// The topbar's Git branch split control: the current branch, a menu to switch, New branch…,
// Manage branches… and Fetch / Sync. Git runs only through the server's routes; a server that
// cannot (no --editor-write) leaves the control disabled with a tip.
import topbarConfig from './deployTopbar.json' with { type: 'json' };
import menuConfig from './kit/vsMenu.json' with { type: 'json' };
import {
    GetBranches,
    PostCreateBranch,
    PostFetch,
} from './deployClient.js';
import {
    DeployText,
    Words,
} from './deployText.js';
import {
    NotifyError,
    NotifySuccess,
} from './deployNotify.js';
import {
    AskNewBranchName,
    ShowManageBranches,
} from './gitBranchDialogs.js';
import { ConfirmedBranchSwitch } from './git/branchSwitchStudio.js';
import { VsMenu } from './kit/vsMenu.js';
import {
    RenderMenuHead,
    RenderMenuItem,
    RenderMenuSeparator,
} from './kit/vsMenuParts.js';
import { Render } from '../dialogKit.js';
import { SetCurrentBranch } from './git/branchState.js';
import { BranchName } from './status/branchStatus.js';
import {
    EmitStudioEvent,
    StudioEventNames,
} from './studioEvents.js';

const {
    classes: Classes,
    ids: Ids,
    tags: Tags,
    values: Values,
} = topbarConfig;

export class GitBranchMenu
{
    constructor()
    {
        this.branches = [];
        this.current = '';
        this.unavailable = false;
        this.main = this.#renderButton(Ids.branchMain, Classes.splitMain);
        this.caret = this.#renderButton(Ids.branchCaret, Classes.caret);
        this.caret.textContent = DeployText(Words.topbar.caret);
        this.menu = Render({
            tag: Tags.block,
            className: menuConfig.classes.menu,
        });
        this.root = Render(
            {
                tag: Tags.block,
                className: Classes.split,
            },
            [
                this.main,
                this.caret,
                this.menu,
            ],
        );
        this.controller = new VsMenu({
            root: this.root,
            menu: this.menu,
            triggers: [this.main, this.caret],
            onOpen: () => this.#renderMenu(),
        });
        this.#paint();
    }

    get Element()
    {
        return this.root;
    }

    /** Reads the branch list; an unavailable server disables the control. */
    async Refresh()
    {
        const answer = await GetBranches();
        this.unavailable = answer.unavailable || !answer.ok;
        this.branches = answer.ok
            ? answer.data.branches
            : [];
        this.current = answer.ok
            ? answer.data.current
            : '';
        this.#paint();
    }

    #renderButton(id, className)
    {
        return Render({
            tag: Tags.button,
            type: Values.buttonType,
            id,
            className,
        });
    }

    #paint()
    {
        this.main.textContent = DeployText(
            Words.topbar.branchLabel,
            {
                glyph: DeployText(Words.topbar.branchGlyph),
                branch: BranchName(this.current),
            },
        );
        const tip = this.unavailable
            ? DeployText(Words.topbar.unavailableTip)
            : DeployText(
                Words.topbar.branchTip,
                { branch: this.current },
            );
        this.main.title = tip;
        this.caret.title = tip;
        this.main.disabled = this.unavailable;
        this.caret.disabled = this.unavailable;
        SetCurrentBranch(this.current);
        EmitStudioEvent(StudioEventNames.branch);
    }

    #renderMenu()
    {
        const branchItems = this.branches.map(branch => RenderMenuItem({
            label: DeployText(
                Words.topbar.branchLabel,
                {
                    glyph: DeployText(Words.topbar.branchGlyph),
                    branch,
                },
            ),
            hint: branch === this.current
                ? DeployText(Words.topbar.currentHint)
                : '',
            selected: branch === this.current,
            onPick: () => this.#pick(branch),
        }));
        this.menu.replaceChildren(
            RenderMenuHead(DeployText(Words.topbar.branchMenuHead)),
            ...branchItems,
            RenderMenuSeparator(),
            this.#actionItem(Words.topbar.newBranch, () => this.#createBranch()),
            this.#actionItem(Words.topbar.manageBranches, () => this.#manage()),
            this.#actionItem(Words.topbar.fetchSync, () => this.#sync()),
        );
    }

    #actionItem(words, run)
    {
        return RenderMenuItem({
            label: DeployText(words),
            onPick: () =>
            {
                this.controller.Close();
                run();
            },
        });
    }

    #pick(branch)
    {
        this.controller.Close();
        ConfirmedBranchSwitch(branch, this.current);
    }

    async #createBranch()
    {
        const name = await AskNewBranchName();
        if (name)
        {
            this.#git(() => PostCreateBranch(name), Words.topbar.toasts.created, { branch: name });
        }
    }

    async #manage()
    {
        await this.Refresh();
        const chosen = await ShowManageBranches(this.branches, this.current);
        if (chosen)
        {
            ConfirmedBranchSwitch(chosen, this.current);
        }
    }

    #sync()
    {
        this.#git(() => PostFetch(), Words.topbar.toasts.fetched, {});
    }

    async #git(request, successWords, tokens)
    {
        const answer = await request();
        if (!answer.ok)
        {
            NotifyError(
                DeployText(Words.topbar.toasts.failed, { error: answer.error }),
                {
                    label: DeployText(Words.topbar.toasts.retry),
                    run: () => this.#git(request, successWords, tokens),
                },
            );
            return;
        }
        NotifySuccess(DeployText(successWords, tokens));
        await this.Refresh();
    }
}

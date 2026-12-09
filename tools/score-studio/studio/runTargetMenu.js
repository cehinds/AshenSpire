// The topbar's Run split control: the build target, its Run action, feature-flag checkboxes and
// Configure Deploy Lists…. The target and flags are kept in this browser.
import topbarConfig from './deployTopbar.json' with { type: 'json' };
import menuConfig from './kit/vsMenu.json' with { type: 'json' };
import { DeleteLocalDeploy } from './deployClient.js';
import {
    ApplyDeploySummary,
    DeployStatus,
    OnDeployStatusChanged,
} from './deployStatus.js';
import {
    DeployText,
    DeployPluralText,
    Words,
} from './deployText.js';
import {
    NotifyError,
    NotifyInfo,
} from './deployNotify.js';
import { SwitchToPlay } from './deployNavigation.js';
import { DeployToFeatureBranch } from './git/featureDeploy.js';
import { NotifyRunTargetChanged } from './deployRunTarget.js';
import {
    ReadStoredJson,
    WriteStoredJson,
} from './studioEnv.js';
import { VsMenu } from './kit/vsMenu.js';
import {
    RenderMenuCheck,
    RenderMenuHead,
    RenderMenuItem,
    RenderMenuSeparator,
} from './kit/vsMenuParts.js';
import { Render } from '../dialogKit.js';
import {
    DomEvent,
    DomTag,
    InputType,
} from './kit/dom.js';

const {
    actions: Actions,
    classes: Classes,
    ids: Ids,
    storageKeys: StorageKey,
    values: Values,
} = topbarConfig;
const NO_LISTS = 0;
const NO_FLAGS = 0;

function findTarget(id)
{
    return topbarConfig.targets.find(target => target.id === id)
        || topbarConfig.targets.find(target => target.id === topbarConfig.defaultTarget);
}

function defaultFlags()
{
    return Object.fromEntries(topbarConfig.flags.map(flag => [flag.id, flag.default]));
}

export class RunTargetMenu
{
    /** `onConfigure` runs for Configure Deploy Lists…; `onBranchChanged` after a branch is made. */
    constructor({ onConfigure, onBranchChanged })
    {
        this.onConfigure = onConfigure;
        this.onBranchChanged = onBranchChanged;
        this.targetId = findTarget(ReadStoredJson(StorageKey.target, null)).id;
        this.flags = {
            ...defaultFlags(),
            ...ReadStoredJson(StorageKey.flags, {}),
        };
        this.main = this.#renderButton(Ids.runMain, Classes.splitMainRun);
        this.caret = this.#renderButton(Ids.runCaret, Classes.caretRun);
        this.caret.textContent = DeployText(Words.topbar.caret);
        this.menu = Render({
            tag: DomTag.Div,
            className: [menuConfig.classes.menu, Classes.menuRight].join(Values.wordSeparator),
        });
        this.root = Render(
            {
                tag: DomTag.Div,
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
            triggers: [this.caret],
            onOpen: () => this.#renderMenu(),
        });
        this.main.addEventListener(DomEvent.Click, () => this.Run());
        OnDeployStatusChanged(() => this.#paint());
        this.#paint();
    }

    get Element()
    {
        return this.root;
    }

    get FeatureFlags()
    {
        return { ...this.flags };
    }

    /** Runs the selected target. */
    async Run()
    {
        const target = findTarget(this.targetId);
        if (target.action === Actions.openUrl)
        {
            window.open(target.url, topbarConfig.openUrlTarget, topbarConfig.openUrlFeatures);
            NotifyInfo(this.#toast(
                Words.topbar.toasts.runUrl,
                { target: this.#targetLabel(target) },
            ));
            return;
        }
        if (target.action === Actions.featureBranch)
        {
            await DeployToFeatureBranch(this.onBranchChanged);
            return;
        }
        if (target.action === Actions.stock && !(await this.#restoreStock()))
        {
            return;
        }
        SwitchToPlay();
        NotifyInfo(this.#toast(
            target.action === Actions.stock
                ? Words.topbar.toasts.runStock
                : Words.topbar.toasts.runLocal,
        ));
    }

    async #restoreStock()
    {
        const answer = await DeleteLocalDeploy();
        if (!answer.ok)
        {
            NotifyError(this.#toast(Words.topbar.toasts.runFailed, { error: answer.error }));
            return false;
        }
        ApplyDeploySummary(answer.data.summary);
        return true;
    }

    #toast(words, tokens)
    {
        return DeployText(words, tokens);
    }

    #targetLabel(target)
    {
        return DeployText(Words.topbar.targets[target.id].label);
    }

    #renderButton(id, className)
    {
        return Render({
            tag: DomTag.Button,
            type: InputType.button,
            id,
            className,
        });
    }

    #paint()
    {
        const target = findTarget(this.targetId);
        const status = DeployStatus();
        const showCount = target.action === Actions.localOverlay && status.listCount > NO_LISTS;
        const tokens = {
            glyph: DeployText(Words.topbar.runGlyph),
            target: this.#targetLabel(target),
        };
        this.main.textContent = showCount
            ? DeployPluralText(
                Words.topbar.runLabelWithLists,
                status.listCount,
                tokens,
            )
            : DeployText(Words.topbar.runLabel, tokens);
        this.main.title = status.unavailable && target.usesLocalServer
            ? DeployText(Words.topbar.unavailableTip)
            : DeployText(Words.topbar.runTip);
    }

    #choose(target)
    {
        this.targetId = target.id;
        WriteStoredJson(StorageKey.target, target.id);
        NotifyRunTargetChanged();
        this.controller.Close();
        this.#paint();
        NotifyInfo(this.#toast(
            Words.topbar.toasts.targetSelected,
            { target: this.#targetLabel(target) },
        ));
    }

    #renderMenu()
    {
        const unavailable = DeployStatus().unavailable;
        const targets = topbarConfig.targets.map(target => RenderMenuItem({
            label: this.#targetLabel(target),
            hint: DeployText(Words.topbar.targets[target.id].hint),
            selected: target.id === this.targetId,
            disabled: unavailable && target.usesLocalServer,
            title: unavailable && target.usesLocalServer
                ? DeployText(Words.topbar.unavailableTip)
                : '',
            onPick: () => this.#choose(target),
        }));
        this.menu.replaceChildren(
            RenderMenuHead(DeployText(Words.topbar.targetMenuHead)),
            ...targets,
            RenderMenuSeparator(),
            ...this.#renderFlags(),
            RenderMenuItem({
                label: DeployText(Words.topbar.configure),
                onPick: () =>
                {
                    this.controller.Close();
                    this.onConfigure();
                },
            }),
        );
    }

    /** The flag checkboxes with their head and separator, or nothing when no flag is shown. */
    #renderFlags()
    {
        const shown = topbarConfig.flags.filter(flag => flag.shown);
        if (shown.length === NO_FLAGS)
        {
            return [];
        }
        const checks = shown.map(flag => RenderMenuCheck({
            label: DeployText(Words.topbar.flags[flag.id]),
            checked: Boolean(this.flags[flag.id]),
            onChange: checked => this.#setFlag(flag.id, checked),
        }));
        return [
            RenderMenuHead(DeployText(Words.topbar.flagsHead)),
            ...checks,
            RenderMenuSeparator(),
        ];
    }

    #setFlag(flagId, checked)
    {
        this.flags[flagId] = checked;
        WriteStoredJson(StorageKey.flags, this.flags);
    }
}

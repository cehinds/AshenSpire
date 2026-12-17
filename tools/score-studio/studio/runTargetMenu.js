// The topbar's Run split control: the build target, its Run action, feature-flag checkboxes and
// Configure Deploy Lists…. The target and flags are kept in this browser.
import topbarConfig from './deployTopbar.json' with { type: 'json' };
import menuConfig from './kit/vsMenu.json' with { type: 'json' };
import {
    DeployStatus,
    OnDeployStatusChanged,
} from './deployStatus.js';
import {
    DeployText,
    DeployPluralText,
    Words,
} from './deployText.js';
import { NotifyInfo } from './deployNotify.js';
import { SwitchToPlay } from './deployNavigation.js';
import {
    ActiveRunTarget,
    NotifyRunTargetChanged,
    RunTargets,
    StoreRunTarget,
} from './deployRunTarget.js';
import { RunTargetAction } from './runTargetActions.js';
import { ReadStoredJson, WriteStoredJson } from './studioEnv.js';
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

function defaultFlags()
{
    return Object.fromEntries(topbarConfig.flags.map(flag => [flag.id, flag.default]));
}

function toast(words, tokens)
{
    return DeployText(words, tokens);
}

function targetLabel(target)
{
    return DeployText(Words.topbar.targets[target.id].label);
}

export class RunTargetMenu
{
    /** `onConfigure` runs for Configure Deploy Lists…; `onBranchChanged` after a branch is made. */
    constructor({ onConfigure, onBranchChanged })
    {
        this.onConfigure = onConfigure;
        this.onBranchChanged = onBranchChanged;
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
        const target = ActiveRunTarget();
        await RunTargetAction(target, {
            showPlay: SwitchToPlay,
            onBranchChanged: this.onBranchChanged,
        });
    }

    /** Repaints the Run button, for when the open project changes what it runs. */
    Repaint()
    {
        this.#paint();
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
        const target = ActiveRunTarget();
        const status = DeployStatus();
        const showCount = target.action === Actions.localOverlay && status.listCount > NO_LISTS;
        const tokens = {
            glyph: DeployText(Words.topbar.runGlyph),
            target: targetLabel(target),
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
        StoreRunTarget(target.id);
        NotifyRunTargetChanged();
        this.controller.Close();
        this.#paint();
        NotifyInfo(toast(
            Words.topbar.toasts.targetSelected,
            { target: targetLabel(target) },
        ));
    }

    #renderMenu()
    {
        const unavailable = DeployStatus().unavailable;
        const chosenId = ActiveRunTarget().id;
        const targets = RunTargets().map(target => RenderMenuItem({
            label: targetLabel(target),
            hint: DeployText(Words.topbar.targets[target.id].hint),
            selected: target.id === chosenId,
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

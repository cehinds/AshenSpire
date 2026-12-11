// Runs Row B's Code toolbar commands against the Code view, Solution Explorer and Game rules,
// and reports live enabled/active toggle states so toolbar buttons stay synced.
import config from './codeToolsActions.json' with { type: 'json' };
import viewTools from './codeViewTools.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { RevealPane } from '../hosted/revealPane.js';
import { Modal } from '../kit/modal.js';
import { RevealRulesPane } from '../menus/rulesPaneReveal.js';
import { WorkspaceToast } from '../kit/toast.js';
import { OnCodeChange } from './codeState.js';
import {
    ActiveCodeInfo,
    FormatActiveCodeJson,
    IsCodeDiffOpen,
    IsCodeFindOpen,
    IsCodeShown,
    IsCodeWrapOn,
    JumpActiveBookmark,
    JumpCodeToLine,
    OnCodeUiChange,
    RegisterCodeShortcut,
    ToggleActiveBookmark,
    ToggleCodeDiff,
    ToggleCodeFind,
    ToggleCodeWrap,
    ValidateActiveCodeJson,
} from './codeView.js';

const { panes, toolIds, explorerSearchSelector, textKeys, zero, one, prevStep, nextStep } = config;
const DIGITS_ONLY = new RegExp(config.digitsPattern);
let shortcutRegistered = false;

function withCodeShown(action)
{
    if (IsCodeShown())
    {
        action();
        return;
    }
    RevealPane(panes.code);
    requestAnimationFrame(action);
}

function focusExplorerSearch()
{
    RevealPane(panes.explorer);
    requestAnimationFrame(() =>
    {
        const input = document.querySelector(explorerSearchSelector);
        input?.focus();
        input?.select();
    });
}

function runValidateOrRules()
{
    if (!ActiveCodeInfo().hasFile)
    {
        RevealRulesPane();
        return;
    }
    withCodeShown(() =>
    {
        const result = ValidateActiveCodeJson();
        if (result.ok)
        {
            WorkspaceToast(StudioText(textKeys.jsonValid, { name: result.fileName }));
            return;
        }
        if (result.problem)
        {
            WorkspaceToast(StudioText(textKeys.jsonInvalid, {
                line: result.problem.line ?? StudioText(textKeys.unknownLine),
                message: result.problem.message,
            }));
        }
    });
}

function runWrap()
{
    const wrapped = ToggleCodeWrap();
    WorkspaceToast(StudioText(wrapped ? textKeys.wrapOn : textKeys.wrapOff));
}

function runFind()
{
    if (!ActiveCodeInfo().hasFile)
    {
        WorkspaceToast(StudioText(textKeys.noFile));
        return;
    }
    withCodeShown(() => ToggleCodeFind());
}

async function runGoToLine()
{
    const info = ActiveCodeInfo();
    if (!info.hasFile)
    {
        WorkspaceToast(StudioText(textKeys.noFile));
        return;
    }
    RevealPane(panes.code);
    const raw = await Modal({
        title: StudioText(textKeys.goToLineTitle),
        text: StudioText(textKeys.goToLineText, { max: info.lineCount }),
        input: String(info.currentLine),
        confirm: StudioText(textKeys.goToLineConfirm),
    });
    if (raw === null)
    {
        return;
    }
    const target = DIGITS_ONLY.test(raw) ? Number.parseInt(raw, config.radix) : zero;
    if (!Number.isInteger(target) || target < one || target > info.lineCount)
    {
        WorkspaceToast(StudioText(textKeys.goToLineInvalid, { max: info.lineCount }));
        return;
    }
    withCodeShown(() => JumpCodeToLine(target));
}

function runFormat()
{
    if (!ActiveCodeInfo().hasFile)
    {
        WorkspaceToast(StudioText(textKeys.noFile));
        return;
    }
    withCodeShown(() =>
    {
        const result = FormatActiveCodeJson();
        if (result.noFile)
        {
            WorkspaceToast(StudioText(textKeys.noFile));
            return;
        }
        if (result.readOnly)
        {
            WorkspaceToast(StudioText(textKeys.readOnly));
            return;
        }
        if (result.problem)
        {
            WorkspaceToast(StudioText(textKeys.formatError, {
                line: result.problem.line ?? StudioText(textKeys.unknownLine),
            }));
            return;
        }
        WorkspaceToast(StudioText(result.changed ? textKeys.formatted : textKeys.alreadyFormatted));
    });
}

function runBookmark()
{
    if (!ActiveCodeInfo().hasFile)
    {
        WorkspaceToast(StudioText(textKeys.noFile));
        return;
    }
    withCodeShown(() =>
    {
        const result = ToggleActiveBookmark();
        if (result.ok)
        {
            const key = result.added ? textKeys.bookmarkAdded : textKeys.bookmarkRemoved;
            WorkspaceToast(StudioText(key, { line: result.line }));
        }
    });
}

function runJumpBookmark(step)
{
    if (!ActiveCodeInfo().hasFile)
    {
        WorkspaceToast(StudioText(textKeys.noFile));
        return;
    }
    withCodeShown(() =>
    {
        const result = JumpActiveBookmark(step);
        if (!result.ok)
        {
            WorkspaceToast(StudioText(textKeys.noBookmarks));
        }
    });
}

function runCompare()
{
    if (!ActiveCodeInfo().hasFile)
    {
        WorkspaceToast(StudioText(textKeys.noFile));
        return;
    }
    withCodeShown(() =>
    {
        const result = ToggleCodeDiff();
        if (!result.ok && !result.hasChanges)
        {
            WorkspaceToast(StudioText(textKeys.noDiffChanges));
        }
    });
}

const Runners = Object.freeze({
    [toolIds.build]: runValidateOrRules,
    [toolIds.findFiles]: focusExplorerSearch,
    [toolIds.wrap]: runWrap,
    [toolIds.find]: runFind,
    [toolIds.goToLine]: runGoToLine,
    [toolIds.format]: runFormat,
    [toolIds.bookmark]: runBookmark,
    [toolIds.prevBookmark]: () => runJumpBookmark(prevStep),
    [toolIds.nextBookmark]: () => runJumpBookmark(nextStep),
    [toolIds.compare]: runCompare,
});

/** Runs the wired Code toolbar action for `toolId`. */
export function RunCodeTool(toolId)
{
    Runners[toolId]?.();
}

/** Returns { enabled, active } for Row B's Code toolbar button `toolId`. */
export function CodeToolState(toolId)
{
    const info = ActiveCodeInfo();
    if (toolId === toolIds.wrap)
    {
        return { enabled: true, active: IsCodeWrapOn() };
    }
    if (toolId === toolIds.findFiles || toolId === toolIds.build)
    {
        return { enabled: true, active: false };
    }
    if (toolId === toolIds.find)
    {
        return { enabled: info.hasFile, active: info.hasFile && IsCodeFindOpen() };
    }
    if (toolId === toolIds.format)
    {
        return { enabled: info.hasFile && info.writable, active: false };
    }
    if (toolId === toolIds.bookmark)
    {
        return { enabled: info.hasFile && !info.diffOpen, active: info.onBookmark };
    }
    if (toolId === toolIds.prevBookmark || toolId === toolIds.nextBookmark)
    {
        return { enabled: info.hasFile && info.bookmarkCount > zero, active: false };
    }
    if (toolId === toolIds.compare)
    {
        const open = IsCodeDiffOpen();
        return { enabled: info.hasFile && (open || info.hasChanges), active: open };
    }
    return { enabled: info.hasFile, active: false };
}

/** Subscribes `listener` to Code view / tab changes and registers Ctrl+G go-to-line shortcut. */
export function SubscribeCodeTools(listener)
{
    if (!shortcutRegistered)
    {
        shortcutRegistered = true;
        RegisterCodeShortcut(viewTools.keys.goToLine, runGoToLine);
    }
    const stopCode = OnCodeChange(listener);
    const stopUi = OnCodeUiChange(listener);
    return () =>
    {
        stopCode();
        stopUi();
    };
}

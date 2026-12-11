// Pane D header for an inspected Character: inline editable display name, kind badge, dirty pill,
// Save, Revert, Undo/Redo, Open Source in Codebase, Test in Sandbox, and Duplicate/Delete menu.
import inspector from '../config/inspector.json' with { type: 'json' };
import config from './characterConfig.json' with { type: 'json' };
import textKeys from './characterTextKeys.json' with { type: 'json' };
import { GameWriters, KeepsEditsInProject } from '../../projectWriteGuard.js';
import { StudioText } from '../../../studioText.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    KeyName,
} from '../../kit/dom.js';
import { StepHistory, UndoLast } from '../../history.js';
import { UpdateSandboxScenario } from '../../playDebug/playSandboxScenarioModel.js';
import { StartPlayFight } from '../../playView.js';
import { ShowGame } from '../topbar/showGame.js';
import { TileMenuEntries } from '../gallery/galleryTileMenu.js';
import { El } from '../kit/el.js';
import { BindMenu } from '../kit/menu.js';
import { MenuButton } from '../kit/components.js';
import { CustomModal, Modal } from '../kit/modal.js';
import { WorkspaceToast } from '../kit/toast.js';
import { OpenRecordJson } from '../nav/navCode.js';
import { InspectedRecord, ShowInspectedRecord } from '../inspector/inspectorState.js';
import { RedrawInspector } from '../inspector/inspectorRedraw.js';
import { BuildCharacterDiffSummary } from './characterPersistence.js';
import {
    DeleteCustomCharacter,
    DuplicateCharacterRecord,
    HydrateCharacter,
    HasCharacterOverride,
    IsCharacterDirty,
    PatchCharacter,
    RevertCharacter,
    SaveCharacterNow,
    StockCharacterSnapshot,
} from './characterModel.js';
import { ActionButton, TextOf } from './characterUiHelpers.js';

const {
    classes: inspClasses,
    record: layout,
} = inspector;
const {
    numbers: ciNums,
    flags: ciFlags,
    classes,
    glyphs,
    kindId,
    defaults,
    separators,
    strings,
} = config;
const { header: hKeys } = textKeys;
const REDO_STEP = defaults.redoStep;

function commitName(character, nextName)
{
    if (!nextName || nextName === character.name)
    {
        RedrawInspector();
        return;
    }
    PatchCharacter(character.id, (draft) =>
    {
        draft.name = nextName;
    });
}

function buildNameInput(character)
{
    const input = El(DomTag.Input, inspClasses.nameEdit);
    input.value = character.name;
    input.title = TextOf(hKeys.nameTip);
    input.setAttribute(DomAttr.ariaLabel, TextOf(hKeys.nameLabel));
    input.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (event.key === KeyName.Enter)
        {
            event.preventDefault();
            input.blur();
        }
        if (event.key === KeyName.Escape)
        {
            input.value = character.name;
            input.blur();
        }
    });
    input.addEventListener(DomEvent.Change, () => commitName(character, input.value.trim()));
    return input;
}

function kindBadge(character)
{
    const key = [textKeys.badgePrefix, character.kind].join(config.separators.dot);
    return El(DomTag.Span, layout.kindLabelClasses, StudioText(key));
}

async function openReviewDiffModal(character)
{
    const stock = StockCharacterSnapshot(character.id);
    const diff = BuildCharacterDiffSummary(stock, character);
    const wrap = El(DomTag.Div, classes.diffList);
    wrap.append(El(
        DomTag.Div,
        classes.diffTarget,
        TextOf(hKeys.diffTargetPrefix, {
            files: diff.targetFiles.join(separators.comma),
        }),
    ));
    if (!diff.entries.length)
    {
        wrap.append(El(DomTag.Div, classes.muted, TextOf(hKeys.diffEmpty)));
    }
    for (const item of diff.entries)
    {
        const row = El(DomTag.Div, classes.diffRow);
        row.append(
            El(DomTag.Span, classes.diffField, TextOf(item.key)),
            El(
                DomTag.Span,
                classes.diffVals,
                [item.before || glyphs.minus, item.after || glyphs.minus].join(separators.arrow),
            ),
        );
        wrap.append(row);
    }
    const ok = await CustomModal({
        title: TextOf(hKeys.diffTitle, { name: character.name }),
        confirm: TextOf(hKeys.diffSaveConfirm),
        cancel: TextOf(hKeys.cancel),
        fill: (box) =>
        {
            box.append(wrap);
            return {
                read: () => ciFlags.yes,
                focus: (confirm) => confirm?.focus(),
                enterConfirms: ciFlags.yes,
            };
        },
    });
    if (ok)
    {
        await handleSave(character);
    }
}

function dirtyBadge(character, isDirty)
{
    if (!isDirty)
    {
        return El(DomTag.Span, classes.dirtyPill, TextOf(hKeys.cleanBadge));
    }
    return ActionButton(
        TextOf(hKeys.dirtyBadge),
        classes.dirtyClickable,
        () => openReviewDiffModal(character),
        TextOf(hKeys.reviewChangesTip),
    );
}

async function handleSave(character)
{
    const result = await SaveCharacterNow(character.id);
    const toastKey = result.savedToFile
        ? hKeys.savedToast
        : hKeys.savedDraftToast;
    WorkspaceToast(TextOf(toastKey, { name: character.name }), null);
    RedrawInspector();
}

function handleRevert(character)
{
    if (RevertCharacter(character.id))
    {
        WorkspaceToast(TextOf(hKeys.revertedToast, { name: character.name }), null);
    }
}

function handleTestSandbox(character)
{
    const patch = character.enemy
        ? {
            enemyId: character.id,
            customActive: ciFlags.yes,
        }
        : {
            classId: character.classId || character.id,
            customActive: ciFlags.yes,
        };
    UpdateSandboxScenario(patch);
    ShowGame();
    StartPlayFight();
    WorkspaceToast(TextOf(hKeys.sandboxLaunched, { name: character.name }), null);
}

function handleDuplicate(character)
{
    const copyName = StudioText(textKeys.copyNameKey, { name: character.name });
    const copy = DuplicateCharacterRecord(character.id, copyName);
    if (copy)
    {
        ShowInspectedRecord(kindId, copy.id);
    }
}

async function handleDelete(character)
{
    if (character.builtin)
    {
        WorkspaceToast(TextOf(hKeys.cannotDeleteBuiltIn, { name: character.name }), null);
        return;
    }
    const ok = await Modal({
        title: TextOf(hKeys.confirmDeleteTitle, { name: character.name }),
        text: TextOf(hKeys.confirmDeleteBody, { name: character.name }),
        confirm: TextOf(hKeys.confirmDeleteButton),
        cancel: TextOf(hKeys.cancel),
        danger: ciFlags.yes,
    });
    if (ok)
    {
        DeleteCustomCharacter(character.id);
    }
}

function buildMoreMenu(character, target)
{
    const more = MenuButton();
    BindMenu(more, () => [
        {
            icon: glyphs.plus,
            label: TextOf(hKeys.duplicate),
            run: () => handleDuplicate(character),
        },
        {
            icon: glyphs.remove,
            label: TextOf(hKeys.delete),
            danger: ciFlags.yes,
            run: character.builtin
                ? undefined
                : () => handleDelete(character),
        },
        ...TileMenuEntries(target, null, layout.hiddenMenuActions),
    ]);
    return more;
}

function buildActionToolbar(character, isDirty)
{
    const bar = El(DomTag.Div, classes.headerBar);
    const saveBtn = ActionButton(
        TextOf(hKeys.save),
        isDirty ? classes.primaryBtn : classes.cleanSaveBtn,
        () => handleSave(character),
        TextOf(KeepsEditsInProject(GameWriters.characterSave)
            ? hKeys.saveProjectTip
            : hKeys.saveTip),
    );
    const revertBtn = ActionButton(
        TextOf(hKeys.revert),
        classes.ctlBtn,
        () => handleRevert(character),
        TextOf(hKeys.revertTip),
    );
    revertBtn.disabled = !character.builtin || !HasCharacterOverride(character.id);
    const undoBtn = ActionButton(
        glyphs.undo,
        classes.ctlBtn,
        () => UndoLast(),
        TextOf(hKeys.undoTip),
    );
    const redoBtn = ActionButton(
        glyphs.redo,
        classes.ctlBtn,
        () => StepHistory({ redo: REDO_STEP }),
        TextOf(hKeys.redoTip),
    );
    const codeBtn = ActionButton(
        TextOf(hKeys.openSource),
        classes.ctlBtn,
        () => OpenRecordJson(kindId, character.id),
        TextOf(hKeys.openSourceTip),
    );
    const sandboxBtn = ActionButton(
        TextOf(hKeys.testSandbox),
        classes.accentBtn,
        () => handleTestSandbox(character),
        TextOf(hKeys.testSandboxTip),
    );
    bar.append(
        dirtyBadge(character, isDirty),
        undoBtn,
        redoBtn,
        revertBtn,
        saveBtn,
        codeBtn,
        sandboxBtn,
    );
    return bar;
}

/** Builds the sticky action toolbar rendered at the top of the Character Inspector body. */
export function CharacterActionToolbar(character)
{
    return buildActionToolbar(character, IsCharacterDirty(character.id));
}

/** Builds pane D's compact header (inline editable name, kind badge, and actions menu). */
export function CharacterHeaderParts()
{
    const target = InspectedRecord();
    const character = target && HydrateCharacter(target.id);
    const identity = El(DomTag.Div, inspClasses.dCard);
    const right = El(DomTag.Div, inspClasses.dRight);
    if (!character)
    {
        return {
            identity,
            right,
        };
    }
    identity.append(
        buildNameInput(character),
        kindBadge(character),
    );
    right.append(buildMoreMenu(character, target));
    return {
        identity,
        right,
    };
}

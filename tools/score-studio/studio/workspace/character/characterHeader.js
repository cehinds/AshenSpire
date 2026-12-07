// Pane D header for an inspected Character: inline editable display name, kind badge, dirty pill,
// Save, Revert, Undo/Redo, Open Source in Codebase, Test in Sandbox, and Duplicate/Delete menu.
import inspector from '../config/inspector.json' with { type: 'json' };
import config from './characterConfig.json' with { type: 'json' };
import textKeys from './characterTextKeys.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent, KeyName } from '../../kit/dom.js';
import { StepHistory, UndoLast } from '../../history.js';
import { UpdateSandboxScenario } from '../../playDebug/playSandboxScenarioModel.js';
import { StartPlayFight } from '../../playView.js';
import { ShowGame } from '../topbar/showGame.js';
import { TileMenuEntries } from '../gallery/galleryTileMenu.js';
import { El } from '../kit/el.js';
import { BindMenu } from '../kit/menu.js';
import { MenuButton } from '../kit/components.js';
import { Modal } from '../kit/modal.js';
import { WorkspaceToast } from '../kit/toast.js';
import { OpenRecordJson } from '../nav/navCode.js';
import { InspectedRecord, ShowInspectedRecord } from '../inspector/inspectorState.js';
import { RedrawInspector } from '../inspector/inspectorRedraw.js';
import {
    DeleteCustomCharacter,
    DuplicateCharacterRecord,
    HydrateCharacter,
    IsCharacterDirty,
    PatchCharacter,
    RevertCharacter,
    SaveCharacterNow,
} from './characterModel.js';
import { ActionButton, TextOf } from './characterUiHelpers.js';

const { classes: inspClasses, tags: inspTags, attributes: inspAttrs, record: layout } = inspector;
const { classes, glyphs, kindId, strings } = config;
const { header: hKeys } = textKeys;
const REDO_STEP = 1;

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
    const input = El(inspTags.input, inspClasses.nameEdit);
    input.value = character.name;
    input.title = TextOf(hKeys.nameTip);
    input.setAttribute(inspAttrs.ariaLabel, TextOf(hKeys.nameLabel));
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
    return El(inspTags.span, layout.kindLabelClasses, StudioText(key));
}

function dirtyBadge(isDirty)
{
    const pill = El(
        inspTags.span,
        classes.dirtyPill,
        TextOf(isDirty
            ? hKeys.dirtyBadge
            : hKeys.cleanBadge),
    );
    pill.classList.toggle(classes.dirtyOn, isDirty);
    return pill;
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
            customActive: true,
        }
        : {
            classId: character.classId || character.id,
            customActive: true,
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
        danger: true,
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
            danger: true,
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
    const bar = El(inspTags.div, classes.headerBar);
    const saveBtn = ActionButton(
        TextOf(hKeys.save),
        classes.primaryBtn,
        () => handleSave(character),
        TextOf(hKeys.saveTip),
    );
    const revertBtn = ActionButton(
        TextOf(hKeys.revert),
        classes.ctlBtn,
        () => handleRevert(character),
        TextOf(hKeys.revertTip),
    );
    revertBtn.disabled = !character.builtin || !isDirty;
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
        classes.primaryBtn,
        () => handleTestSandbox(character),
        TextOf(hKeys.testSandboxTip),
    );
    bar.append(
        dirtyBadge(isDirty),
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
    const identity = El(inspTags.div, inspClasses.dCard);
    const right = El(inspTags.div, inspClasses.dRight);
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

// Edits to the selected card: one undo step per typing burst, live number edits rescored in place,
// Auto text, and the mutate path every inspector control uses.
import { RefreshSubclassCard } from '../../../src/model/subclassCardGenerator.js';
import { CreateEditBursts } from '../workingContext.js';
import { state } from './studioState.js';
import { PushHistory } from './history.js';
import { SaveDraft } from './draft.js';
import { SyncAutoNames } from './naming.js';
import { RefreshDerivedTags } from './cardModel.js';
import { ComputeShiftCount, UpdateCardTileInPlace } from './cardGallery.js';
import { RenderCardWithLayers } from './cardFace.js';
import { RenderInspector } from './inspector.js';
import { RefreshInspectorScoreInPlace } from './inspectorScore.js';
import { TextFromEffects } from './effectText.js';
import { UpgradePreview } from './upgradePreview.js';
import { KeepAuthoredUpgrade } from './upgradeBlock.js';
import { EntityEditor } from './kit/entityEditor.js';
import { StorageKeys } from './kit/storage.js';
import { StudioSettings } from './kit/studioConfig.js';
import cardEditConfig from './cardEdit.json' with { type: 'json' };

// Card text Auto: while on, every feature edit rewrites the card text from its effects.
// Typing in the text box turns it off, so the designer's own words are never overwritten.
export const AUTO_TEXT_KEY = StorageKeys.autoText;
const AUTO_TEXT_TOGGLE_ID = cardEditConfig.ids.autoTextToggle;
const TEXT_INPUT_ID = cardEditConfig.ids.textInput;
const INSPECTOR_PREVIEW_ID = cardEditConfig.ids.inspectorPreview;
const SUBCLASS_PREFIX = cardEditConfig.subclassPrefix;
const TEXT_EDIT_BURST_MS = StudioSettings.timing.textEditBurstMs;

// One undo step per typing burst. A change of active entity ends every open burst.
export const editBursts = CreateEditBursts({
    pushHistory: () => PushHistory(),
    delayMs: TEXT_EDIT_BURST_MS,
});

export function CreateEditBurst()
{
    return editBursts.create();
}

function isAutoText()
{
    return Boolean(document.getElementById(AUTO_TEXT_TOGGLE_ID)?.checked);
}

/**
 * True when Studio writes this card's text from its effects: the card's own flag wins, and a
 * card with no flag follows the global Auto toggle (toggleOn).
 */
export function AutoTextApplies(def, toggleOn)
{
    if (def._autoText !== undefined)
    {
        return def._autoText;
    }
    return toggleOn;
}

/** A card flagged Auto that gets its text typed keeps those words from then on. */
export function KeepOwnText(def)
{
    if (def._autoText === true)
    {
        def._autoText = false;
    }
}

function applyAutoText(def)
{
    if (!AutoTextApplies(def, isAutoText()))
    {
        return;
    }
    def.textTemplate = TextFromEffects(def);
    const textInput = document.getElementById(TEXT_INPUT_ID);
    if (textInput && document.activeElement !== textInput)
    {
        textInput.value = def.textTemplate;
    }
}

export function RefreshSubclassEdit(def)
{
    if (!def.id?.startsWith(SUBCLASS_PREFIX))
    {
        return;
    }
    const refreshed = RefreshSubclassCard(def, {
        scoring: state.scoring,
        rebuildText: false,
    });
    const kept = KeepAuthoredUpgrade(def, refreshed);
    delete def.upgrade;
    Object.assign(def, kept);
}

export function ClearNewDraft(def)
{
    if (!def._newDraft)
    {
        return;
    }
    delete def._newDraft;
    if (def._autoText === false)
    {
        delete def._autoText;
    }
}

export function PrepareCardEdit(def)
{
    ClearNewDraft(def);
    RefreshSubclassEdit(def);
}

function markEdited(def, beforeEdit)
{
    if (JSON.stringify(def) === beforeEdit)
    {
        return;
    }
    ClearNewDraft(def);
    def._edited = true;
}

function cardOverridesMap(create)
{
    if (create)
    {
        state.scoring.overrides ||= {};
    }
    return state.scoring.overrides;
}

/** Card gallery editor extending EntityEditor with Auto text, Auto-name and subclass refresh. */
export class CardEditor extends EntityEditor
{
    constructor()
    {
        super({
            list: () => state.cards,
            keyField: cardEditConfig.keyField,
            selectedKey: () => state.selectedCardId,
            pushHistory: PushHistory,
            saveDraft: SaveDraft,
            overrideRules: () => StudioSettings.overrides.card,
            overridesMap: cardOverridesMap,
            entityOverrideField: cardEditConfig.overrideField,
            defaultAutoName: true,
            liveAutoName: true,
            overrideThroughEdit: true,
        });
    }

    afterEdit(
        def,
        beforeEdit,
        {
            autoText = true,
            autoName = true,
        } = {},
    )
    {
        markEdited(def, beforeEdit);
        // Auto text and Auto-name run in the same step as the edit, so one undo reverts all three.
        if (autoText)
        {
            applyAutoText(def);
        }
        if (autoName)
        {
            SyncAutoNames({ render: false });
        }
        RefreshDerivedTags(def);
        RefreshSubclassEdit(def);
    }

    renderAfterEdit(def)
    {
        // Targeted update: refresh only the inspector and this one card tile.
        RenderInspector();
        UpdateCardTileInPlace(def.id);
        ComputeShiftCount();
    }

    afterLiveEdit(def)
    {
        ClearNewDraft(def);
        def._edited = true;
        applyAutoText(def);
        RefreshDerivedTags(def);
        RefreshSubclassEdit(def);
        RefreshInspectorScoreInPlace(def);
    }
}

export const cardEditor = new CardEditor();

export function SelectedCardDef()
{
    return cardEditor.Selected() ?? undefined;
}

// Applies a typed or spun number without rebuilding the inspector, then rescores in place.
export function ApplyLiveCardEdit(burst, applyEdit)
{
    cardEditor.EditLive(burst, applyEdit);
}

// Refreshes what sits outside the feature list once a number edit is committed.
export function CommitLiveCardEdit()
{
    const def = SelectedCardDef();
    if (!def)
    {
        return;
    }
    RenderCardWithLayers(
        def,
        document.getElementById(INSPECTOR_PREVIEW_ID),
        null,
        UpgradePreview.upgraded,
    );
    UpdateCardTileInPlace(def.id);
    ComputeShiftCount();
}

export function MutateSelectedCard(applyEdit, options = {})
{
    cardEditor.Edit(applyEdit, options);
}

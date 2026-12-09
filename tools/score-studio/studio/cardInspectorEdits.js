// The card inspector's own fields: name and Auto-name, text and Auto text, preview size, card
// basics, schools, target and costs. Wire() adds their listeners; cardFeatureEdits wires features.
import editTable from './cardInspectorEdits.json' with { type: 'json' };
import { Notify } from './kit/text.js';
import {
    AUTO_TEXT_KEY,
    KeepOwnText,
    ApplyLiveCardEdit,
    CommitLiveCardEdit,
    CreateEditBurst,
    MutateSelectedCard,
    SelectedCardDef,
} from './cardEdit.js';
import {
    SetCardKind,
    SetCardSchools,
    SetCardTarget,
} from './cardModel.js';
import { TextFromEffects } from './effectText.js';
import { registries } from './studioCore.js';
import { RenderCardTextView } from './cardTextView.js';
import {
    ApplyCostRule,
    PinStudioMana,
    PinStudioStamina,
} from './chargedCosts.js';
import { fitCardFace } from '../../../src/ui/components/card.js';
import {
    ReadStoredJson,
    WriteStoredJson,
} from './studioEnv.js';
import { ById, MaybeById } from './kit/dom.js';
import { BindControls } from './kit/controlBinder.js';
import { StorageKey } from './kit/storage.js';

const FieldId = Object.freeze(editTable.inspectorFieldIds);
const ui = editTable.inspectorUi;
const UI_FLAGS = ui.flags;
const CARDS_LAYOUT_SELECTOR = ui.cardsLayoutSelector;
const PREVIEW_CARD_SELECTOR = ui.previewCardSelector;
const INSPECTOR_WIDTH_PROPERTY = ui.inspectorWidthProperty;
const PREVIEW_WIDTH_PROPERTY = ui.previewWidthProperty;
const PIXEL_UNIT = ui.pixelUnit;
const HP_COST_OP = ui.hpCostOp;
/** The effect op an HP cost is written as, for code that reads it back. */
export const HpCostOp = HP_COST_OP;
const SELF_TARGET = ui.selfTarget;
const AUTO_NAME_OFF_TEXT = ui.autoNameOffToastKey;

/** Edits the HP cost effect in place so the feature rows' effect indexes stay valid while typing. */
export function SetHpCost(def, amount)
{
    def.effects ||= [];
    const hpEffect = def.effects.find(effect => effect.op === HP_COST_OP);
    if (hpEffect)
    {
        hpEffect.amount = amount;
    }
    else if (amount > 0)
    {
        def.effects.push({
            op: HP_COST_OP,
            target: SELF_TARGET,
            amount,
        });
    }
}

const CostSetters = Object.freeze({
    stamina: (def, amount) => PinStudioStamina(def, amount, shownCosts()),
    mana: (def, amount) => PinStudioMana(def, amount, shownCosts()),
    hpCost: SetHpCost,
});

// The basics selects, each applying its chosen value to the card.
const SelectEdits = Object.freeze({
    type: (def, value) => SetCardKind(def, value),
    class: (def, value) =>
    {
        def.class = value;
    },
    rarity: (def, value) =>
    {
        def.rarity = value;
    },
    target: (def, value) => SetCardTarget(def, value),
});

function nonNegative(input)
{
    return Math.max(0, Number(input.value) || 0);
}

// The SP and MP fields show the charged price, so the side not being edited keeps what it shows.
function shownCosts()
{
    return {
        stamina: nonNegative(ById(FieldId.stamina)),
        mana: nonNegative(ById(FieldId.mana)),
    };
}

function isZeroHpCost(effect)
{
    return effect.op === HP_COST_OP && !effect.amount;
}

// Typing records one undo step per editing burst, not one per keystroke.
function typeName(event, nameBurst)
{
    // Snapshot first, so undo brings Auto-name back on along with the old name.
    nameBurst.begin();
    const def = SelectedCardDef();
    if (def?._autoName)
    {
        def._autoName = false;
        Notify(AUTO_NAME_OFF_TEXT);
    }
    MutateSelectedCard(edited =>
    {
        edited.name = event.target.value;
    }, {
        recordHistory: false,
        autoName: false,
    });
}

// Turning Auto-name on renames the card at once; the toggle and the rename are one undo step.
function toggleAutoName(event)
{
    const on = event.target.checked;
    MutateSelectedCard(edited =>
    {
        edited._autoName = on;
    });
}

function typeText(event, textBurst)
{
    const autoTextToggle = MaybeById(FieldId.autoText);
    if (autoTextToggle?.checked)
    {
        autoTextToggle.checked = false;
        WriteStoredJson(AUTO_TEXT_KEY, false);
    }
    textBurst.begin();
    MutateSelectedCard(edited =>
    {
        edited.textTemplate = event.target.value;
        edited.customFaceText = UI_FLAGS.yes;
        KeepOwnText(edited);
    }, {
        recordHistory: UI_FLAGS.no,
        autoName: UI_FLAGS.no,
        autoText: UI_FLAGS.no,
    });
    RenderCardTextView(SelectedCardDef());
}

function writeTextFromEffects()
{
    MutateSelectedCard(edited =>
    {
        edited.textTemplate = TextFromEffects(edited);
    }, {
        autoName: false,
        autoText: false,
    });
}

function toggleAutoText()
{
    const autoTextToggle = ById(FieldId.autoText);
    WriteStoredJson(AUTO_TEXT_KEY, autoTextToggle.checked);
    // Turning Auto on writes the text straight away; turning it off keeps the text as it is.
    if (autoTextToggle.checked)
    {
        MutateSelectedCard(def =>
        {
            delete def.customFaceText;
            def._autoText = UI_FLAGS.yes;
        }, { autoName: UI_FLAGS.no });
    }
    RenderCardTextView(SelectedCardDef());
}

// The stored inspector width (desktop resizer) applies before the preview size slider is bound.
function restoreInspectorWidth()
{
    const width = editTable.inspectorWidth;
    const savedWidth = Number(ReadStoredJson(StorageKey(width.storageName), 0));
    if (savedWidth >= width.min && savedWidth <= width.max)
    {
        const cardsLayout = document.querySelector(CARDS_LAYOUT_SELECTOR);
        cardsLayout.style.setProperty(INSPECTOR_WIDTH_PROPERTY, `${savedWidth}${PIXEL_UNIT}`);
    }
}

function scalePreview(event)
{
    const preview = ById(FieldId.preview);
    preview.style.setProperty(PREVIEW_WIDTH_PROPERTY, `${event.target.value}${PIXEL_UNIT}`);
    const cardElement = document.querySelector(PREVIEW_CARD_SELECTOR);
    if (cardElement)
    {
        requestAnimationFrame(() => fitCardFace(cardElement));
    }
}

function editSelect(event, fieldName)
{
    MutateSelectedCard(def => SelectEdits[fieldName](def, event.target.value));
}

// Martial and Magic: at least one stays ticked; both is a hybrid hit.
function toggleSchool(event, schoolName)
{
    const martial = ById(FieldId.martial);
    const magic = ById(FieldId.magic);
    if (!martial.checked && !magic.checked)
    {
        ById(FieldId[schoolName]).checked = true;
    }
    MutateSelectedCard(def => SetCardSchools(def, {
        martial: martial.checked,
        magic: magic.checked,
    }));
}

// Cost inputs rescore live on every keystroke or spinner tick; tile and preview refresh on change.
function applyCost(costBurst, costName)
{
    const input = ById(FieldId[costName]);
    ApplyLiveCardEdit(costBurst, def => CostSetters[costName](def, nonNegative(input)));
}

// Price: Set pins the card at the SP and MP it shows; Formula lets the cost formula price it.
function editCostRule(event)
{
    const shown = shownCosts();
    MutateSelectedCard(def => ApplyCostRule(
        def,
        event.target.value,
        shown,
        registries.cards.get(def.id) ?? null,
    ));
}

// A zero HP cost removes the effect; that reorders effects, so rebuild once editing ends.
function dropZeroHpCost()
{
    const def = SelectedCardDef();
    if (!def?.effects?.some(isZeroHpCost))
    {
        return;
    }
    MutateSelectedCard(edited =>
    {
        edited.effects = edited.effects.filter(effect => !isZeroHpCost(effect));
    }, { recordHistory: false });
}

// Each burst is made once per Wire, in the order the fields were always wired.
function inspectorActions()
{
    const nameBurst = CreateEditBurst();
    const textBurst = CreateEditBurst();
    const costBurst = CreateEditBurst();
    return {
        endNameBurst: () => nameBurst.end(),
        typeName: event => typeName(event, nameBurst),
        toggleAutoName,
        endTextBurst: () => textBurst.end(),
        typeText: event => typeText(event, textBurst),
        textFromEffects: writeTextFromEffects,
        toggleAutoText,
        scalePreview,
        editSelect,
        toggleSchool,
        endCostBurst: () => costBurst.end(),
        typeCost: (event, costName) => applyCost(costBurst, costName),
        commitCost: (event, costName) =>
        {
            applyCost(costBurst, costName);
            CommitLiveCardEdit();
        },
        editCostRule,
        dropZeroHpCost,
    };
}

/** The card's name, text, sizes, basics, schools, target and costs, in the inspector's order. */
export function Wire()
{
    const actions = inspectorActions();
    ById(FieldId.autoText).checked = ReadStoredJson(AUTO_TEXT_KEY, false) === true;
    restoreInspectorWidth();
    BindControls(
        editTable.inspectorBindings,
        actions,
        { ids: FieldId },
    );
}

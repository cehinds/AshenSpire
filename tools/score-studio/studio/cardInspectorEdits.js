// The card inspector's own fields: name and Auto-name, text and Auto text, preview size, card
// basics, schools, target and costs. Wire() adds their listeners; cardFeatureEdits wires features.
import editTable from './cardInspectorEdits.json' with { type: 'json' };
import { Toast } from './toast.js';
import {
    AUTO_TEXT_KEY,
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
import { PinStudioMana, PinStudioStamina } from './chargedCosts.js';
import { StudioText } from '../studioText.js';
import { fitCardFace } from '../../../src/ui/components/card.js';
import { ReadStoredJson, WriteStoredJson } from './studioEnv.js';

const FieldId = Object.freeze({
    name: 'edit-name',
    autoName: 'toggle-auto-name',
    text: 'edit-text',
    autoText: 'toggle-auto-text',
    textFromEffects: 'btn-text-from-effects',
    scaleSlider: 'inspector-scale-slider',
    preview: 'inspector-card-preview',
    type: 'edit-type',
    class: 'edit-class',
    rarity: 'edit-rarity',
    martial: 'edit-martial',
    magic: 'edit-magic',
    target: 'edit-target',
    stamina: 'edit-sp',
    mana: 'edit-mp',
    hpCost: 'edit-loseHp',
});
const CARDS_LAYOUT_SELECTOR = '.cards-layout';
const PREVIEW_CARD_SELECTOR = '#inspector-card-preview .card';
const INSPECTOR_WIDTH_PROPERTY = '--inspector-width';
const PREVIEW_WIDTH_PROPERTY = '--inspector-card-width';
const PIXEL_UNIT = 'px';
const HP_COST_OP = 'loseHp';
const SELF_TARGET = 'self';
const AUTO_NAME_OFF_TEXT = 'cardsTab.inspectorEdits.autoNameOff';
const FOCUS_EVENT = 'focus';
const INPUT_EVENT = 'input';
const CHANGE_EVENT = 'change';
const CLICK_EVENT = 'click';
const BLUR_EVENT = 'blur';

function element(id)
{
    return document.getElementById(id);
}

// Edits the HP cost effect in place so the feature rows' effect indexes stay valid while typing.
function setHpCost(def, amount)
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

function nonNegative(input)
{
    return Math.max(0, Number(input.value) || 0);
}

// The SP and MP fields show the charged price, so the side not being edited keeps what it shows.
function shownCosts()
{
    return {
        stamina: nonNegative(element(FieldId.stamina)),
        mana: nonNegative(element(FieldId.mana)),
    };
}

const CostSetters = Object.freeze({
    [FieldId.stamina]: (def, amount) => PinStudioStamina(def, amount, shownCosts()),
    [FieldId.mana]: (def, amount) => PinStudioMana(def, amount, shownCosts()),
    [FieldId.hpCost]: setHpCost,
});

function isZeroHpCost(effect)
{
    return effect.op === HP_COST_OP && !effect.amount;
}

// Typing records one undo step per editing burst, not one per keystroke.
function wireName()
{
    const nameBurst = CreateEditBurst();
    const nameInput = element(FieldId.name);
    nameInput.addEventListener(FOCUS_EVENT, () => nameBurst.end());
    nameInput.addEventListener(INPUT_EVENT, event =>
    {
        // Snapshot first, so undo brings Auto-name back on along with the old name.
        nameBurst.begin();
        const def = SelectedCardDef();
        if (def?._autoName)
        {
            def._autoName = false;
            Toast(StudioText(AUTO_NAME_OFF_TEXT));
        }
        MutateSelectedCard(edited =>
        {
            edited.name = event.target.value;
        }, {
            recordHistory: false,
            autoName: false,
        });
    });
    // Turning Auto-name on renames the card at once; the toggle and the rename are one undo step.
    element(FieldId.autoName).addEventListener(CHANGE_EVENT, event =>
    {
        const on = event.target.checked;
        MutateSelectedCard(edited =>
        {
            edited._autoName = on;
        });
    });
}

function wireTextInput()
{
    const textBurst = CreateEditBurst();
    const textInput = element(FieldId.text);
    textInput.addEventListener(FOCUS_EVENT, () => textBurst.end());
    textInput.addEventListener(INPUT_EVENT, event =>
    {
        const autoTextToggle = element(FieldId.autoText);
        if (autoTextToggle?.checked)
        {
            autoTextToggle.checked = false;
            WriteStoredJson(AUTO_TEXT_KEY, false);
        }
        textBurst.begin();
        MutateSelectedCard(edited =>
        {
            edited.textTemplate = event.target.value;
        }, {
            recordHistory: false,
            autoName: false,
            autoText: false,
        });
    });
}

function wireText()
{
    wireTextInput();
    element(FieldId.textFromEffects).addEventListener(CLICK_EVENT, () =>
    {
        MutateSelectedCard(edited =>
        {
            edited.textTemplate = TextFromEffects(edited);
        }, {
            autoName: false,
            autoText: false,
        });
    });
    const autoTextToggle = element(FieldId.autoText);
    autoTextToggle.checked = ReadStoredJson(AUTO_TEXT_KEY, false) === true;
    autoTextToggle.addEventListener(CHANGE_EVENT, () =>
    {
        WriteStoredJson(AUTO_TEXT_KEY, autoTextToggle.checked);
        // Turning Auto on writes the text straight away; turning it off keeps the text as it is.
        if (autoTextToggle.checked)
        {
            MutateSelectedCard(def =>
            {
                def._autoText = true;
            }, { autoName: false });
        }
    });
}

// The inspector width (desktop resizer) and the preview size slider in the Filters panel.
function wireSizes()
{
    const width = editTable.inspectorWidth;
    const savedWidth = Number(ReadStoredJson(width.storage, 0));
    if (savedWidth >= width.min && savedWidth <= width.max)
    {
        const cardsLayout = document.querySelector(CARDS_LAYOUT_SELECTOR);
        cardsLayout.style.setProperty(INSPECTOR_WIDTH_PROPERTY, `${savedWidth}${PIXEL_UNIT}`);
    }
    element(FieldId.scaleSlider).addEventListener(INPUT_EVENT, event =>
    {
        const preview = element(FieldId.preview);
        preview.style.setProperty(PREVIEW_WIDTH_PROPERTY, `${event.target.value}${PIXEL_UNIT}`);
        const cardElement = document.querySelector(PREVIEW_CARD_SELECTOR);
        if (cardElement)
        {
            requestAnimationFrame(() => fitCardFace(cardElement));
        }
    });
}

function onSelectChange(id, apply)
{
    element(id).addEventListener(CHANGE_EVENT, event =>
    {
        MutateSelectedCard(def => apply(def, event.target.value));
    });
}

// Martial and Magic: at least one stays ticked; both is a hybrid hit.
function wireSchools()
{
    const martial = element(FieldId.martial);
    const magic = element(FieldId.magic);
    const schoolBoxes = [
        martial,
        magic,
    ];
    for (const box of schoolBoxes)
    {
        box.addEventListener(CHANGE_EVENT, () =>
        {
            if (!schoolBoxes.some(other => other.checked))
            {
                box.checked = true;
            }
            MutateSelectedCard(def => SetCardSchools(def, {
                martial: martial.checked,
                magic: magic.checked,
            }));
        });
    }
}

function wireBasics()
{
    onSelectChange(FieldId.type, (def, value) => SetCardKind(def, value));
    onSelectChange(FieldId.class, (def, value) =>
    {
        def.class = value;
    });
    onSelectChange(FieldId.rarity, (def, value) =>
    {
        def.rarity = value;
    });
    wireSchools();
    onSelectChange(FieldId.target, (def, value) => SetCardTarget(def, value));
}

// Cost inputs rescore live on every keystroke or spinner tick; tile and preview refresh on change.
function wireCosts()
{
    const costBurst = CreateEditBurst();
    for (const [inputId, setCost] of Object.entries(CostSetters))
    {
        const input = element(inputId);
        const applyCost = () =>
        {
            ApplyLiveCardEdit(costBurst, def => setCost(def, nonNegative(input)));
        };
        input.addEventListener(FOCUS_EVENT, () => costBurst.end());
        input.addEventListener(INPUT_EVENT, applyCost);
        input.addEventListener(CHANGE_EVENT, () =>
        {
            applyCost();
            CommitLiveCardEdit();
        });
    }
    // A zero HP cost removes the effect; that reorders effects, so rebuild once editing ends.
    element(FieldId.hpCost).addEventListener(BLUR_EVENT, () =>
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
    });
}

/** The card's name, text, sizes, basics, schools, target and costs, in the inspector's order. */
export function Wire()
{
    wireName();
    wireText();
    wireSizes();
    wireBasics();
    wireCosts();
}

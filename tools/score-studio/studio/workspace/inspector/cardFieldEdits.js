// The inspector's edits, each through Studio's own edit functions so history, the draft, the
// card's tile and its score stay in step. The inspected card may be a locked one, so each edit
// names its card and the selection is lent to Studio for that one call.
import inspector from '../config/inspector.json' with { type: 'json' };
import { gameBalance as balance } from '../../../engineAdapter.js';
import { state } from '../../studioState.js';
import { SelectStudioCard } from '../../cardGallery.js';
import { SelectionOptions } from '../../../workingContext.js';
import { registries } from '../../studioCore.js';
import { WriteStoredJson } from '../../studioEnv.js';
import {
    AUTO_TEXT_KEY,
    AutoTextApplies,
    KeepOwnText,
    MutateSelectedCard,
} from '../../cardEdit.js';
import { SetHpCost } from '../../cardInspectorEdits.js';
import {
    SetCardKind,
    SetCardSchools,
    SetCardTarget,
} from '../../cardModel.js';
import {
    ApplyCostRule,
    PinStudioMana,
    PinStudioStamina,
} from '../../chargedCosts.js';
import { ShownCosts } from './cardViewModel.js';
import { RedrawInspector } from './inspectorRedraw.js';

const POWER_RULES = balance.combatRules.power;
const { basics, text: textConfig } = inspector;
const { flags: TEXT_FLAGS } = textConfig;
const [MARTIAL_SCHOOL, MAGIC_SCHOOL] = basics.schools;
const NO_AUTO_NAME = { autoName: TEXT_FLAGS.no };
const TEXT_EDIT = {
    autoName: TEXT_FLAGS.no,
    autoText: TEXT_FLAGS.no,
};

const FieldSetters = Object.freeze({
    class: (def, value) =>
    {
        def.class = value;
    },
    rarity: (def, value) =>
    {
        def.rarity = value;
    },
    type: (def, value) => SetCardKind(def, value),
    target: (def, value) => SetCardTarget(def, value),
    school: (def, value) => SetCardSchools(def, {
        martial: value !== MAGIC_SCHOOL,
        magic: value !== MARTIAL_SCHOOL,
    }),
    spCost: (def, value) => PinStudioStamina(def, Number(value), ShownCosts(def)),
    mpCost: (def, value) => PinStudioMana(def, Number(value), ShownCosts(def)),
    hpCost: (def, value) => SetHpCost(def, Number(value)),
    powerDuration: (def, value) =>
    {
        def[POWER_RULES.durationField] = value;
    },
    costRule: (def, value) => ApplyCostRule(
        def,
        value,
        ShownCosts(def),
        registries.cards.get(def.id) ?? null,
    ),
});

/**
 * Runs the edit with the card selected (through Studio's setter), then selects the previous card
 * again unless the edit chose another card itself (Duplicate and Delete do).
 */
export function WithCardSelected(cardId, edit)
{
    const previous = state.selectedCardId;
    if (previous === cardId)
    {
        edit();
        return;
    }
    SelectStudioCard(cardId, SelectionOptions.Deferred);
    try
    {
        edit();
    }
    finally
    {
        if (state.selectedCardId === cardId)
        {
            SelectStudioCard(previous, SelectionOptions.Deferred);
        }
    }
}

/** Shared by immediate edits and isolated document drafts. The caller owns history. */
export function SetDraftField(def, fieldId, value)
{
    FieldSetters[fieldId](def, value);
}

/** Sets one Card basics field on the card. */
export function ApplyFieldValue(cardId, fieldId, value)
{
    WithCardSelected(
        cardId,
        () => MutateSelectedCard((def) => SetDraftField(def, fieldId, value)),
    );
}

/** Renames the card; the name stays as typed, so Auto-name goes off. */
export function RenameCard(cardId, name)
{
    WithCardSelected(
        cardId,
        () => MutateSelectedCard((def) =>
        {
            def._autoName = false;
            def.name = name;
        }, NO_AUTO_NAME),
    );
}

/** True while the card's name follows its naming convention. */
export function IsAutoName(def)
{
    return Boolean(def._autoName);
}

/** Turns Auto-name on (the card is renamed at once) or off (the name is kept as it is). */
export function SetAutoName(cardId, on)
{
    const options = on
        ? undefined
        : NO_AUTO_NAME;
    WithCardSelected(
        cardId,
        () => MutateSelectedCard(
            (def) =>
            {
                def._autoName = on;
            },
            options,
        ),
    );
}

function autoToggle()
{
    return document.getElementById(inspector.text.autoToggleId);
}

/** True while Studio writes the card's text from its effects. */
export function IsAutoText(def)
{
    return AutoTextApplies(def, Boolean(autoToggle()?.checked));
}

/** Types the card's own text; Auto text goes off so the words print on the card face. */
export function SetCardText(cardId, text, { recordHistory = TEXT_FLAGS.yes } = {})
{
    const toggle = autoToggle();
    if (toggle)
    {
        toggle.checked = TEXT_FLAGS.no;
    }
    WriteStoredJson(AUTO_TEXT_KEY, TEXT_FLAGS.no);
    WithCardSelected(
        cardId,
        () => MutateSelectedCard((def) =>
        {
            def.textTemplate = text;
            def.customFaceText = TEXT_FLAGS.yes;
            KeepOwnText(def);
        }, {
            ...TEXT_EDIT,
            recordHistory,
        }),
    );
}

/** Turns Auto text on (the text is written from the effects at once) or off (kept as it is). */
export function SetAutoText(cardId, on)
{
    const toggle = autoToggle();
    if (toggle)
    {
        toggle.checked = on;
    }
    WriteStoredJson(AUTO_TEXT_KEY, on);
    if (!on)
    {
        WithCardSelected(cardId, () => MutateSelectedCard((def) =>
        {
            KeepOwnText(def);
        }, NO_AUTO_NAME));
        RedrawInspector();
        return;
    }
    WithCardSelected(
        cardId,
        () => MutateSelectedCard((def) =>
        {
            delete def.customFaceText;
            def._autoText = TEXT_FLAGS.yes;
        }, NO_AUTO_NAME),
    );
}

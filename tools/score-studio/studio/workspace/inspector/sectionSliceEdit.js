// Puts a section's saved keys back on the card through Studio's edit function, so history, the
// draft, the card's tile and its score follow and the step is one undoable change.
import tools from '../config/sectionTools.json' with { type: 'json' };
import { MutateSelectedCard } from '../../cardEdit.js';
import { GetCardTarget, SetCardTarget } from '../../cardModel.js';
import { state } from '../../studioState.js';
import { DropStaleTextClauses } from '../../cardText.js';
import { HpCostOp, SetHpCost } from '../../cardInspectorEdits.js';
import { ForgetUpgradeAutoText } from '../../upgradeAutoText.js';
import { SetSectionDerivedReader } from './sectionMemory.js';
import { WithCardSelected } from './cardFieldEdits.js';

const { memory } = tools;
const NO_HP_COST = 0;
const KEEP_NAMES = {
    autoName: false,
    autoText: false,
};

// Puts the saved target back on every targeted effect, as the Target field does, keeping the
// restored tags exactly as they were saved.
function restoreTarget(def, target)
{
    const restoredTags = def.tags;
    SetCardTarget(def, target);
    def.tags = restoredTags;
}

function hpCostOf(def)
{
    const hpEffect = (def.effects || []).find((effect) => effect.op === HpCostOp);
    return hpEffect?.amount ?? NO_HP_COST;
}

// The scoring override lives on the card and in the scoring tables; a restore sets both.
function overrideOf(def)
{
    return def.scoringOverride || state.scoring.overrides?.[def.id] || null;
}

function restoreOverride(def, override)
{
    state.scoring.overrides ||= {};
    if (!override)
    {
        delete def.scoringOverride;
        delete state.scoring.overrides[def.id];
        return;
    }
    def.scoringOverride = structuredClone(override);
    state.scoring.overrides[def.id] = def.scoringOverride;
}

// Each derived value's reader (for the memory) and writer (for Undo), by its config name.
const DERIVED = Object.freeze({
    target: {
        read: GetCardTarget,
        write: restoreTarget,
    },
    hpCost: {
        read: hpCostOf,
        write: SetHpCost,
    },
    override: {
        read: overrideOf,
        write: restoreOverride,
    },
});

Object.entries(DERIVED).forEach(([name, field]) => SetSectionDerivedReader(name, field.read));

function restoreDerived(sectionId, def, data)
{
    for (const name of memory.derived[sectionId] ?? [])
    {
        const key = `${memory.derivedPrefix}${name}`;
        if (key in data)
        {
            DERIVED[name].write(def, data[key]);
        }
    }
}

// Custom card text keeps its words, but a sentence about a mechanic the restore took away goes.
function dropTextOfRemovedMechanics(sectionId, def, dropStale)
{
    if (memory.regeneratesText[sectionId])
    {
        dropStale(def);
    }
}

function forgetUpgradeAuto(sectionId, def)
{
    const restored = memory.keys[sectionId] ?? [];
    if (memory.forgetsUpgradeAuto.keys.some((key) => restored.includes(key)))
    {
        ForgetUpgradeAutoText(def);
    }
}

/** The edit that puts the slice's keys on a card; dropStale clears text of removed mechanics. */
export function RestoreKeysEdit(sectionId, data, dropStale = DropStaleTextClauses)
{
    return (def) =>
    {
        for (const key of memory.keys[sectionId])
        {
            if (key in data)
            {
                def[key] = structuredClone(data[key]);
                continue;
            }
            delete def[key];
        }
        restoreDerived(sectionId, def, data);
        dropTextOfRemovedMechanics(sectionId, def, dropStale);
        forgetUpgradeAuto(sectionId, def);
    };
}

// The card's name never changes on a restore; its Auto text follows restored mechanics.
function restoreOptions(sectionId)
{
    return {
        ...KEEP_NAMES,
        autoText: Boolean(memory.regeneratesText[sectionId]),
    };
}

/** Writes the slice text (from sectionMemory.js) onto the card as one edit. */
export function WriteSlice(sectionId, cardId, sliceText)
{
    const data = JSON.parse(sliceText);
    WithCardSelected(
        cardId,
        () => MutateSelectedCard(RestoreKeysEdit(sectionId, data), restoreOptions(sectionId)),
    );
}

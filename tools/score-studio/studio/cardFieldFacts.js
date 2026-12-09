// What a card field's right-click menu needs: the field's weight key, its option list and whether
// Reset to default would change anything. Read at the moment the menu opens.
import menuData from './fieldMenuData.json' with { type: 'json' };
import { registries } from './studioCore.js';
import { CardKindOf } from './cardModel.js';
import { SelectedCardDef } from './cardEdit.js';
import { ShownWeightEntry } from './fieldWeightEdit.js';
import { FieldDiffers } from './fieldReset.js';
import { WeightKey } from './weightRows.js';

const WeightKind = Object.freeze({
    static: 'static',
    cardKind: 'cardKind',
    rarity: 'rarity',
    school: 'school',
    attribute: 'attribute',
});
const { weightKinds } = menuData;

function schoolKey()
{
    const {
        boxes,
        both,
        group,
    } = weightKinds.school;
    const checked = boxes
        .filter(box => document.getElementById(box.id)?.checked)
        .map(box => box.category);
    if (!checked.length)
    {
        return null;
    }
    return WeightKey(group, checked.length > 1
        ? both
        : checked[0]);
}

function weightKeyFor(
    spec,
    def,
    element,
)
{
    if (!spec)
    {
        return null;
    }
    const finders = {
        [WeightKind.static]: () => spec.key,
        [WeightKind.cardKind]: () => WeightKey(weightKinds.cardKind.group, CardKindOf(def)),
        [WeightKind.rarity]: () => WeightKey(weightKinds.rarity.group, def.rarity),
        [WeightKind.school]: () => schoolKey(),
        [WeightKind.attribute]: () => element.getAttribute(spec.name),
    };
    return finders[spec.kind]?.() || null;
}

function canResetField(def, resetId)
{
    const spec = menuData.resets[resetId];
    if (!spec || !registries.cards.has(def.id))
    {
        return false;
    }
    return FieldDiffers(
        def,
        registries.cards.get(def.id),
        spec,
    );
}

/** The facts and context of a press on a card field; null while no card is active. */
export function CardFieldFacts(hit)
{
    const def = SelectedCardDef();
    if (!def)
    {
        return null;
    }
    const { target, element } = hit;
    const weightKey = weightKeyFor(
        target.weight,
        def,
        element,
    );
    const hasWeight = Boolean(weightKey && ShownWeightEntry(weightKey));
    return {
        facts: {
            hasWeight,
            hasList: Boolean(target.list),
            hasRulesSection: Boolean(menuData.lists[target.list]?.section),
            canReset: canResetField(def, target.reset),
            canGenerate: Boolean(target.generate),
        },
        context: {
            field: target.id,
            weightKey: hasWeight
                ? weightKey
                : null,
            list: target.list,
            reset: target.reset,
            anchor: element,
        },
    };
}


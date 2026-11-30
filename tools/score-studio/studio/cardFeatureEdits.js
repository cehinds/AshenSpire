// The card inspector's features: Add feature (list, search and quick-add chips), the active
// feature rows, the scoring override and Test in simulator. Wire() adds their listeners.
import editTable from './cardInspectorEdits.json' with { type: 'json' };
import { state, StudioUi } from './studioState.js';
import {
    ChipValues,
    NextRecentFeatures,
} from './quickChips.js';
import { StartTagWeightEdit } from './tagWeightEdit.js';
import { StudioText } from '../studioText.js';
import {
    ApplyLiveCardEdit,
    CommitLiveCardEdit,
    CreateEditBurst,
    MutateSelectedCard,
} from './cardEdit.js';
import { GetCardTarget } from './cardModel.js';
import {
    AppendClauseForFeature,
    AuthoredAmountForFace,
    DropStaleTextClauses,
} from './cardText.js';
import {
    FeatureTitleText,
    FeatureValueInfo,
    RenderAddFeatureDescription,
    WireInfoButtons,
} from './featureText.js';
import { RenderAddFeatureOptions } from './addFeatureList.js';
import {
    ClearSandboxDeck,
    StartSandboxCombat,
} from './sandbox.js';
import { ById, KeyName } from './kit/dom.js';
import { BindControls } from './kit/controlBinder.js';
import {
    DomIds,
    DomSelectors,
    FillConfigTemplate,
} from './kit/studioConfig.js';

const FieldId = Object.freeze(editTable.featureFieldIds);
const CHIP_ELEMENT = 'button';
const CHIP_BUTTON_TYPE = 'button';
const CHIP_PLUS_TEXT = 'cardsTab.quickAdd.plusName';
const DIRECT_STACK_OPS = Object.keys(editTable.directStackOps.tips);
const ADD_SELECT_ID = DomIds.addFeatureSelect;
const featureBindings = editTable.featureBindings;
const QUICK_ADD_SELECTOR = '[data-quick-add]';
const FEATURE_ROW_SELECTOR = '.feature-row';
const SANDBOX_TAB = 'sandbox';
const SANDBOX_TAB_SELECTOR = FillConfigTemplate(DomSelectors.workspaceTab, { tab: SANDBOX_TAB });
const FEATURE_KIND_SEPARATOR = ':';
const FeatureKind = Object.freeze({
    effect: 'effect',
    status: 'status',
    keyword: 'kw',
    tag: 'tag',
});
const APPLY_STATUS_OP = 'applyStatus';
const SELF_TARGET = 'self';
const newFeature = editTable.newFeature;

function newEffect(def, op)
{
    const target = newFeature.selfTargetOps.includes(op)
        ? SELF_TARGET
        : GetCardTarget(def);
    return {
        op,
        target,
        amount: newFeature.effectAmounts[op] ?? newFeature.defaultEffectAmount,
        ...(newFeature.effectExtras[op] || {}),
    };
}

function newStatus(status)
{
    return {
        op: APPLY_STATUS_OP,
        status,
        stacks: newFeature.statusStacks[status] ?? newFeature.defaultStatusStacks,
        target: state.scoring.statuses?.[status]?.target || newFeature.defaultStatusTarget,
    };
}

function addFeatureTo(def, { kind, key })
{
    def.effects ||= [];
    def.keywords ||= [];
    def.tags ||= [];
    if (kind === FeatureKind.effect)
    {
        def.effects.push(newEffect(def, key));
    }
    else if (kind === FeatureKind.status)
    {
        def.effects.push(newStatus(key));
    }
    else if (kind === FeatureKind.keyword && !def.keywords.includes(key))
    {
        def.keywords.push(key);
    }
    else if (kind === FeatureKind.tag && !def.tags.includes(key))
    {
        def.tags.push(key);
    }
    AppendClauseForFeature(
        def,
        kind,
        key,
    );
}

// A list value is kind:key; picking adds at once, as do the quick-add chips.
function addFeatureValue(value)
{
    if (!value)
    {
        return;
    }
    state.recentFeatures = NextRecentFeatures(
        state.recentFeatures,
        value,
        editTable.quickAddChips.recentLimit,
    );
    buildQuickChips();
    const separator = value.indexOf(FEATURE_KIND_SEPARATOR);
    const kind = value.slice(0, separator);
    const key = value.slice(separator + 1);
    MutateSelectedCard(def => addFeatureTo(def, {
        kind,
        key,
    }));
    ById(ADD_SELECT_ID).value = '';
}

function addPickedFeature(event, addSelect)
{
    event.preventDefault();
    addFeatureValue(addSelect.value);
    RenderAddFeatureDescription();
}

function onSearchKey(event, { addSearch, addSelect })
{
    if (event.key === KeyName.Enter)
    {
        addPickedFeature(event, addSelect);
    }
    else if (event.key === KeyName.ArrowDown)
    {
        event.preventDefault();
        addSelect.focus();
    }
    else if (event.key === KeyName.Escape && addSearch.value)
    {
        event.preventDefault();
        addSearch.value = '';
        RenderAddFeatureOptions();
        RenderAddFeatureDescription();
    }
}

// Picking from the list describes the feature first; Add (or Enter) adds it.
function onSelectKey(event)
{
    if (event.key === KeyName.Enter)
    {
        addPickedFeature(event, ById(ADD_SELECT_ID));
    }
}

// Typing in the search narrows the list; Enter adds the match, Down moves into the list.
function onSearchInput()
{
    RenderAddFeatureOptions({ pickBest: true });
    RenderAddFeatureDescription();
}

// The chips come from quickAddChips in the inspector JSON; each carries its feature's hint.
function buildQuickChips()
{
    const { chips, chipClass, valueAttribute, count } = editTable.quickAddChips;
    const textOf = new Map(chips.map(chip => [
        chip.value,
        chip.text,
    ]));
    const values = ChipValues(
        state.recentFeatures,
        chips.map(chip => chip.value),
        count,
    );
    const container = ById(FieldId.quickChips);
    container.replaceChildren();
    for (const value of values)
    {
        const button = document.createElement(CHIP_ELEMENT);
        button.type = CHIP_BUTTON_TYPE;
        button.className = chipClass;
        button.setAttribute(valueAttribute, value);
        button.textContent = textOf.has(value)
            ? StudioText(textOf.get(value))
            : StudioText(CHIP_PLUS_TEXT, { name: featureName(value) });
        button.title = FeatureTitleText(FeatureValueInfo(value));
        container.appendChild(button);
    }
}

// The name a chip shows for a feature outside the default list: its label in the Add list.
function featureName(value)
{
    const groups = Object.values(StudioUi.addFeatureGroups || {});
    const found = groups.flat().find(([optionValue]) => optionValue === value);
    return found?.[1] ?? value;
}

function titleQuickChips()
{
    buildQuickChips();
    for (const chip of ById(FieldId.quickChips).querySelectorAll(QUICK_ADD_SELECTOR))
    {
        chip.title = FeatureTitleText(FeatureValueInfo(chip.dataset.quickAdd));
    }
}

function removeFeature(event)
{
    const {
        rmEff,
        rmKw,
        rmTag,
    } = event.target.dataset;
    if (rmEff !== undefined)
    {
        MutateSelectedCard(def =>
        {
            def.effects.splice(Number(rmEff), 1);
            DropStaleTextClauses(def);
        });
    }
    else if (rmKw !== undefined)
    {
        MutateSelectedCard(def =>
        {
            def.keywords.splice(Number(rmKw), 1);
        });
    }
    else if (rmTag !== undefined)
    {
        MutateSelectedCard(def =>
        {
            def.tags = def.tags.filter(tag => tag !== rmTag);
        });
    }
}

function applyCharge(burst, target)
{
    const field = target.dataset.chargeField;
    if (!editTable.chargeFields.includes(field))
    {
        return false;
    }
    ApplyLiveCardEdit(burst, def =>
    {
        const effect = def.effects[Number(target.dataset.effCharge)];
        effect[field] = Math.max(0, Number(target.value) || 0);
    });
    return true;
}

function applyAmount(burst, target)
{
    const effectIndex = Number(target.dataset.effAmt);
    const wanted = Number(target.value) || 0;
    ApplyLiveCardEdit(burst, def =>
    {
        const eff = def.effects[effectIndex];
        // Direct-stack ops edit stacks as typed, without the Poise scaling other amounts take.
        eff.amount = DIRECT_STACK_OPS.includes(eff.op)
            ? wanted
            : AuthoredAmountForFace(
                def,
                effectIndex,
                wanted,
            );
    });
    return true;
}

// Amounts and stacks rescore live without a list rebuild, so focus and spinner holds survive.
function applyFeatureNumber(burst, target)
{
    if (target.dataset.effCharge !== undefined)
    {
        return applyCharge(burst, target);
    }
    if (target.dataset.effAmt !== undefined)
    {
        return applyAmount(burst, target);
    }
    if (target.dataset.effStacks === undefined)
    {
        return false;
    }
    ApplyLiveCardEdit(burst, def =>
    {
        def.effects[Number(target.dataset.effStacks)].stacks = Number(target.value) || 1;
    });
    return true;
}

function changeFeature(event, featureBurst)
{
    if (applyFeatureNumber(featureBurst, event.target))
    {
        CommitLiveCardEdit();
        return;
    }
    const targetIndex = event.target.dataset.effTarget;
    if (targetIndex !== undefined)
    {
        MutateSelectedCard(def =>
        {
            def.effects[Number(targetIndex)].target = event.target.value;
        });
    }
}

function readOverride()
{
    const rankValue = ById(FieldId.overrideRank).value;
    const cpValue = ById(FieldId.overrideCp).value;
    const override = {};
    if (rankValue !== '')
    {
        override.rank = Math.round(Number(rankValue));
    }
    if (cpValue !== '')
    {
        override.cp = Number(cpValue);
    }
    return override;
}

function applyOverride()
{
    MutateSelectedCard(def =>
    {
        if (!ById(FieldId.overrideEnabled).checked)
        {
            delete def.scoringOverride;
            if (state.scoring.overrides)
            {
                delete state.scoring.overrides[def.id];
            }
            return;
        }
        const override = readOverride();
        def.scoringOverride = override;
        state.scoring.overrides ||= {};
        state.scoring.overrides[def.id] = override;
    });
}

/** Opens the Sandbox and plays the Studio deck, unsaved edits included. */
export function TestDeckInSandbox(deckId)
{
    document.querySelector(SANDBOX_TAB_SELECTOR).click();
    StartSandboxCombat({ deckId });
}

function sendToSandbox()
{
    document.querySelector(SANDBOX_TAB_SELECTOR).click();
    ClearSandboxDeck();
    StartSandboxCombat();
}

// The feature rows' edit burst is made once per Wire.
function featureActions()
{
    const featureBurst = CreateEditBurst();
    return {
        addSelected: () => addFeatureValue(ById(ADD_SELECT_ID).value),
        describe: RenderAddFeatureDescription,
        selectKeyDown: onSelectKey,
        searchInput: onSearchInput,
        searchKeyDown: event => onSearchKey(event, {
            addSearch: ById(FieldId.addSearch),
            addSelect: ById(ADD_SELECT_ID),
        }),
        quickAdd: event => addFeatureValue(event.target.dataset?.quickAdd),
        removeFeature,
        editTagWeight: StartTagWeightEdit,
        endFeatureBurst: () => featureBurst.end(),
        typeFeatureNumber: event => applyFeatureNumber(featureBurst, event.target),
        changeFeature: event => changeFeature(event, featureBurst),
        applyOverride,
        sendToSandbox,
    };
}

/** Add feature, the feature rows, the scoring override and Test selected card in simulator. */
export function Wire()
{
    const actions = featureActions();
    const options = {
        ids: {
            field: FieldId,
            shared: DomIds,
        },
    };
    StudioUi.rebuildQuickChips = buildQuickChips;
    titleQuickChips();
    BindControls(
        featureBindings.addFeature,
        actions,
        options,
    );
    WireInfoButtons(ById(FieldId.featureList), FEATURE_ROW_SELECTOR);
    BindControls(
        featureBindings.featureRows,
        actions,
        options,
    );
}

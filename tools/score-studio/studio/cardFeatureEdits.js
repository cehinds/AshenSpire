// The card inspector's features: Add feature (list, search and quick-add chips), the active
// feature rows, the scoring override and Test in simulator. Wire() adds their listeners.
import editTable from './cardInspectorEdits.json' with { type: 'json' };
import { state } from './studioState.js';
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
import { StartSandboxCombat } from './sandbox.js';

const FieldId = Object.freeze({
    addButton: 'btn-add-feature',
    addSelect: 'add-feature-select',
    addSearch: 'add-feature-search',
    quickChips: 'quick-add-chips',
    featureList: 'active-features-list',
    overrideEnabled: 'edit-override-enabled',
    overrideRank: 'edit-override-rank',
    overrideCp: 'edit-override-cp',
    sendSandbox: 'btn-send-sandbox',
});
const QUICK_ADD_SELECTOR = '[data-quick-add]';
const FEATURE_ROW_SELECTOR = '.feature-row';
const SANDBOX_TAB_SELECTOR = '.studio-tab[data-tab="sandbox"]';
const FEATURE_KIND_SEPARATOR = ':';
const FeatureKind = Object.freeze({
    effect: 'effect',
    status: 'status',
    keyword: 'kw',
    tag: 'tag',
});
const APPLY_STATUS_OP = 'applyStatus';
const SELF_TARGET = 'self';
const Key = Object.freeze({
    enter: 'Enter',
    down: 'ArrowDown',
    escape: 'Escape',
});
const CLICK_EVENT = 'click';
const CHANGE_EVENT = 'change';
const INPUT_EVENT = 'input';
const KEYDOWN_EVENT = 'keydown';
const FOCUSIN_EVENT = 'focusin';
const newFeature = editTable.newFeature;

function element(id)
{
    return document.getElementById(id);
}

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
    const separator = value.indexOf(FEATURE_KIND_SEPARATOR);
    const kind = value.slice(0, separator);
    const key = value.slice(separator + 1);
    MutateSelectedCard(def => addFeatureTo(def, {
        kind,
        key,
    }));
    element(FieldId.addSelect).value = '';
}

function addPickedFeature(event, addSelect)
{
    event.preventDefault();
    addFeatureValue(addSelect.value);
    RenderAddFeatureDescription();
}

function onSearchKey(event, { addSearch, addSelect })
{
    if (event.key === Key.enter)
    {
        addPickedFeature(event, addSelect);
    }
    else if (event.key === Key.down)
    {
        event.preventDefault();
        addSelect.focus();
    }
    else if (event.key === Key.escape && addSearch.value)
    {
        event.preventDefault();
        addSearch.value = '';
        RenderAddFeatureOptions();
        RenderAddFeatureDescription();
    }
}

// Picking from the list describes the feature first; Add (or Enter) adds it.
function wireAddFeature()
{
    const addSelect = element(FieldId.addSelect);
    const addButton = element(FieldId.addButton);
    addButton.addEventListener(CLICK_EVENT, () => addFeatureValue(addSelect.value));
    addSelect.addEventListener(CHANGE_EVENT, RenderAddFeatureDescription);
    addSelect.addEventListener(INPUT_EVENT, RenderAddFeatureDescription);
    addSelect.addEventListener(KEYDOWN_EVENT, event =>
    {
        if (event.key === Key.enter)
        {
            addPickedFeature(event, addSelect);
        }
    });
    // Typing in the search narrows the list; Enter adds the match, Down moves into the list.
    const addSearch = element(FieldId.addSearch);
    addSearch.addEventListener(INPUT_EVENT, () =>
    {
        RenderAddFeatureOptions({ pickBest: true });
        RenderAddFeatureDescription();
    });
    addSearch.addEventListener(KEYDOWN_EVENT, event => onSearchKey(event, {
        addSearch,
        addSelect,
    }));
    element(FieldId.addButton).addEventListener(CLICK_EVENT, RenderAddFeatureDescription);
    const quickChips = element(FieldId.quickChips);
    for (const chip of quickChips.querySelectorAll(QUICK_ADD_SELECTOR))
    {
        chip.title = FeatureTitleText(FeatureValueInfo(chip.dataset.quickAdd));
    }
    quickChips.addEventListener(CLICK_EVENT, event =>
    {
        addFeatureValue(event.target.dataset?.quickAdd);
    });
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
        // gainBarrier edits stacks directly, without the Poise scaling other amounts take.
        eff.amount = eff.op === 'gainBarrier'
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

function wireFeatureList()
{
    const featureList = element(FieldId.featureList);
    WireInfoButtons(featureList, FEATURE_ROW_SELECTOR);
    featureList.addEventListener(CLICK_EVENT, removeFeature);
    const featureBurst = CreateEditBurst();
    featureList.addEventListener(FOCUSIN_EVENT, () => featureBurst.end());
    featureList.addEventListener(INPUT_EVENT, event =>
    {
        applyFeatureNumber(featureBurst, event.target);
    });
    featureList.addEventListener(CHANGE_EVENT, event =>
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
    });
}

function readOverride()
{
    const rankValue = element(FieldId.overrideRank).value;
    const cpValue = element(FieldId.overrideCp).value;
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
        if (!element(FieldId.overrideEnabled).checked)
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

function wireOverrideAndSandbox()
{
    for (const id of [
        FieldId.overrideEnabled,
        FieldId.overrideRank,
        FieldId.overrideCp,
    ])
    {
        element(id).addEventListener(CHANGE_EVENT, applyOverride);
    }
    element(FieldId.sendSandbox).addEventListener(CLICK_EVENT, () =>
    {
        document.querySelector(SANDBOX_TAB_SELECTOR).click();
        StartSandboxCombat();
    });
}

/** Add feature, the feature rows, the scoring override and Test selected card in simulator. */
export function Wire()
{
    wireAddFeature();
    wireFeatureList();
    wireOverrideAndSandbox();
}

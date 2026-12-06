// The Card upgrade section: what the upgraded card changes, as dense rows over the card's own
// upgrade block. It writes the block the game merges over the card, and shows the upgraded card.
import sectionConfig from './upgradeSection.json' with { type: 'json' };
import editConfig from './upgradeEdit.json' with { type: 'json' };
import { UPGRADE_KIND_WEIGHTS } from '../../../src/model/cardUpgradeSteps.js';
import {
    ApplyLiveCardEdit,
    CommitLiveCardEdit,
    CreateEditBurst,
    MutateSelectedCard,
    SelectedCardDef,
} from './cardEdit.js';
import {
    AddUpgradeEffect,
    AddUpgradeStatus,
    RemoveUpgradeEffect,
    PruneEmptyUpgrade,
    SetUpgradeCost,
    SetUpgradeText,
    ToggleUpgradeKeyword,
    UpgradeCostOf,
    UpgradeCostPools,
    UpgradedView,
} from './upgradeEdit.js';
import {
    IsUpgradeAutoText,
    SetUpgradeAutoText,
    SetUpgradeNumber,
    SetUpgradeTarget,
    SyncUpgradeText,
} from './upgradeAutoText.js';
import { UseUpgradeNumberWriter, UseUpgradeTargetWriter } from './upgradeRows.js';
import { state } from './studioState.js';
import { TokenLabel } from './cardText.js';
import { RenderUpgradeTextView } from './cardTextView.js';
import { UpgradePreview } from './upgradePreview.js';
import { StudioText } from '../studioText.js';
import { BindControls } from './kit/controlBinder.js';

const Ids = sectionConfig.ids;
const Text = sectionConfig.text;
const PoolInputs = Object.freeze({
    [UpgradeCostPools.sp]: Ids.spInput,
    [UpgradeCostPools.mp]: Ids.mpInput,
});
const PoolOfInput = Object.freeze(Object.fromEntries(
    Object.entries(PoolInputs).map(([pool, inputId]) => [inputId, pool]),
));
const BaseCostOf = Object.freeze({
    [UpgradeCostPools.sp]: definition => definition.staminaCost ?? definition.cost ?? 0,
    [UpgradeCostPools.mp]: definition => definition.manaCost ?? 0,
});

function byId(id)
{
    return document.getElementById(id);
}

// Auto keeps the upgraded text written from the upgraded effects, in the same step as the edit.
function mutateUpgrade(changeUpgrade)
{
    MutateSelectedCard(definition =>
    {
        const autoBefore = IsUpgradeAutoText(definition);
        changeUpgrade(definition);
        SyncUpgradeText(definition, autoBefore);
        PruneEmptyUpgrade(definition);
    }, {
        autoName: false,
        autoText: false,
    });
}

function renderCosts(definition)
{
    for (const [pool, inputId] of Object.entries(PoolInputs))
    {
        const input = byId(inputId);
        input.value = UpgradeCostOf(definition, pool) ?? '';
        input.placeholder = String(BaseCostOf[pool](definition));
    }
}

function keywordChip(definition, keyword)
{
    const on = (UpgradedView(definition).keywords || []).includes(keyword);
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = on
        ? `${sectionConfig.classes.chip} ${sectionConfig.classes.chipOn}`
        : sectionConfig.classes.chip;
    chip.dataset[sectionConfig.keywordDataset] = keyword;
    chip.textContent = StudioText(on
        ? Text.keywordOn
        : Text.keywordOff, { keyword });
    chip.setAttribute('aria-pressed', String(on));
    return chip;
}

function renderKeywords(definition)
{
    byId(Ids.keywordChips).replaceChildren(
        ...editConfig.keywords.map(keyword => keywordChip(definition, keyword)),
    );
}

function optionGroup(label, entries)
{
    const group = document.createElement(sectionConfig.optgroupTag);
    group.label = label;
    for (const [text, value] of entries)
    {
        group.append(new Option(text, value));
    }
    return group;
}

function renderAddOptions()
{
    const select = byId(Ids.addSelect);
    if (select.options.length > 1)
    {
        return;
    }
    const effectEntries = editConfig.addableEffects.map((op) => [
        op,
        `${sectionConfig.addEffectPrefix}${op}`,
    ]);
    const statusKeys = Object.keys(state.scoring?.statuses || {}).sort();
    const statusEntries = statusKeys.map((status) => [
        TokenLabel(status),
        `${sectionConfig.addStatusPrefix}${status}`,
    ]);
    select.append(optionGroup(StudioText(Text.effectsGroup), effectEntries));
    if (statusEntries.length)
    {
        select.append(optionGroup(StudioText(Text.statusesGroup), statusEntries));
    }
}

// The rolled upgrades the game adds after this one come from Game content, so they are read-only.
function renderDerived()
{
    const host = byId(Ids.derived);
    const entries = Object.entries(UPGRADE_KIND_WEIGHTS);
    const list = entries
        .map(([kind, weight]) => StudioText(Text.derivedEntry, {
            kind,
            weight,
        }))
        .join(StudioText(Text.derivedSeparator));
    host.textContent = StudioText(Text.derivedLabel, { count: entries.length });
    host.title = StudioText(Text.derivedTip, { list });
}

/** Shows the selected card's upgrade: costs, keywords, text and the read-only rolled steps. */
export function RenderUpgradeSection(definition)
{
    if (!byId(Ids.section))
    {
        return;
    }
    renderAddOptions();
    renderCosts(definition);
    renderKeywords(definition);
    renderDerived();
    byId(Ids.autoToggle).checked = IsUpgradeAutoText(definition);
    byId(Ids.previewToggle).checked = UpgradePreview.upgraded;
    RenderUpgradeTextView(definition);
}

function applyCost(burst, pool, input)
{
    ApplyLiveCardEdit(burst, draft =>
    {
        SetUpgradeCost(draft, pool, input.value);
        PruneEmptyUpgrade(draft);
    });
}

function addPicked()
{
    const select = byId(Ids.addSelect);
    const chosen = select.value;
    const effectPrefix = sectionConfig.addEffectPrefix;
    const statusPrefix = sectionConfig.addStatusPrefix;
    if (chosen.startsWith(effectPrefix))
    {
        const op = chosen.slice(effectPrefix.length);
        select.value = '';
        mutateUpgrade(definition => AddUpgradeEffect(definition, op));
        return;
    }
    if (chosen.startsWith(statusPrefix))
    {
        const status = chosen.slice(statusPrefix.length);
        select.value = '';
        mutateUpgrade(definition => AddUpgradeStatus(definition, status, state.scoring));
    }
}

function removeUpgradeRow(event)
{
    const button = event.target.closest(`[${sectionConfig.removeAttribute}]`);
    if (!button)
    {
        return;
    }
    const index = Number(button.dataset[sectionConfig.removeDataset]);
    mutateUpgrade(definition => RemoveUpgradeEffect(definition, index));
}

function toggleKeyword(event)
{
    const chip = event.target.closest(`[${sectionConfig.keywordAttribute}]`);
    if (!chip)
    {
        return;
    }
    const keyword = chip.dataset[sectionConfig.keywordDataset];
    mutateUpgrade(definition => ToggleUpgradeKeyword(definition, keyword));
}

// Typing records one undo step per editing burst, like the base card text.
function typeUpgradeText(event, textBurst)
{
    const definition = SelectedCardDef();
    textBurst.begin();
    SetUpgradeAutoText(definition, false);
    byId(Ids.autoToggle).checked = false;
    MutateSelectedCard(draft => SetUpgradeText(draft, event.target.value), {
        recordHistory: false,
        autoName: false,
        autoText: false,
    });
}

function toggleUpgradeAuto(event)
{
    SetUpgradeAutoText(SelectedCardDef(), event.target.checked);
    mutateUpgrade(() =>
    {
    });
}

function togglePreview(event)
{
    UpgradePreview.upgraded = event.target.checked;
    MutateSelectedCard(() =>
    {
    }, {
        recordHistory: false,
        autoName: false,
        autoText: false,
    });
}

function sectionActions()
{
    const costBurst = CreateEditBurst();
    const textBurst = CreateEditBurst();
    const applyCostAt = event =>
    {
        const input = event.currentTarget;
        applyCost(
            costBurst,
            PoolOfInput[input.id],
            input,
        );
    };
    return {
        endCostBurst: () => costBurst.end(),
        liveCost: applyCostAt,
        commitCost: event =>
        {
            applyCostAt(event);
            CommitLiveCardEdit();
        },
        addPicked,
        removeRow: removeUpgradeRow,
        toggleKeyword,
        toggleAuto: toggleUpgradeAuto,
        endTextBurst: () => textBurst.end(),
        typeText: event => typeUpgradeText(event, textBurst),
        togglePreview,
    };
}

/** The upgrade section's writers, then upgradeSection.json's bindings. */
export function Wire()
{
    if (!byId(Ids.section))
    {
        return;
    }
    UseUpgradeNumberWriter(SetUpgradeNumber);
    UseUpgradeTargetWriter(SetUpgradeTarget);
    const ids = {
        ...Ids,
        costInputs: Object.values(PoolInputs),
    };
    BindControls(
        sectionConfig.bindings,
        sectionActions(),
        { ids },
    );
}

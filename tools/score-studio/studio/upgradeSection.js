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
    RemoveUpgradeEffect,
    PruneEmptyUpgrade,
    SetUpgradeCost,
    SetUpgradeText,
    ToggleUpgradeKeyword,
    UpgradeCostOf,
    UpgradeCostPools,
    UpgradedView,
} from './upgradeEdit.js';
import { TextFromEffects } from './effectText.js';
import { RenderUpgradeTextView } from './cardTextView.js';
import { UpgradePreview } from './upgradePreview.js';
import { StudioText } from '../studioText.js';

const Ids = sectionConfig.ids;
const Text = sectionConfig.text;
const PoolInputs = Object.freeze({
    [UpgradeCostPools.sp]: Ids.spInput,
    [UpgradeCostPools.mp]: Ids.mpInput,
});
const BaseCostOf = Object.freeze({
    [UpgradeCostPools.sp]: definition => definition.staminaCost ?? definition.cost ?? 0,
    [UpgradeCostPools.mp]: definition => definition.manaCost ?? 0,
});
// Auto per card, so switching cards keeps each one's choice; a card with no text of its own is Auto.
const autoByCard = new Map();

function byId(id)
{
    return document.getElementById(id);
}

function isAutoText(definition)
{
    if (autoByCard.has(definition.id))
    {
        return autoByCard.get(definition.id);
    }
    const written = definition.upgrade?.textTemplate;
    return !written || written === TextFromEffects(UpgradedView(definition));
}

// Auto keeps the upgraded text written from the upgraded effects, in the same step as the edit.
function mutateUpgrade(changeUpgrade)
{
    MutateSelectedCard(definition =>
    {
        const autoBefore = isAutoText(definition);
        changeUpgrade(definition);
        if (autoBefore && definition.upgrade)
        {
            SetUpgradeText(definition, TextFromEffects(UpgradedView(definition)));
        }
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

function renderAddOptions()
{
    const select = byId(Ids.addSelect);
    if (select.options.length > 1)
    {
        return;
    }
    for (const op of editConfig.addableEffects)
    {
        select.add(new Option(op, `${sectionConfig.addEffectPrefix}${op}`));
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
    byId(Ids.autoToggle).checked = isAutoText(definition);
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

function wireCosts()
{
    const burst = CreateEditBurst();
    for (const [pool, inputId] of Object.entries(PoolInputs))
    {
        const input = byId(inputId);
        input.addEventListener('focus', () => burst.end());
        input.addEventListener('input', () => applyCost(burst, pool, input));
        input.addEventListener('change', () =>
        {
            applyCost(burst, pool, input);
            CommitLiveCardEdit();
        });
    }
}

function addPicked()
{
    const select = byId(Ids.addSelect);
    const prefix = sectionConfig.addEffectPrefix;
    if (!select.value.startsWith(prefix))
    {
        return;
    }
    const op = select.value.slice(prefix.length);
    select.value = '';
    mutateUpgrade(definition => AddUpgradeEffect(definition, op));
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

function wireKeywords()
{
    byId(Ids.keywordChips).addEventListener('click', event =>
    {
        const chip = event.target.closest(`[${sectionConfig.keywordAttribute}]`);
        if (!chip)
        {
            return;
        }
        const keyword = chip.dataset[sectionConfig.keywordDataset];
        mutateUpgrade(definition => ToggleUpgradeKeyword(definition, keyword));
    });
}

function typeUpgradeText(event)
{
    const definition = SelectedCardDef();
    autoByCard.set(definition.id, false);
    byId(Ids.autoToggle).checked = false;
    MutateSelectedCard(draft => SetUpgradeText(draft, event.target.value), {
        recordHistory: false,
        autoName: false,
        autoText: false,
    });
}

function toggleUpgradeAuto(event)
{
    autoByCard.set(SelectedCardDef().id, event.target.checked);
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

export function Wire()
{
    if (!byId(Ids.section))
    {
        return;
    }
    wireCosts();
    byId(Ids.addButton).addEventListener('click', addPicked);
    byId(Ids.list).addEventListener('click', removeUpgradeRow);
    wireKeywords();
    byId(Ids.autoToggle).addEventListener('change', toggleUpgradeAuto);
    byId(Ids.text).addEventListener('input', typeUpgradeText);
    byId(Ids.previewToggle).addEventListener('change', togglePreview);
}

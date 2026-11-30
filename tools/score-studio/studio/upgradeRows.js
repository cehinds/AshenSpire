// One inspector row per numeric upgrade value: the number the upgraded card stores and plays.
import { EscapeHtml } from './studioCore.js';
import { ApplyLiveCardEdit, CommitLiveCardEdit, CreateEditBurst } from './cardEdit.js';

const UPGRADE_LIST_ID = 'upgrade-features-list';
const UPGRADE_VALUE_FIELDS = [
    'amount',
    'stacks',
];
const UPGRADE_VALUE_MAX = 99;
const FEATURE_ROW_CLASS = 'feature-row';
const STATUS_OP = 'applyStatus';

function upgradeValueField(effect)
{
    const isNumber = (field) =>
        typeof effect?.[field] === 'number' && Number.isFinite(effect[field]);
    return UPGRADE_VALUE_FIELDS.find(isNumber);
}

function upgradeValueRow(effect, index, field)
{
    const row = document.createElement('div');
    row.className = FEATURE_ROW_CLASS;
    const name = effect.op === STATUS_OP
        ? effect.status
        : effect.op;
    row.innerHTML = `<span class="feature-label">Upgrade: <strong>${
        EscapeHtml(name)
    }</strong></span>
    <div class="feature-controls"><input type="number" min="0" max="${UPGRADE_VALUE_MAX}"
      value="${EscapeHtml(effect[field])}" data-upg-index="${index}" data-upg-field="${field}"
      title="The upgraded card's own number" /></div>`;
    return row;
}

/** Lists the selected card's numeric upgrade values, one editable row each. */
export function RenderUpgradeRows(def)
{
    const list = document.getElementById(UPGRADE_LIST_ID);
    if (!list)
    {
        return;
    }
    list.replaceChildren();
    (def.upgrade?.effects || []).forEach((effect, index) =>
    {
        const field = upgradeValueField(effect);
        if (field)
        {
            list.appendChild(upgradeValueRow(effect, index, field));
        }
    });
}

function applyUpgradeNumber(burst, target)
{
    const index = Number(target.dataset.upgIndex);
    const field = target.dataset.upgField;
    if (!Number.isInteger(index) || !UPGRADE_VALUE_FIELDS.includes(field))
    {
        return false;
    }
    const wanted = Math.max(0, Number(target.value) || 0);
    ApplyLiveCardEdit(burst, (d) =>
    {
        d.upgrade.effects[index][field] = wanted;
    });
    return true;
}

export function Wire()
{
    const list = document.getElementById(UPGRADE_LIST_ID);
    if (!list)
    {
        return;
    }
    const burst = CreateEditBurst();
    list.addEventListener('focusin', () => burst.end());
    list.addEventListener('input', (e) => applyUpgradeNumber(burst, e.target));
    list.addEventListener('change', (e) =>
    {
        if (applyUpgradeNumber(burst, e.target))
        {
            CommitLiveCardEdit();
        }
    });
}

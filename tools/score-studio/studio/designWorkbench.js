import { ApplyDesignTrim, CardTrimPicker } from './cardTrimPicker.js';
import { ApplyDesignComponent, DesignComponentSlots, RenderDesignCardArtRows } from './cardArtRows.js';
import { RenderCardWithLayers } from './cardFace.js';
import { SelectedCardDef } from './cardEdit.js';
import { studioRegistries } from './studioCore.js';
import { state } from './studioState.js';
import { UpgradePreview } from './upgradePreview.js';
import { SelectDesignScope } from './designScopes.js';
import { ReleaseDesignRules } from './designSharedRules.js';
import { ClearDesignComponent } from './designComponentPreview.js';
import { RenderComponentHost } from './designComponentHost.js';
import config from './designComponents.json' with { type: 'json' };

const HOST_ID = 'card-design-workbench';
const ITEM_TARGET = 'items';

function refreshFace()
{
    const preview = document.getElementById(config.previewId);
    const card = SelectedCardDef();
    if (preview && card)
    {
        RenderCardWithLayers(card, preview, null, UpgradePreview.upgraded);
    }
}

function thisCard(host, def)
{
    const trim = CardTrimPicker(def);
    const rows = document.createElement('div');
    rows.className = 'card-art-layers-list';
    RenderDesignCardArtRows(rows, def);
    host.append(trim, rows);
}

function apply(kind, id, slot)
{
    if (config.kinds[kind].layers)
    {
        ApplyDesignComponent(id, slot);
    }
    else
    {
        ApplyDesignTrim(id);
    }
}

async function rule(component)
{
    SelectDesignScope('rules');
    const { CreateSharedCardArtRule } = await import('./artLayerEdits.js');
    CreateSharedCardArtRule(component);
}

async function workspaceFiles()
{
    const { WorkspaceContentFiles } = await import('./gameRulesHost.js');
    return WorkspaceContentFiles;
}

export function RenderDesignWorkbench(def = SelectedCardDef())
{
    const host = document.getElementById(HOST_ID);
    if (!host)
    {
        return false;
    }
    host.hidden = state.artTarget === ITEM_TARGET || !def;
    if (host.hidden)
    {
        if (host.firstChild)
        {
            ReleaseDesignRules();
            ClearDesignComponent();
            host.replaceChildren();
        }
        return false;
    }
    return RenderComponentHost(host, def, {
        registries: studioRegistries,
        currentCard: SelectedCardDef,
        rulesVersion: () => JSON.stringify(state.artLayers),
        slots: DesignComponentSlots,
        thisCard,
        apply,
        rule,
        refreshFace,
        workspaceFiles,
        close: () => SelectDesignScope('card'),
    });
}

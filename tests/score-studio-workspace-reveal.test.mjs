// Revealing a pane (docs/design/studio-mockup-port.md, task 3.9): a pane behind another tab of
// its well or dock group becomes the shown tab, so every reveal shows its target.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RevealPane } from '../tools/score-studio/studio/workspace/hosted/revealPane.js';
import { JoinTabs } from '../tools/score-studio/studio/workspace/panels/panelsModel.js';
import { GroupHolding } from '../tools/score-studio/studio/workspace/panels/panelsModelWell.js';
import { DefaultPanels } from '../tools/score-studio/studio/workspace/panels/panelsLayoutsModel.js';
import { NormalizeLayout } from '../tools/score-studio/studio/workspace/panels/panelsNormalize.js';
import { MoveTo } from '../tools/score-studio/studio/workspace/panels/panelsModelMove.js';
import * as store from '../tools/score-studio/studio/workspace/panels/panelsStore.js';

const CODE = 'K';
const GALLERY = 'gallery';
const WELL_GROUP = 'g1';

function startFrom(change)
{
    const panels = NormalizeLayout(DefaultPanels());
    change(panels);
    store.ResetPanelsStore();
    store.SetPanels(panels);
}

test('revealing a pane behind the active gallery tab makes it the shown well tab', () =>
{
    startFrom((panels) => MoveTo(panels, CODE, { type: 'well', group: WELL_GROUP }));
    store.MutatePanels((panels) =>
    {
        GroupHolding(panels, CODE).active = GALLERY;
    });
    assert.equal(GroupHolding(store.GetPanels(), CODE).active, GALLERY);
    RevealPane(CODE);
    assert.equal(GroupHolding(store.GetPanels(), CODE).active, CODE);
});

test('revealing a tab of a dock group makes it the group shown tab', () =>
{
    startFrom((panels) => JoinTabs(panels, 'F', 'D'));
    const group = Object.keys(store.GetPanels().tabs)[0];
    store.MutatePanels((live) =>
    {
        live.tabs[group] = 'D';
    });
    RevealPane('F');
    assert.equal(store.GetPanels().tabs[group], 'F');
});

test('revealing a pane that is already shown changes nothing', () =>
{
    startFrom(() => {});
    const before = JSON.stringify(store.GetPanels());
    RevealPane('D');
    assert.equal(JSON.stringify(store.GetPanels()), before);
});

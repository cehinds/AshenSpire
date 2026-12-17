// The Card preview's view-size switcher reads balance.cardViews and styles a face from a view.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import FIXTURE from './fixtures/card-preview-views.json' with { type: 'json' };
import { balance } from '../src/content/balance.js';
import { FillTemplate } from '../src/model/textTemplate.js';
import {
    ApplyPreviewView,
    PreviewViewOptions,
} from '../tools/score-studio/studio/workspace/cardPreview/previewViews.js';

function fakeFace(level)
{
    const attributes = {};
    const card = {
        hasAttribute: (name) => name in attributes,
        getAttribute: (name) => attributes[name] ?? null,
        setAttribute: (name, value) =>
        {
            attributes[name] = value;
        },
    };
    card.setAttribute(balance.cardViews.levelAttribute, level);
    const properties = {};
    const faceAttributes = {};
    return {
        properties,
        faceAttributes,
        card,
        style: {
            setProperty: (name, value) =>
            {
                properties[name] = value;
            },
        },
        setAttribute: (name, value) =>
        {
            faceAttributes[name] = value;
        },
        querySelector: () => card,
    };
}

function settingsFor(viewId, device)
{
    return {
        cardViews: balance.cardViews,
        viewId,
        device,
        defaultWidth: FIXTURE.defaultWidth,
        defaultMount: FIXTURE.defaultMount,
    };
}

test(FIXTURE.title, () =>
{
    const options = PreviewViewOptions(balance.cardViews, FIXTURE.device);
    assert.equal(options.length, balance.cardViews.views.length);
    const view = balance.cardViews.views.find((row) => row.id === FIXTURE.plainViewId);
    const face = fakeFace(FIXTURE.originalLevel);
    ApplyPreviewView(face, settingsFor(FIXTURE.plainViewId, FIXTURE.device));
    assert.equal(
        face.properties[FIXTURE.widthVariable],
        FillTemplate(
            FIXTURE.widthFormat,
            { px: view.typicalWidthPx[FIXTURE.device] },
        ),
    );
    assert.equal(face.faceAttributes[balance.cardViews.mountAttribute], view.mount);
    const levelFace = fakeFace(FIXTURE.originalLevel);
    const levelView = balance.cardViews.views.find((row) => row.id === FIXTURE.levelViewId);
    ApplyPreviewView(levelFace, settingsFor(FIXTURE.levelViewId, FIXTURE.otherDevice));
    assert.equal(levelFace.card.getAttribute(balance.cardViews.levelAttribute), levelView.level);
    ApplyPreviewView(levelFace, settingsFor('', FIXTURE.otherDevice));
    assert.equal(levelFace.card.getAttribute(balance.cardViews.levelAttribute), FIXTURE.originalLevel);
    assert.equal(levelFace.properties[FIXTURE.widthVariable], FIXTURE.defaultWidth);
    assert.equal(levelFace.faceAttributes[balance.cardViews.mountAttribute], FIXTURE.defaultMount);
});

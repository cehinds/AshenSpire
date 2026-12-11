// The Card preview fits its cards to the pane (no scrollbar in fit mode), shares the width
// between cards, and draws faces with the Gallery's own face builder.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import cases from './fixtures/card-preview-fit.json' with { type: 'json' };
import config from '../tools/score-studio/studio/workspace/config/cardPreview.json' with { type: 'json' };
import {
    CardWidth,
    FitWidth,
    IsFitZoom,
    PickStressIds,
} from '../tools/score-studio/studio/workspace/cardPreview/cardPreviewFit.js';
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';

const { titles, panes, zoomIds } = cases;
const { fit } = config;

function usedHeight(width)
{
    return width * fit.ratio + fit.chromeHeightPx + fit.paddingTotalPx;
}

test(titles.fits, () =>
{
    panes.filter((pane) => pane.count === 1).forEach((pane) =>
    {
        const width = FitWidth(pane);
        const small = Math.min(pane.width - fit.paddingTotalPx, fit.minWidthPx);
        assert.ok(width <= pane.width - fit.paddingTotalPx || width === small);
        assert.ok(usedHeight(width) <= pane.height || width === fit.minWidthPx);
    });
});

test(titles.shared, () =>
{
    panes.filter((pane) => pane.count > 1).forEach((pane) =>
    {
        const width = FitWidth(pane);
        const gaps = fit.gapPx * (pane.count - 1);
        assert.ok(width * pane.count + gaps + fit.paddingTotalPx <= pane.width
            || width === fit.minWidthPx);
        assert.ok(usedHeight(width) <= pane.height || width === fit.minWidthPx);
    });
});

test(titles.zoom, () =>
{
    assert.ok(IsFitZoom(zoomIds.fit));
    assert.ok(IsFitZoom(cases.unknownZoom));
    assert.ok(!IsFitZoom(zoomIds.large));
    const option = config.zoom.options.find((entry) => entry.id === zoomIds.large);
    const width = CardWidth(zoomIds.large, panes[0]);
    assert.equal(width, config.zoom.baseWidthPx * option.percent / config.zoom.percentOf);
});

test(titles.samePipeline, () =>
{
    cases.sources.forEach((file) =>
    {
        const text = readFileSync(join(REPO_ROOT, file), cases.encoding);
        assert.ok(text.includes(cases.builder), file);
    });
});

test(titles.stress, () =>
{
    assert.deepEqual(PickStressIds(cases.stressLengths), cases.stressExpected);
    assert.deepEqual(PickStressIds(cases.stressSingle), cases.stressSingleExpected);
    assert.deepEqual(PickStressIds([]), []);
});

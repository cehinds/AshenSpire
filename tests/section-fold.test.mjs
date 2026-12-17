// The section fold helpers: flipping one fold without touching the others, and the glyph.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/section-fold.json' with { type: 'json' };
import {
    FoldGlyph,
    ToggledFold,
} from '../tools/score-studio/studio/kit/sectionFoldModel.js';

for (const toggleCase of fixture.toggleCases)
{
    test(toggleCase.name, () =>
    {
        assert.deepEqual(ToggledFold(toggleCase.folds, toggleCase.id), toggleCase.expected);
    });
}

for (const glyphCase of fixture.glyphCases)
{
    test(glyphCase.name, () =>
    {
        assert.equal(FoldGlyph(glyphCase.folded), glyphCase.expected);
    });
}

// The item card previews under the open project's features.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ProjectPreviewRegistries } from '../tools/score-studio/studio/projectItemPreview.js';
import fixture from './fixtures/project-item-preview.json' with { type: 'json' };

const registries = {
    gameProfile: {
        modules: {},
    },
};

function contentOf(game)
{
    return {
        [fixture.gamePath]: typeof game === fixture.textType
            ? game
            : JSON.stringify(game),
    };
}

test(fixture.titles.off, () =>
{
    const previewed = ProjectPreviewRegistries(registries, contentOf(fixture.off));

    assert.equal(previewed.gameProfile.modules[fixture.module][fixture.setting], false);
});

test(fixture.titles.same, () =>
{
    const previewed = ProjectPreviewRegistries(registries, contentOf(fixture.none));

    assert.equal(previewed, registries);
});

test(fixture.titles.bad, () =>
{
    const previewed = ProjectPreviewRegistries(registries, contentOf(fixture.badText));

    assert.equal(previewed, registries);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rewardDom, installDom } from './helpers/dom.mjs';
import { ShowPlayMode } from '../tools/score-studio/studio/playView.js';

test('scenario arena and normal game share the movable Play host', () =>
{
    const dom = rewardDom();
    dom.document.getElementById = id => dom.document.querySelector('#' + id);
    const restore = installDom(dom);
    try
    {
        const create = (id, parent = dom.document.body) =>
        {
            const node = dom.document.createElement('div');
            node.id = id;
            parent.append(node);
            return node;
        };
        const host = create('play-game-host');
        const stage = create('stage', host);
        stage.className = 'play-frame-stage';
        const source = create('tab-sandbox');
        const fields = create('sandbox-scenario-fields', source);
        ShowPlayMode(true);
        const arena = dom.document.getElementById('play-scenario-host');
        assert.equal(arena.parentNode, host);
        assert.equal(fields.parentNode, arena);
        assert.equal(stage.hidden, true);
        assert.equal(arena.hidden, false);
        ShowPlayMode(false);
        assert.equal(stage.hidden, false);
        assert.equal(arena.hidden, true);
        ShowPlayMode(true);
        assert.equal(dom.document.querySelectorAll('#sandbox-scenario-fields').length, 1);
    }
    finally
    {
        restore();
    }
});

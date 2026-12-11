// The Create tag note says where the new tag goes, by opener. The cases are in the fixture.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fixture from './fixtures/score-studio-tag-create-note.json' with { type: 'json' };
import tagCreate from '../tools/score-studio/studio/workspace/config/tagCreate.json' with { type: 'json' };
import chips from '../tools/score-studio/studio/tagChipsControl.json' with { type: 'json' };
import registry from '../tools/score-studio/studio/workspace/inspector/conditionRegistry.json' with { type: 'json' };
import text from '../tools/score-studio/studioText/workspaceInspector.json' with { type: 'json' };

test(fixture.title, () =>
{
    const notes = text.tags.create;
    for (const [context, ending] of Object.entries(fixture.contexts))
    {
        assert.ok(tagCreate.noteContexts[context], context);
        assert.ok(notes[tagCreate.noteContexts[context]].endsWith(`${ending}${fixture.stop}`), context);
    }
    assert.ok(tagCreate.noteContexts[chips.createContext]);
    assert.ok(tagCreate.noteContexts[registry.tagCreateContext]);
});

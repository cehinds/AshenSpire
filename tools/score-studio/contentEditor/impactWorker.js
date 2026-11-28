// Scores the Balance impact panel off the page thread, so typing stays smooth. A "content"
// message carries saved and unsaved snapshots; a "groups" message carries rows already scored.
import { contentBundle } from '../../../src/content/index.js';
import { scoring } from '../../../src/content/generated/scoring.js';
import { FamilyTagIndex, ItemPropertyRules } from '../../../src/model/combatPowerRows.js';
import { CompareGroups } from './impactCompare.js';
import { BuildImpactGroups } from './impactSubjects.js';

const MESSAGE_CONTENT = 'content';
const MESSAGE_GROUPS = 'groups';

let context = null;

function contextFor(config)
{
    context ??= {
        scoring,
        itemRules: ItemPropertyRules(contentBundle.propertyRules),
        relicTags: FamilyTagIndex(contentBundle.tagging, [config.relics.tagFamily]),
        cache: new Map(),
    };
    return context;
}

function compareContent({ config, before, after })
{
    const scoringContext = contextFor(config);
    return CompareGroups(
        BuildImpactGroups(config, before, scoringContext),
        BuildImpactGroups(config, after, scoringContext),
    );
}

const HANDLERS = {
    [MESSAGE_CONTENT]: compareContent,
    [MESSAGE_GROUPS]: ({ before, after }) => CompareGroups(before, after),
};

self.addEventListener('message', (event) =>
{
    const { id, type } = event.data;
    try
    {
        self.postMessage({
            id,
            result: HANDLERS[type](event.data),
        });
    }
    catch (error)
    {
        self.postMessage({
            id,
            error: error.message,
        });
    }
});

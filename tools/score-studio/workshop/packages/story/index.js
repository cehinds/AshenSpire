import { EditScenes } from './editor.js';
import { MountStory } from './play.js';
import { ValidateStory } from './story.js';
import config from './story.json' with { type: 'json' };

export const packages = [
    {
        manifest: config.story,
        validate: ValidateStory,
        mount: MountStory,
        editors: { scenes: EditScenes },
    },
    {
        manifest: config.journal,
    },
];

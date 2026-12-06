// The one registry and state of this page, with this browser's storage behind the state.
import workspaceConfig from '../../config/workspace.json' with { type: 'json' };
import rules from '../../config/labelRules.json' with { type: 'json' };
import savedParents from '../../config/labelParents.json' with { type: 'json' };
import {
    ReadStoredJson,
    WriteStoredJson,
} from '../../../studioEnv.js';
import { CreateRegistry } from './labelRegistry.js';
import { CreateLabelState } from './labelState.js';

const STORAGE_KEY = `${workspaceConfig.storageKey}${rules.storage.suffix}`;
const NOTHING_STORED = null;

/** The registry every labelled object is added to. */
export const LabelRegistry = CreateRegistry();

/** The parent mapping, groups and layer choice, kept in this browser. */
export const LabelStore = CreateLabelState({
    fileMapping: savedParents,
    storage: {
        read: () => ReadStoredJson(STORAGE_KEY, NOTHING_STORED),
        write: (data) => WriteStoredJson(STORAGE_KEY, data),
    },
});

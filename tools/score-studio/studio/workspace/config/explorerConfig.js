// The explorer config: explorer.json with the record kinds, their folders and the folders that
// start folded read from the kind registry.
import explorerJson from './explorer.json' with { type: 'json' };
import { ExplorerKindLists } from '../kinds/kindViews.js';

const lists = ExplorerKindLists();

export default Object.freeze({
    ...explorerJson,
    kinds: {
        ...lists.kinds,
        ...explorerJson.kinds,
    },
    paths: {
        ...explorerJson.paths,
        folders: {
            ...lists.folders,
            ...explorerJson.paths.extraFolders,
        },
        foldedByDefault: lists.foldedByDefault,
    },
});

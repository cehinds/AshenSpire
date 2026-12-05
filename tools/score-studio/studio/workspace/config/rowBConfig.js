// Row B's config: rowB.json with the filter's types, all shown at the start, read from the kind
// registry.
import rowBJson from './rowB.json' with { type: 'json' };
import { FilterKindIds } from '../kinds/kindViews.js';

const kinds = FilterKindIds();

export default Object.freeze({
    ...rowBJson,
    filter: {
        ...rowBJson.filter,
        kinds,
        shown: [...kinds],
    },
});

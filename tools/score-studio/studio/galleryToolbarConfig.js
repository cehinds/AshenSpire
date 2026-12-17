// The gallery toolbar's config: galleryToolbar.json with the type picker's choices after All read
// from the kind registry.
import toolbarJson from './galleryToolbar.json' with { type: 'json' };
import { PickerContentTypes } from './workspace/kinds/kindViews.js';

const { allType } = toolbarJson;

export default Object.freeze({
    ...toolbarJson,
    contentTypes: [
        allType,
        ...PickerContentTypes(),
    ],
});

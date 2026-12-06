// The gallery config: gallery.json with the kinds, their order, New tiles, faces and sizes read
// from the kind registry.
import galleryJson from './gallery.json' with { type: 'json' };
import { GalleryKindLists } from '../kinds/kindViews.js';

const lists = GalleryKindLists();

export default Object.freeze({
    ...galleryJson,
    kinds: lists.kinds,
    kindOrder: lists.kindOrder,
    orderKeys: lists.orderKeys,
    newTiles: lists.newTiles,
    cardSizedKinds: { kinds: lists.sizedKinds },
    faceKinds: lists.faceKinds,
    galleryKinds: lists.galleryKinds,
});

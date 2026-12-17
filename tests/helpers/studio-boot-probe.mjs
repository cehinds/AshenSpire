// Runs inside an assembled game tree: boots Studio's card model on that tree's content and
// prints what a boot needs (every card scored, the reference run built or marked unavailable).
const store = new Map();
globalThis.localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
};
globalThis.location = {
    pathname: process.env.PROBE_PATHNAME,
    search: '',
    href: process.env.PROBE_HREF,
};
await import('../../tools/score-studio/studio/cardEdit.js');
const { studioRegistries } = await import('../../tools/score-studio/studio/studioCore.js');
const model = await import('../../tools/score-studio/studio/cardModel.js');
if (process.env.PROBE_DROP_KITS)
{
    studioRegistries.equipment = {
        ...studioRegistries.equipment,
        startingKits: [],
    };
}
const classIds = [...studioRegistries.classes.ids()];
let scored = 0;
for (const id of studioRegistries.cards.ids())
{
    model.ScoreCardEntry(studioRegistries.cards.get(id));
    scored += 1;
}
const context = model.RefContextFor({
    class: classIds[0],
    tags: [],
});
console.log(JSON.stringify({
    classIds,
    scored,
    unavailable: context.unavailable === true,
}));

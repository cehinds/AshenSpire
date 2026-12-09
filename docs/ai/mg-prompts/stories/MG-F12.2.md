# MG-F12.2 Remove hardcoded classes

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 No `classId === '<id>'` branches; separation hits for class ids in `src-engine`/`src-model` at 0.
- AC2 Class records declare the behavior those branches encoded.

Model: Haiku. Sessions: 1–2 per class. Switch: `rules.class.<id>` (`code` | `data`).

### Steps

1. `git grep -n -w "<classId>" src` for one class. Sort hits into: branch (`=== '<id>'`), list membership,
   display text, id only.
2. For each branch: add the encoded behavior to the class record (`content/source/classes.json` or the game's
   class file) as a property, e.g. `"startsWithFocus": true`. Replace the branch with a read of that property.
3. Display text → `uiStrings.csv`. Id-only uses → constants from config.
4. One class per PR, in order: herald, warden, rogue, starseer, reaver (fewest hits first).
5. Separation baseline for `src-engine` / `src-model` goes down.

### Pseudocode

```js
// before
if (classId === 'reaver')
{
    gainRage(state);
}

// after
const classRecord = registries.classes.get(classId);

if (classRecord.gainsRageOnTurnStart)
{
    gainRage(state);
}
```

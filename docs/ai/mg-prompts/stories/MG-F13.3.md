# MG-F13.3 Save v2

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 Save = `{ game, saveVersion, buildHash, state (runtime v2), meta }` through the storage adapter.
- AC2 Games declare their migrations; AshenSpire v1 saves migrate, tested with a corpus of real saves.
- AC3 A failed migration keeps the original save and reports it; nothing is overwritten.

Model: Sonnet. Sessions: 4–5. Switch: `save.format` (`v1` | `v2`).

### Design

```json
{
    "game": "ashenspire",
    "saveVersion": 2,
    "buildHash": "…",
    "state": { "version": 2 },
    "meta": { "slot": 1, "label": "Starseer, Act 2", "playMs": 3600000 }
}
```

Migrations per game: `games/<id>/saves/migrations.json` → `[{ from: 1, to: 2, module: "migrate-1-2.js" }]`.

```js
/**
 * Loads a save, migrating it step by step; never overwrites the original on failure.
 * @param {Storage} storage The host storage adapter.
 * @param {string} slotKey Save key.
 * @returns {{ ok: boolean, save?: object, error?: string }} Load outcome.
 */
export function LoadSave(storage, slotKey)
{
    const original = storage.Get(slotKey);

    if (!original)
    {
        return { ok: false, error: 'No save' };
    }

    const migrated = runMigrations(original);

    if (!migrated.ok)
    {
        reportMigrationFailure(
            slotKey,
            migrated.error,
        );
        return migrated;
    }

    if (!migrated.changed)
    {
        return migrated;
    }

    const backupKey = `${slotKey}${BACKUP_SUFFIX}`;

    if (!storage.Get(backupKey))
    {
        storage.Set(
            backupKey,
            original,
        );
    }

    storage.Set(
        slotKey,
        migrated.save,
    );

    return migrated;
}
```

### Steps

1. Schema + loader + migration runner + tests. `runMigrations` returns `changed: false` when the save
   is already current. Test two loads in a row: the second writes nothing and the v1 backup survives.
2. `migrate-1-2.js` for AshenSpire: read `src/engine/save.js` (1,515 lines) for the v1 shape; map it with `ToV2` (MG-F1.2).
3. Test with every save in `tests/fixtures/saves/`: load → migrate → play 1 fight headless → hash stable.
4. With `save.format = v2`, writes are v2 and the v1 backup is kept for one release.

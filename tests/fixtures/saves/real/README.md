# Real-save corpus

Anonymized save exports from real play.
MG-F0.4 AC4 needs at least 10 of them, across desktop browser, mobile and the desktop app.

## Adding a save

1. Open the game and go to Settings, Offline play, then Export saves.
2. The browser downloads `AshenSpire-saves.json`.
3. Do this on each platform: desktop browser, mobile, desktop app.
4. Run `node tools/mg/anonymizeSave.mjs <file> --out <platform>-<n>`.
5. Example names: `desktop-1`, `mobile-1`, `app-1`.
6. The tool writes `tests/fixtures/saves/real/<platform>-<n>.json` and prints the redaction count.
7. It refuses to overwrite a file unless you add `--force`.
8. Commit the new file.

## What is removed

- Player-typed names, labels, notes, authors, user ids and emails.
- Timestamps, set to a fixed value.
- The key names are in `tools/mg/anonymizeConfig.json`.
- Gameplay data is left as it was, so the save still loads.

## Checks

- `node --test tests/mg-anonymize-save.test.mjs` checks every file here for leftover personal text.
- It also loads each one through the save import.
- Never commit the raw export.

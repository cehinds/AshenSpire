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

## The corpus

Made by playing build `0.7.5.740` (light art) and exporting through Settings, Offline play.

| File | Platform | Game state |
|---|---|---|
| `desktop-1` | Browser, 1280x800 | Fresh profile, no run |
| `desktop-2` | Browser, 1280x800 | Reaver, Act I floor 1, mid-combat (turn 1, after a card) |
| `desktop-3` | Browser, 1280x800 | Reaver, Act I rest shrine |
| `desktop-4` | Browser, 1280x800 | Reaver, Act II entrance after the Act I boss |
| `desktop-5` | Browser, 1280x800 | Reaver, Act II merchant after buying an axe |
| `desktop-6` | Browser, 1280x800 | Same run, accent and card art settings changed |
| `desktop-7` | Browser, 1280x800 | Run finished (died at the Act III boss), profile only |
| `desktop-8` | Browser, 1280x800 | Starseer (unlocked by that run), Act I after 2 fights |
| `mobile-1` | Mobile preset, 390x844 | Fresh profile, accent and UI size changed |
| `mobile-2` | Mobile preset, 390x844 | Reaver, Act I floor 1, mid-combat (turn 2) |
| `mobile-3` | Mobile preset, 390x844 | Reaver, Act II after the blacksmith upgraded a weapon |
| `app-1` | Desktop app (Electron) | Fresh profile, no run |
| `app-2` | Desktop app (Electron) | Reaver, Act I floor 1, mid-combat (turn 2) |
| `app-3` | Desktop app (Electron) | Reaver, Act I floor 6, event open |
| `app-4` | Desktop app (Electron) | Reaver, Act II entrance after the Act I boss |

A run save is about 1.4 MB because the export inlines the game profile; mid-combat ones carry it twice.

## What is removed

- Player-typed names, labels, notes, authors, user ids and emails.
- Timestamps, set to a fixed value.
- The key names are in `tools/mg/anonymizeConfig.json`.
- Gameplay data is left as it was, so the save still loads.

## Checks

- `node --test tests/mg-anonymize-save.test.mjs` checks every file here for leftover personal text.
- It also loads each one through the save import.
- Never commit the raw export.

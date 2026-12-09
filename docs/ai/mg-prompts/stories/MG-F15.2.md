# MG-F15.2 Engine and game-authoring guides

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 `docs/engine/README.md`: layers, runtime contract, modules, commands, hosts, guards. Generated reference tables are linked, not copied.
- AC2 `docs/games/AUTHORING.md`: template → modules → content → scenes → input → build → Studio, worked through using Brick Break.
- AC3 `CLAUDE.md` points agents at both guides and the `engine-command` skill.

Model: Haiku. Sessions: 1–2. Switch: none.

### Steps

1. `docs/engine/README.md` (≤ 200 lines): layers diagram (as a table), runtime contract (link SPEC), modules
   (link a generated module index), commands (link `COMMANDS.md`), hosts, switches, guards. Link; don't copy tables.
2. `docs/games/AUTHORING.md`: template → modules → content → scenes → input → build → Studio, using Brick Break files as the examples.
3. `CLAUDE.md`: add 3 lines pointing to both guides and the `engine-command` skill.
4. `tools/linkcheck.mjs` checks JS imports only. Add `tests/doc-links.test.mjs`: every relative link
   in both guides points at a file that exists.

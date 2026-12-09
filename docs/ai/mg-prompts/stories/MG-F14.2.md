# MG-F14.2 Remove dead weight

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 `engine/foundation/` is deleted; turn policy lives in the `turns` module settings; the tests are green.
- AC2 `multiplayer` is in the attic and indexed in `tools/README.md`.
- AC3 Every count in the README files is generated, with a `--check`.

Model: Haiku. Sessions: 1. Switch: none.

### Steps

1. Delete `engine/foundation/` once MG-F3.1's `turns` module holds its values; fix any readers (`git grep -n foundation.json`).
2. `git mv engine/modules/multiplayer tools/attic/modules/multiplayer`; add a row to `tools/README.md` § Attic.
3. Replace hand-written counts in READMEs with generated blocks (pattern from MG-F1.3).
4. `tools/attic/`: for each tool that this epic replaced, delete it and remove its README row.

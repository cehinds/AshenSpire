# Receipt fragments

A pull request writes its CHANGELOG receipt here as its own new file, never in
`CHANGELOG.md`. Open pull requests then share no changelog line, so one merge into
`dev` cannot make the others conflict.

- **File:** `changelog.d/<PR number>.md`.
- **Content:** one receipt line in the CHANGELOG shape: a top-level bullet with a bold
  summary that links the pull request. No build stamp is needed: the bot writes the real
  one over any stamp it finds. `npm run ship` writes this file for you.

```
- **What changed** ([#1234](https://github.com/cehinds/AshenSpire/pull/1234)). What a player sees.
```

After the merge, `build-stamp.yml` folds every fragment into the newest date group of
`CHANGELOG.md`, stamps it with the build it shipped in, regenerates
`src/content/changelog.generated.js` and deletes the fragment
(`tools/changelog-fragments.mjs`, `tools/build-stamp.mjs`).

`receipts.yml` fails a pull request with no fragment of its own, and fails one whose
receipt is written straight into `CHANGELOG.md`. It also runs `about-changelog --write`
on a scratch fold, so a receipt the changelog parser would refuse fails before merge.
Check a fragment locally with `node tools/changelog-fragments.mjs --check` and
`node tools/receipts.mjs --check --pr <N>`.

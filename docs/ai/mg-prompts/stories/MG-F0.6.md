# MG-F0.6 Code style update

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 `CODE-STYLE.md` includes the "Code structure and style" rules from this epic; its example uses 4-space indent.
- AC2 `tools/code-quality` checks JSDoc presence on exported functions and helpers in enrolled files.
- AC3 `tools/code-quality` checks the module `@interface` for files under `engine/modules/` and `tools/score-studio/plugins/`.
- AC4 Every new file from this epic is enrolled in `policy.json` (formatter + style).

Model: Haiku. Sessions: 1–2. Switch: none.

### Goal

Merge the proposed `CODE-STYLE.md` and teach `tools/code-quality` two new checks:
JSDoc on functions, and the module interface.

### Read first

- `CODE-STYLE.md` (current) and the epic section *Code structure and style*
  (`docs/architecture/EPIC-MG-multi-game-engine.md`)
- `tools/code-quality/style-rules.json`, `style-cases.json`, `style.mjs` (find how a rule is defined)
- `tools/code-quality/policy.json`

### Steps

1. Merge the epic's *Code structure and style* rules into `CODE-STYLE.md`. Keep existing rules the
   epic doesn't replace.
2. In `style-rules.json`, add rule `jsdoc-on-functions`:
   - Applies to: `export function`, `function` declarations, and `const name = (...) =>` at module top level.
   - Passes when the line(s) right above are a `/** ... */` block with a summary line,
     one `@param` per parameter and `@returns` (skip `@returns` if the function has no `return value`).
3. Add rule `module-interface` for files under `engine/modules/**` and `tools/score-studio/plugins/**`:
   - The file named `<folder>.js` must export one `const <PascalName>Module` object with keys
     `Id`, `Requires`, `Install`, `Commands`, `Queries` (others optional).
4. Add pass and fail cases for both rules in `style-cases.json`. Copy the shape of an existing case.
5. Add an enrollment rule in `policy.json` (or the tool that reads it): new files under
   `engine/**`, `games/*/modules/**`, `tools/score-studio/plugins/**` and `tools/mg/**` are enrolled.

### Pseudocode for the JSDoc check

```js
function hasValidJsDoc(lines, functionLineIndex, parameterNames)
{
    const docBlock = readDocBlockAbove(lines, functionLineIndex);

    if (!docBlock)
    {
        return false;
    }

    const hasSummary = docBlock.summary.length > 0;
    const documentedNames = docBlock.params.map(param => param.name);
    const allParamsDocumented = parameterNames.every(name => documentedNames.includes(name));

    return hasSummary && allParamsDocumented;
}
```

### Acceptance commands

```
npm run code:check
node tools/code-quality/selftest.mjs
```

### Traps

- Only enrolled files are checked. Don't enroll the whole repo.
- Don't reformat files you don't touch.

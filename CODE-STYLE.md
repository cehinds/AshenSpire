# Code style

How every new or changed line of code looks (owner, 2026-11-26).
It covers the files a change touches; it is never a reason for a repo-wide reformat.
A full restructuring pass follows [docs/ai/CLEAN-CODE-PROMPT.md](docs/ai/CLEAN-CODE-PROMPT.md).

## Data-driven: the game is an engine that runs configuration

Every rule, number, list, table, threshold, chance and player-facing text lives in JSON or CSV
config, so the owner can change the game without reading code, and in time from Score Studio.

- **Code only implements:** it reads config and behaves the same for every entry.
- **Where values go:**
  - Tunables: `games/ashenspire/content/balance<Name>.json`, read as `balance.<name>` from
    `src/content/balance.js` (small shared scalars sit at the top level from `balanceCore.json`).
    Every number carries its own `$note`; strings and lists carry none.
  - Player-facing text: a row in `games/ashenspire/content/uiStrings.csv`, never a literal in code.
  - A Core game's own content: its pack under `games/ashenspire/packs/core/`.
- **Configured values must apply:** read `registries.balance.<name>` from the registries the caller
  holds; use the authored `balance.<name>` only when no registries are given. Bad values still fail
  loudly. An Advanced row that nothing reads is a bug.
- **Variants extend a base** and hold only their tweaks; a new option is a config edit, not new
  code.
- **Engine internals stay in code:** caches, internal record ids, and result codes callers check.
- **Every change:** move the values the touched code uses into config, and prove the output is
  unchanged before and after.
- **No blobs in JSON:** big text or data inside a JSON file goes in its own file, referenced.

## Layout

- **Indent:** 4 spaces.
- **Allman braces:** every `{` on its own line, and every block braced — never single-line `if (condition) statement;`.
- **One thing per line:** one declaration or statement per line.
- **Vertical lists:** a list of more than 2 items (arguments, properties, array elements) and every
  nested object goes one item per line, with trailing commas.
- **Scoped components:** each block, callback body or nested object on its own lines.
- **Ternaries:** the `?` and `:` parts each on their own line; a nested ternary indents one more
  level.
- **Line length:** 100 characters at most.
- **File order:** imports, constants, private helpers, exports, with a blank line between groups.

```js
/**
 * Picks the score class a card definition reads from.
 * @param {object} definition The card definition.
 * @param {object} scoreReference The class lists from the score config.
 * @returns {string} The class id.
 */
export function ReferenceClassId(definition, scoreReference)
{
    const definitionClass = definition?.class;

    if (scoreReference.classes.includes(definitionClass))
    {
        return definitionClass;
    }

    return isMagic(definition)
        ? scoreReference.magicClass
        : scoreReference.martialClass;
}
```

## Structure

- **Reading order:** a function reads top to bottom like a story; its steps are sections separated
  by blank lines.
- **Small pieces:** functions about 40 lines at most and 3 levels of nesting; split longer ones into
  named helpers. One concern per module.
- **When to extract:** extract a helper when the code is reused or the function passes about 40
  lines. Don't extract a one-use 5-line step just to name it.
- **Branching:** rule cases go in JSON tables that code looks up. No `switch` or `if / else if`
  chains over game cases.
- **State:** rules return new state and never mutate their input. Copying once inside a function
  and editing the local copy is fine.
- **Module shape:** a module exports one object that implements a JSDoc `@interface`
  (`Install`, `Commands`, `Queries`, ...).
- **Guard clauses:** return early instead of wrapping the body in if/else.
- **Explaining variables:** break long expressions and `?.` chains into named steps.
- **HTML as partials:** small named render helpers, not large `innerHTML` template strings.
- **Abstract the repeats:** near-identical methods, assignments or objects become one helper, base
  class or shared component.

## Names and values

- **Descriptive names:** never single letters or vague words like `data`, `item` or `tmp`.
  Use descriptive nouns for every variable so the code is easy to follow.
  PascalCase for public or exported names, camelCase for private ones.
- **No magic values:** ids, class names, storage keys, paths and status words become named constants
  or config; tuning numbers go to config.
- **Literal ratchet:** CI's core `literalRatchet` suite (`tests/registry.json`) caps each code and
  test file's literal count at its `tests/fixtures/*-literal-allowlist.json` entry.
  A new file may hold none; move values to JSON instead of raising a max.

## Comments and changelog

- **Few comments, at most 2 lines each,** saying why, not what. Names explain the code.
- **JSDoc on exported functions:** a summary line, one `@param` per parameter and `@returns`
  when it returns a value. One short line per tag.
- **One statement per line:** README text and comments stay short, one whole statement a line.
- **No wrapped clauses:** never carry a clause onto the next line.
- No history, dates, issue numbers or owner quotes, and no comments about code that no longer
  exists.
- **CHANGELOG receipts:** 2 short sentences at most.

## Scope and enforcement

- Clean up only the files the change touches.
- A style cleanup never changes behaviour; prove it with the same output before and after.
- The pinned dprint formatter in `tools/code-quality` applies the layout, with its own 4-space
  indent, to files enrolled in its `policy.json`.

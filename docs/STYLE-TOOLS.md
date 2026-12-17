# Code style tools (no AI needed)

The owner's code style is checked and mostly fixed by tools. Run these from the repo root.

## First time on a machine

```powershell
npm ci --prefix tools/code-quality --ignore-scripts
```

## Fix a file's style

```powershell
npm run format
```

- Formats every file listed in `tools/code-quality/policy.json`.
- Fixes for you: Allman braces, 4-space indent, line width 100, trailing commas,
  lists of more than 2 items one per line, nested objects spread out, ternaries split.

## Check style (what CI runs)

```powershell
npm run lint:code
```

- Prints `file:line: rule: message` for each problem, or `Checked style in N files`.
- `npm run code:check` runs this too, plus the naming and type checks.
- `npm run lint:style` is a different check: it is for CSS.

## What you fix by hand

| Rule | What to do |
| --- | --- |
| `functionLength` | Split the function into named helpers (about 40 lines max). |
| `nestingDepth` | Return early (guard clause) or move the inner block into a helper (3 levels max). |
| `nestedTernary` | Use an `if`, a lookup object, or a helper instead of a ternary in a condition. |
| `singleLetterName` | Rename to a word that says what it holds. |
| `exportCase` | Rename the exported function or class to PascalCase. |
| `lineLength` | Usually a long string or comment: split it. |

## Add a file to the check

1. Add its path to `styleEnrolled` in `tools/code-quality/policy.json`.
2. Run `npm run format`, then `npm run lint:code`.
3. Fix what is left by hand, or take the path out again.
4. Commit the formatting on its own (`[format-only]`), then the enrolment.

## Change a limit

Edit `tools/code-quality/style-rules.json`. Each rule has a `$note`, a limit and `enabled`.
Formatter options live in `tools/code-quality/formatting.json`.

Only enrolled files are checked, so nothing else can fail.

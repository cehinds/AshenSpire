# MG prompts

One prompt per story. Every prompt assumes [`_COMMON.md`](_COMMON.md) was read first.
`node tools/mg-next.mjs` prints the prompt path for the next slice; give that file to the session.
Until MG-F0.7 lands, take the stories in the table order (the epic's "Start here" order).
Prompts are written so a Haiku-level model can follow them: decided design, exact paths, numbered steps,
pseudocode in the house style, acceptance commands, and named traps. Where judgment is needed, the prompt says which model.

| Story | Title | Model | Sessions |
| --- | --- | --- | --- |
| [MG-F0.7](stories/MG-F0.7.md) | Session tooling | Sonnet (Haiku can do tasks .1 and .5) | 3–4 |
| [MG-F0.6](stories/MG-F0.6.md) | Code style update | Haiku | 1–2 |
| [MG-F0.4](stories/MG-F0.4.md) | Baseline inspection | Haiku for runs; Sonnet to write parity recordings | 3–5 |
| [MG-F0.1](stories/MG-F0.1.md) | Separation guard covers the real engine | Sonnet for the seam (task .1); Haiku for moving files (task .1b, one folder per session) | 4–6 |
| [MG-F0.3](stories/MG-F0.3.md) | Rules-purity lint | Haiku | 1–2 |
| [MG-F0.5](stories/MG-F0.5.md) | Switch infrastructure | Sonnet | 3–4 |
| [MG-F0.2](stories/MG-F0.2.md) | Authority ADRs | **Opus** (judgment), short session | 1 |
| [MG-F1.1](stories/MG-F1.1.md) | Generic state shape | **Sonnet** (schema design reviewed by Opus once) | 4–6 |
| [MG-F1.2](stories/MG-F1.2.md) | v1 compatibility through modules | Haiku (design decided) | 2–3 |
| [MG-F1.3](stories/MG-F1.3.md) | Generated counts | Haiku | 1 |
| [MG-F2.1](stories/MG-F2.1.md) | Primitive op set | Sonnet for the first 6 ops, Haiku for the rest (same pattern) | 3–4 |
| [MG-F2.2](stories/MG-F2.2.md) | Module-declared ops | Haiku (mechanical, 49 ops) | 4–6 (about 10 ops per session) |
| [MG-F3.1](stories/MG-F3.1.md) | Fixed-step tick | Sonnet | 2–3 |
| [MG-F4.1](stories/MG-F4.1.md) | Grid module | Haiku (fully specified) | 2–3 |
| [MG-F4.2](stories/MG-F4.2.md) | Transform and physics-lite modules | Haiku | 2 |
| [MG-F5.1](stories/MG-F5.1.md) | Input map as data | Sonnet (host part); Haiku (moving bindings) | 3 |
| [MG-F6.1](stories/MG-F6.1.md) | Scenes as data | Sonnet | 3 |
| [MG-F6.2](stories/MG-F6.2.md) | Thin web boot | Sonnet (grouping), Haiku (moves) | 6–10 |
| [MG-F7.1](stories/MG-F7.1.md) | Headless host | Sonnet | 2–3 |
| [MG-F7.2](stories/MG-F7.2.md) | Web host adapters | Sonnet | 4–6 |
| [MG-F7.3](stories/MG-F7.3.md) | Replay | Haiku | 1–2 |
| [MG-F7.4](stories/MG-F7.4.md) | Secure write paths | Sonnet | 2 |
| [MG-F8.1](stories/MG-F8.1.md) | Schema'd commands (contract v2) | Sonnet | 3–4 |
| [MG-F8.2](stories/MG-F8.2.md) | One registry, discoverable | Haiku | 1–2 |
| [MG-F8.3](stories/MG-F8.3.md) | Agent skill | Haiku | 1 |
| [MG-F9.1](stories/MG-F9.1.md) | Brick Break as pure data | Sonnet (first game; finds gaps) | 3–5 |
| [MG-F10.1](stories/MG-F10.1.md) | Agent-built Block Drop | **Sonnet or Opus** as the agent (the point is to prove an agent can do it) | 5–8 |
| [MG-F11.1](stories/MG-F11.1.md) | Studio panels from schemas | Sonnet | 5–8 |
| [MG-F11.2](stories/MG-F11.2.md) | Card editor becomes a module plugin | Sonnet (contract), Haiku (moves) | 6–10 |
| [MG-F11.3](stories/MG-F11.3.md) | Studio redundancy pass | Sonnet survey, Haiku replacements | 4–6 |
| [MG-F12.1](stories/MG-F12.1.md) | Port mechanics by usage | Haiku per batch, after Sonnet ports the first batch as the example | ~1 per 3–4 mechanics |
| [MG-F12.2](stories/MG-F12.2.md) | Remove hardcoded classes | Haiku | 1–2 per class |
| [MG-F12.3](stories/MG-F12.3.md) | Fold the framework | Sonnet | 3–4 |
| [MG-F13.1](stories/MG-F13.1.md) | One content home | Haiku | 3–4 |
| [MG-F13.2](stories/MG-F13.2.md) | Break layer cycles and monoliths | Sonnet for splits; Haiku for the guard | 6–10 |
| [MG-F13.3](stories/MG-F13.3.md) | Save v2 | Sonnet | 4–5 |
| [MG-F14.1](stories/MG-F14.1.md) | One UI authority (per ADR-002) | Sonnet for the first screen; Haiku per screen after | 1–3 per screen |
| [MG-F14.2](stories/MG-F14.2.md) | Remove dead weight | Haiku | 1 |
| [MG-F15.1](stories/MG-F15.1.md) | Contract and build versioning | Haiku | 2 |
| [MG-F15.2](stories/MG-F15.2.md) | Engine and game-authoring guides | Haiku | 1–2 |

# `combat-stats` module guide

Declares the pools and statuses a card-fighter entity carries, as v2 state components.

- `combat`: `hp`, `maxHp`, `block`, `poise`, `poiseMax`, `sp`, `spMax`, `mp`, `mpMax`.
- `statuses`: status id to integer stacks.

Missing pools read as 0. A cap (`poiseMax`, `spMax`, `mpMax`) that is absent means no cap.
The defaults are in `components.schema.json`; the module has no settings.

The v1 state fields map onto these components through `engine/runtime/adapters/v1Paths.json`,
so v1 states and saves keep working (MG-F1.2).

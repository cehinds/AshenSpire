# `zones` module guide

Declares the card zones as the v2 global `zones`: `draw`, `hand`, `discard` and `exhaust`,
each a list of card ids, front first.

Missing zones read as empty. The defaults are in `components.schema.json`; the module has no
settings.

The v1 state field `piles` maps onto `globals.zones` through
`engine/runtime/adapters/v1Paths.json`, so v1 states and saves keep working (MG-F1.2).

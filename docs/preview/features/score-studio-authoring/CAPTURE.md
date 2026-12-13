# Score Studio unified authoring

Captured in Chromium on 2026-12-13. The editor screenshots come from the Studio source tree. The separate standalone build exercises the game runtime.

- Feature source `4b83bc300d196780be98e8529d869a8ede123042` with Studio implemented at `d7b8dd7f10d`. The two subsequent commits touch only test selectors and the receipt.
- Comparison source `7031b7213b0824e18ea3ad92cfc9f1bc49027bd2` with the same local art assets.
- Standalone game 0.7.5.845 · source digest `513d9941d2` · [play](https://cehinds.github.io/AshenSpire/branches/feature/StudioUnifiedAuthoring/latest/) · [CI build](https://github.com/cehinds/AshenSpire/actions/runs/49160475988/artifacts/16696170141)
- Artifact SHA-256 `1f8f8ad25d8a9c483aa2836112b274913aa5bba8f74a589a43431010927fca5e`

| View | Before | After |
| --- | --- | --- |
| Desktop 1280 × 800 | [Workspace](desktop-before.png) | [Workspace](desktop.png) |
| Phone 390 × 844 | [Workspace](mobile-before.png) | [Inspector](mobile.png) |
| Wide 1920 × 1080 | | [Workspace](wide.png) |
| Tablet 768 × 1024 | | [Workspace](tablet.png) |

The browser sandbox compared desktop and phone with origin/dev. All 20 checks passed. Changes and Problems had separate hit areas. Ctrl+Alt+R opened a searchable review naming the save destination. No blocking dialog or console error appeared. The [workbench guide](../../../score-studio/WORKBENCH-GUIDE.md) describes the editing and save flows.

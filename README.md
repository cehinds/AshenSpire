# AshenSpire
<!-- feature-preview:start -->
## Feature preview — Score Studio

[Play this feature build](https://cehinds.github.io/AshenSpire/branches/feature/StudioUnifiedAuthoring/latest/) · [Download build 0.7.5.845](https://github.com/cehinds/AshenSpire/actions/runs/49160475988/artifacts/16696170141)

The game preview runs the engine with configurable world presets. The [Score Studio workbench](docs/score-studio/WORKBENCH-GUIDE.md) runs on the local editor server. These captures show its new task navigation, Inspector and scoring columns.

| Mobile | Desktop | Wide | Tablet |
| --- | --- | --- | --- |
| ![Score Studio mobile](docs/preview/features/score-studio-authoring/mobile.png) | ![Score Studio desktop](docs/preview/features/score-studio-authoring/desktop.png) | ![Score Studio wide](docs/preview/features/score-studio-authoring/wide.png) | ![Score Studio tablet](docs/preview/features/score-studio-authoring/tablet.png) |
<!-- feature-preview:end -->





















A browser roguelike: build a character, explore a seeded world, and fight with cards.

> **AI-made game.** The original game code, design, writing, artwork and music
> are created by AI under human direction. Third-party fonts and software are
> exceptions; some asset records still need confirmation. [AI acknowledgement and credits](#legal-and-credits).

[Play](#play-and-download) · [Screenshots](#screenshots) · [Features](#features) · [Guides](#guides)

## Play and download

Choose **Test** for the latest promoted game. Badges show the full **published**
build number and link to its history. Play and HTML follow that channel's latest build.

<!-- readme-sync:channels -->
**Test** — promoted · [Play Test](https://cehinds.github.io/AshenSpire/test/latest/) · [HTML (offline, desktop, ~140 MB)](https://cehinds.github.io/AshenSpire/test/latest/download/AshenSpire.html)

[![Test build](https://cehinds.github.io/AshenSpire/test/latest/build.svg)](https://cehinds.github.io/AshenSpire/test/)

Dev — integration · [Play Dev](https://cehinds.github.io/AshenSpire/dev/latest/) · [HTML (offline, desktop, ~140 MB)](https://cehinds.github.io/AshenSpire/dev/latest/download/AshenSpire.html)

[![Dev build](https://cehinds.github.io/AshenSpire/dev/latest/build.svg)](https://cehinds.github.io/AshenSpire/dev/)

Release — candidate · [Play Release](https://cehinds.github.io/AshenSpire/release/latest/) · [HTML (offline, desktop, ~140 MB)](https://cehinds.github.io/AshenSpire/release/latest/download/AshenSpire.html)

[![Release build](https://cehinds.github.io/AshenSpire/release/latest/build.svg)](https://cehinds.github.io/AshenSpire/release/)

Main — earlier stable · [Play Main](https://cehinds.github.io/AshenSpire/main/latest/) · [HTML (offline, desktop, ~140 MB)](https://cehinds.github.io/AshenSpire/main/latest/download/AshenSpire.html)

[![Main build](https://cehinds.github.io/AshenSpire/main/latest/build.svg)](https://cehinds.github.io/AshenSpire/main/)
<!-- /readme-sync:channels -->

**Windows:** [Release installer / build chooser](https://github.com/cehinds/AshenSpire/releases/download/installer-release/AshenSpire-Setup.exe)
· [Installer build number](https://github.com/cehinds/AshenSpire/releases/tag/installer-release)
· [Installation guide](desktop/windows/README.md).
The chooser identifies the selected game build; its installer can be newer than the hosted Test badge.

**Score Studio** (card and balance editor): [Use online (dev)](https://cehinds.github.io/AshenSpire/dev/score-studio/) · [Windows installer (dev)](https://github.com/cehinds/AshenSpire/releases/download/studio-dev/ScoreStudio-Setup.exe) · [Installer build](https://github.com/cehinds/AshenSpire/releases/tag/studio-dev)

**Feature branches:** every `feature/*`, `fix/*` or `chore/*` branch with an open pull request into `dev`, named with ASCII letters, digits, `.`, `_`, `-` and `/` only, has a build at `https://cehinds.github.io/AshenSpire/branches/<branch>/latest/`, which plays in a sandbox and does not keep progress (open ones are listed on [All builds](https://cehinds.github.io/AshenSpire/)); the pull request links it.

[All builds](https://cehinds.github.io/AshenSpire/) · [ZIP artifacts](https://github.com/cehinds/AshenSpire/actions/workflows/dev-preview.yml) · [Changelog](CHANGELOG.md).
**How fresh:** the site is rebuilt from git history and republished after each `dev` build stamp
(about every 10 to 40 minutes while work lands) and after each push to `release`. A push to `test` or
`main` does not publish by itself; its newest build appears at the next publication, and the
owner can publish on demand. Each channel's `latest/` page shows the stamp it serves; if it
is behind, check the [pages-builds runs](https://github.com/cehinds/AshenSpire/actions/workflows/pages-builds.yml)
for a red `deploy` job. Publication can lag source changes. For ZIPs, open a successful run and download its named build artifact.

## Screenshots

Latest published Release candidate **0.7.3.232**, captured 2026-11-18 UTC.
[Play this exact build](https://cehinds.github.io/AshenSpire/release/232/) · [Capture details](docs/preview/releases/0.7.3.232/README.md).
Captures use the actual published Release and its native showcase states.
Dev/Test can contain newer features. Select an image to view its full size.

| Create a character | Explore a route |
| --- | --- |
| ![Release 0.7.3.232 creation with two class choices, one locked](docs/preview/releases/0.7.3.232/creation.png) | ![Release 0.7.3.232 map with a posed five-step route and encounter nodes](docs/preview/releases/0.7.3.232/map.png) |
| **Fight with cards** | **Visit shops and improve equipment** |
| ![Release 0.7.3.232 combat with enemy intentions and cards in hand](docs/preview/releases/0.7.3.232/combat.png) | ![Release 0.7.3.232 configured shop armament offers, costs and categories](docs/preview/releases/0.7.3.232/shop.png) |

<details>
<summary>Title screen</summary>

![Release 0.7.3.232 native title showcase](docs/preview/releases/0.7.3.232/title.png)

</details>

<details>
<summary>Phone combat — 390 × 844</summary>

![Release 0.7.3.232 phone combat with enemy intentions, cards and turn controls](docs/preview/releases/0.7.3.232/combat-phone.png)

</details>

## Features

Checked items are implemented; build channels and older saves can differ.

- [x] Four classes: Reaver, Rogue, Starseer, Herald
- [x] Seeded exploration, encounters, shops and bosses
- [x] Card combat with enemy intentions, equipment and statuses
- [x] Deck building, skill training, attributes and rewards
- [x] Saved runs, offline play and phone layouts
- [x] Perspective-grid ("alternative") appearance only; the optional Classic appearance was removed (owner, 2026-11-03)
- [ ] Complete 1.0 release acceptance — [remaining work](docs/FINISH.md)

## Guides

[Getting started and project links](docs/PROJECT-GUIDE.md) · [Contributing](CONTRIBUTING.md)
· [Game rules](SPEC.md) · [Development](DEVELOPER.md) · [Editing game content](docs/MANUAL-EDITING.md) · [Code map: where to change what](docs/CODE-MAP.md) · [Credits](CREDITS.md).

[Reusable prompt for layered environment art](docs/design/reusable-environment-prompt.md)

Draft environment art: [251 sources across eleven batches](https://github.com/cehinds/AshenSpire-art/blob/54a0a2374d138af7b51da985b6e1055d0d87bacb/art/map-battlefield-drafts/README.md), including [28 close-location scenes](https://github.com/cehinds/AshenSpire-art/blob/54a0a2374d138af7b51da985b6e1055d0d87bacb/art/map-battlefield-drafts/batch-10-location-streets/modules/index.json) and [12 Crownfall intro-map art candidates](https://github.com/cehinds/AshenSpire-art/blob/54a0a2374d138af7b51da985b6e1055d0d87bacb/art/map-battlefield-drafts/batch-10-location-streets/modules/intro-map.json).

## Legal and credits

**“Ashen Spire was built by AI under human direction.”** Anthropic Claude and
OpenAI ChatGPT/Codex created the original game work under the owner's direction.
The [full AI acknowledgement](src/content/aiDisclosure.js) describes code,
writing, generated art and synthesized music. No AI model runs while you play.

**Not AI-made by this project:** bundled fonts are third-party work under
[SIL OFL 1.1](asset-data/fonts/OFL.txt); system emoji come from your OS/browser;
Electron and its dependencies have their own licences. The project's
[MIT code licence](LICENSE) does not replace those licences.

**Rights review remains open:** [CREDITS.md](CREDITS.md#ai-authorship-and-third-party-exceptions)
identifies unrecorded flask/landmark sources and incomplete sprite/map rights.
AI authorship is not a guarantee that every asset's provenance or licence is cleared.
No FromSoftware assets or affiliation are claimed.

### Third-party libraries (Score Studio only)

Score Studio, the authoring tool, bundles these MIT-licensed libraries under
[tools/score-studio/vendor](tools/score-studio/vendor/README.md). The game does not use them.

| Library | Author | Licence | Version | Used for |
| --- | --- | --- | --- | --- |
| [Floating UI](https://github.com/floating-ui/floating-ui) | Floating UI contributors | MIT | DOM 1.7.4 | Position and update Studio menus and dropdowns |
| [Moveable](https://github.com/daybrush/moveable) | Daybrush | MIT | 0.53.0 | Drag, resize, snap guides and bounds handles on card face parts |
| [Selecto](https://github.com/daybrush/selecto) | Daybrush | MIT | 1.26.3 | Marquee and Shift or Ctrl selection of card face parts |
| [SortableJS](https://github.com/SortableJS/Sortable) | All contributors to Sortable | MIT | 1.15.7 | Drag-reorder of the Layers panel |

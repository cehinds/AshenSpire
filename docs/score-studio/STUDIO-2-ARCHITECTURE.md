# Score Studio 2.0 architecture and core pseudocode

**Design draft for AshenSpire** · Every editor and engine system has configurable behavior and a replaceable implementation. A designer can choose a preset, change a rule, preview the impact and undo the change. A programmer can register a new implementation behind the same interface when the existing options run out.

The first working example is a card called Dawn Bulwark. The final test is to turn the dark fantasy game into a high fantasy variant entirely through Studio, then switch back without losing either version. The JSON and TypeScript-style pseudocode below describe the proposed design.

## Implementation guide

Start with [the workbench guide](WORKBENCH-GUIDE.md) to edit the existing game. The Workspace bar, search, layouts, Inspector, Project systems, Rule Lab, World styles and recovery tools run inside Score Studio. The [provider guide](PROVIDERS.md) explains how to register trusted commands and change settings. [Game Workshop](GAME-WORKSHOP.md) runs modular examples in separate projects.

The diagrams below describe the target architecture. The editor retains existing adapters and persistence for compatibility. The [coverage map](COVERAGE.md) tracks which sources have structured editing and links each configuration to its backing files. All settings provides the general editor. Dedicated editors add previews, domain guidance and shortcuts. A tested card workflow or an exported Workshop game does not establish complete engine coverage.

# 1 Architecture and ownership

Keep Studio in one application with independent modules. The game and Studio share the definitions, validators, scoring and simulation code. The game can run without the editor, and the editor can inspect a project without launching a game.

```mermaid
flowchart TD
  A["Gallery · Inspector · Graph · Code"] --> B["Selection and commands"]
  B --> C["Draft documents and history"]
  C --> D["Resolve profiles and validate"]
  P["Project definitions and extensions"] --> D
  D --> E["Compile a versioned snapshot"]
  E --> F["Preview and simulation"]
  E --> G["Standalone game"]
  F --> H["Scores, diagnostics and trace"]
  H --> A
```

| Module | Owns | Boundary |
|---|---|---|
| Studio | Workspace, documents, selections and editing | Requests changes through commands |
| Shared framework | Schemas, registries, references and compilation | Accepts data and returns typed results |
| Game project | Mechanics, content, themes and defaults | Stores versioned definitions with stable IDs |
| Runtime | Sessions, actions, events and rendering | Consumes a compiled snapshot |
| Adapters | Existing AshenSpire files, save API and engine | Translate between existing formats and shared contracts |

```text
studio/
  core/          commands, documents, history, selection
  design-system/ controls, forms, menus, surfaces, tokens
  workspace/     docking, navigation, saved layouts
  editors/       cards, characters, rules, scoring, worlds
framework/
  contracts/     schemas, capabilities, migrations
  content/       references, inheritance, compiler
engine/
  runtime/       sessions, actions, deterministic simulation
  presentation/  assets, themes, rendering
games/ashenspire/
  project.json
  profiles/      editor, engine, scoring, themes
  definitions/   objects, components, templates, rules
  assets/
  extensions/
adapters/ashenspire/
tests/
```

These are ownership boundaries. Existing files can stay in place while adapters make each workflow available to the new editor.

# 2 Configurable systems

**Project Settings → Systems** lists every active implementation, its version, its settings, who supplied it and what depends on it. Each row offers Configure, Compare, Test and Restore. A change to a shared system opens an impact preview before it becomes the project default.

| System | What a designer can change | Replaceable implementation |
|---|---|---|
| Arithmetic | Precision, rounding, overflow and division by zero | Numeric operations library |
| Expressions | Available functions, operators, variables and evaluation limits | Parser and evaluator |
| Resource changes | Costs, caps, regeneration, debt and overflow rules | Resource transaction handler |
| Property rendering | Controls, grouping, visibility, columns and bindings | Control factory and renderer |
| Validation | Constraints, severity, timing and suggested fixes | Validator pipeline |
| Asset loading | Sources, fallback order, cache policy and quality tiers | Asset resolver and loader |
| Theme resolution | Token sets, inheritance order, scope and fallback | Theme resolver |
| Undo and redo | Grouping, retention, checkpoints and storage | History strategy |
| Combat execution | Phases, turn order, event priority and timing | Scheduler and action executor |
| Modals and panels | Surface type, action order, size, docking and dismissal | Surface host and interaction policy |

Damage formulas, resource definitions, costs, field order, limits, asset assignments, colors, fonts, object types, encounters and dialog text are editable project or workspace data. Each definition has a schema and can inherit from a named preset.

## Choosing the level of customization

```mermaid
flowchart TD
  A["Change a behavior"] --> B{"Existing setting?"}
  B -->|Yes| C["Edit a value or preset"]
  B -->|No| D{"Can existing operations express it?"}
  D -->|Yes| E["Compose a rule or graph"]
  D -->|No| F["Register a versioned provider"]
  C --> G["Validate and preview"]
  E --> G
  F --> G
  G --> H["Apply or discard"]
```

Configuration chooses which implementation runs and supplies its settings. A new algorithm still needs executable code. The host checks compatibility and permissions before loading it. Opening project data alone cannot install or authorize executable extensions.

## Project profile example

```json
{
  "id": "ashenspire",
  "schemaVersion": 2,
  "features": [
    "cards",
    "resources",
    "encounters",
    "worldMap"
  ],
  "profiles": {
    "engine": "classic",
    "editor": "content",
    "scoring": "standard",
    "theme": "daybreak"
  },
  "systems": {
    "arithmetic": {
      "use": "decimal@1",
      "options": {
        "precision": 4,
        "rounding": "halfEven"
      }
    },
    "expressions": {
      "use": "typedGraph@1",
      "options": {
        "maxSteps": 5000
      }
    },
    "resources": {
      "use": "bounded@1",
      "options": {
        "overflow": "clamp"
      }
    },
    "properties": {
      "use": "schemaForm@2",
      "options": {
        "layout": "cardInspector"
      }
    },
    "validation": {
      "use": "pipeline@1",
      "options": {
        "rules": "projectChecks"
      }
    },
    "assets": {
      "use": "orderedSources@1",
      "options": {
        "sources": [
          "project",
          "common"
        ]
      }
    },
    "themes": {
      "use": "cascade@1",
      "options": {
        "order": [
          "object",
          "encounter",
          "region",
          "theme",
          "base"
        ]
      }
    },
    "history": {
      "use": "patches@1",
      "options": {
        "limit": 250,
        "mergeTypingMs": 500
      }
    },
    "combat": {
      "use": "phaseGraph@1",
      "options": {
        "graph": "classicTurns"
      }
    },
    "surfaces": {
      "use": "dockable@1",
      "options": {
        "rules": "surfaceDefaults"
      }
    }
  }
}
```

Save the exact provider versions and content hashes used for a build. A missing provider produces a diagnostic with its ID and affected objects. Studio can open the project for repair while it blocks an incompatible build.

# 3 Application core and extensions

At startup, resolve the chosen services once. Give individual editors small interfaces for the actions they need. The same interfaces accept test doubles.

```typescript
interface Provider<T> {
  id: string
  version: Version
  options: Schema
  create(settings: ValidatedOptions, deps: Dependencies): T
}

function resolve<T>(registry: Registry, slot: Contract<T>, choice: Choice): T {
  const provider = registry.require(slot, choice.use)
  const options = provider.options.parse(choice.options)
  const deps = resolveDeclaredDependencies(provider)
  return provider.create(options, deps)
}

async function openStudio(projectPath: Path) {
  const manifest = await projects.readManifest(projectPath)
  const registry = await loadApprovedProviders(manifest)
  const plan = registry.checkVersionsAndOrder(manifest.systems)
  const services = plan.instantiate()
  const project = await projects.openDraft(manifest, services)
  return workspace.restore(project, services.editorContext())
}
```

Reject duplicate IDs, incompatible contracts and dependency cycles before activation. Stage a replacement in an isolated preview. Keep the previous working profile available until the replacement passes its checks.

## Example extension

```typescript
function activateRunes(api: ExtensionContext) {
  return api.registerTogether([
    api.schemas.define(runeSchema),
    api.controls.define(runeSlotPicker),
    api.operations.define(applyRune),
    api.scoring.define(runeContribution),
    api.commands.define(createRune),
    api.panels.define(runeLibrary)
  ])
}
```

Registration returns a handle that releases all contributions together. Before disabling an extension, show every object that would lose a required type or operation. Preserve unknown fields during migration.

# 4 Objects and generated editors

Give every object a stable ID, type, schema version and optional template. Compose it from reusable components such as identity, resources, tags, effects, triggers, statistics, AI and appearance. A card and an encounter can then use the same effect editor.

```json
{
  "id": "card.dawnBulwark",
  "type": "card",
  "version": 1,
  "name": "Dawn Bulwark",
  "template": "template.defensiveSpell",
  "tags": [
    "divine",
    "defensive"
  ],
  "components": {
    "identity": {
      "class": "herald",
      "rarity": "rare"
    },
    "resources": {
      "sp": 1,
      "mp": 2
    },
    "effects": {
      "entries": [
        {
          "operation": "gainBlock",
          "amount": 9
        },
        {
          "operation": "drawCards",
          "amount": 1
        }
      ]
    },
    "appearance": {
      "art": "art.dawnBulwark",
      "frame": "frame.divine"
    }
  }
}
```

## One definition per property

The property definition supplies the field label, constraints, control, help and scoring reference. The Inspector, table view, bulk editor, filters and code completion read the same schema.

```json
{
  "id": "sp",
  "path": "components.resources.sp",
  "label": "Stamina cost",
  "description": "Stamina spent to play this card.",
  "type": "integer",
  "defaultValue": 0,
  "validation": {
    "minimum": 0,
    "maximum": 99
  },
  "editor": {
    "control": "numberStepper",
    "group": "resources",
    "order": 10,
    "allowFormula": true,
    "allowOverride": true
  },
  "scoring": {
    "rule": "costs.sp"
  }
}
```

```typescript
function renderField(field: Field, binding: Binding, ctx: EditorContext) {
  const control = ctx.controls.resolve(field.editor.control)
  const value = binding.readWithSource()
  return PropertyRow({
    label: field.label,
    help: field.description,
    source: value.source,
    validation: ctx.validation.check(field, value.current),
    score: ctx.scoring.explain(binding.objectId, field.path),
    control: control.render({
      value: value.current,
      constraints: field.validation,
      onChange: next => ctx.commands.execute(binding.set(next))
    }),
    onReset: () => ctx.commands.execute(binding.clearOverride())
  })
}
```

**Test the abstraction with Focus.** Create a Focus resource in Studio. Give it a range of 0 to 10, select a stepper, define its cost rule and register its sources and sinks. Verify it appears in the Inspector, filters, formulas, simulation and code completion without a new Focus-specific editor.

# 5 Workspace and customization

```text
Project   File   Edit   View   Tools   Search     Save   Play
┌─────────────┬──────────────────────────┬───────────────────┐
│ Explorer    │ Gallery   Design   Code  │ Inspector         │
│             │                          │ Dawn Bulwark      │
│ Characters  │                          │                   │
│ Cards       │      Live preview        │ General           │
│ Equipment   │                          │ Resources         │
│ Encounters  │                          │ Effects           │
│ World       │                          │ Appearance        │
│ Assets      ├──────────────────────────┤ Advanced          │
│ Rules       │ Problems  Trace  Changes │ Score breakdown   │
└─────────────┴──────────────────────────┴───────────────────┘
Saved      Project health      Active profile      Build
```

Offer saved layouts for content, design, balance, rules, playtesting and programming. Allow docking, floating, splitting, pinning and resetting each panel. A workspace switch keeps open documents and drafts intact.

| Owner | Settings | Where they travel |
|---|---|---|
| Project | Game behavior, scoring, themes and shared editor defaults | With the project |
| User | Shortcuts, contrast, density, fonts, scale and toolbar | Across personal workspaces |
| Workspace | Docking, visible panels, field order and groups | With a named layout |
| Panel | Columns, sorting, filters and pinned target | With that panel instance |
| Session | Temporary overrides and selection | Current session |

Resolve personal UI settings from the most specific override back to application defaults. Show the winning source next to each value. Preserve explicit zero, false and empty values. Only an absent key inherits. Personal preferences never change the gameplay snapshot.

```json
{
  "id": "cardInspector",
  "objectType": "card",
  "groups": [
    {
      "id": "general",
      "label": "General",
      "columns": 2,
      "fields": [
        "name",
        "components.identity.class",
        "components.identity.rarity"
      ]
    },
    {
      "id": "resources",
      "label": "Resources",
      "columns": 1,
      "fields": [
        "components.resources.sp",
        "components.resources.mp"
      ]
    },
    {
      "id": "effects",
      "label": "Effects",
      "component": "effectListEditor"
    }
  ]
}
```

In Customize Inspector, drag groups and fields, hide advanced fields, choose column counts, add a computed value or restore a group. A component gallery shows controls at multiple densities and widths with keyboard focus, disabled, invalid, loading and empty states.

## Selection and navigation

```mermaid
flowchart LR
  A["Gallery or Explorer"] --> S["Selection service"]
  B["Search or history"] --> S
  S --> I["Inspector"]
  S --> P["Preview and Layers"]
  S --> C["Code and scoring"]
  S --> R["References"]
```

Keep the selected ID, open document, multi-selection, pinned panel target, hover preview and editing scope distinct. Single-click selects. Double-click opens. Edit reveals the requested object in Properties. If a pin prevents that, reveal the object in an unpinned Inspector or explicitly retarget the pin and show feedback. Make that policy configurable.

Tag asynchronous preview requests with the document revision and object ID. Discard late results when either changes. Only the active docked tab occupies space or receives keyboard focus. Its measured height must keep the following section clear.

# 6 Modals and reusable surfaces

Choose the lightest interaction that keeps the relevant context visible. Let the user promote a picker to a permanent panel while keeping its filters, selection and draft.

| Task | Default surface | Alternative |
|---|---|---|
| Rename or adjust a number | Inline field | Inspector row |
| Pick rarity, tag or color | Popover | Expanded group |
| Browse art | Drawer | Docked library or floating window |
| Edit a formula | Expandable field | Full document |
| Design or compare objects | Workspace tab | Split view |
| Review a destructive operation or conflict | Focused dialog | Dedicated comparison view with explicit confirmation |

```json
{
  "id": "assetPicker",
  "title": "Select artwork",
  "component": "assetBrowser",
  "presentation": "drawer",
  "allowedSurfaces": [
    "drawer",
    "panel",
    "modal",
    "document"
  ],
  "preferredSize": {
    "width": 640,
    "height": 720
  },
  "minimumSize": {
    "width": 360,
    "height": 400
  },
  "resizable": true,
  "dockable": true,
  "closePolicy": "confirmUnsaved",
  "actions": [
    {
      "command": "asset.select",
      "label": "Select artwork",
      "variant": "primary"
    },
    {
      "command": "surface.cancel",
      "label": "Cancel",
      "variant": "secondary"
    }
  ]
}
```

```typescript
async function pickArtwork(binding: Binding, ctx: EditorContext) {
  const choice = await ctx.surfaces.open<AssetId>("assetPicker", {
    current: binding.read(),
    acceptedTypes: binding.schema.acceptedTypes
  })
  if (choice.status === "accepted") {
    await ctx.commands.execute(binding.set(choice.value))
  }
}
```

The picker returns a selection. Only the command changes the document. The host handles viewport limits, resizing, focus restoration, keyboard navigation and unsaved work. Escape and the close button use the same dismissal policy. A narrow viewport can open the same picker full-screen.

# 7 Commands and document lifecycle

Toolbar buttons, shortcuts, scripts, visual controls and bulk operations submit the same commands. A transaction owns draft changes and their inverse. The history provider controls retention, checkpoints and grouping.

```mermaid
sequenceDiagram
  participant E as Editor
  participant C as Commands
  participant D as Document
  participant V as Validation
  E->>C: Set property at revision r
  C->>D: Start isolated transaction
  C->>V: Check proposed draft
  alt Blocking error or stale revision
    C->>D: Discard transaction
    C-->>E: Show issue and suggested action
  else Accepted
    C->>D: Commit changes and history atomically
    D-->>E: Publish changed paths and new revision
  end
```

```typescript
async function execute(command: Command, ctx: CommandContext) {
  const tx = ctx.documents.begin(command.expectedRevision)
  try {
    command.checkPermissions(ctx)
    command.apply(tx)
    const issues = await ctx.validation.checkDraft(tx.snapshot())
    if (issues.blockCommit) return invalid(issues)
    const change = await tx.commitWithHistory(ctx.history, command.label)
    ctx.events.publishSafely(documentChanged(change))
    return success(change, issues)
  } finally {
    tx.rollbackIfOpen()
  }
}
```

Group a bulk edit into one undo step. Preview every affected object and reject the entire batch if the selected policy requires atomic edits. Let invalid text remain visible in its input buffer so the user can repair it without corrupting the document.

| Action | Effect |
|---|---|
| Preview | Compile an isolated draft snapshot |
| Apply | Accept the current operation into the draft |
| Undo or Redo | Move through committed draft transactions |
| Reset | Clear a specific override and show its inherited value |
| Revert | Return a document to the saved revision |
| Save | Check the source revision, persist through Studio and verify by reading it back |
| Build | Produce a versioned runtime package |
| Publish | Distribute an explicitly approved build |

Track source save and runtime rebuild separately. If a save succeeds and the build fails, show “Saved · Build failed” with a retry action and keep the last good preview labeled with its revision. Preserve recovery drafts and offer a diff when someone else changes the file.

# 8 Game engine integration

Use an adapter around the existing AshenSpire runtime. Studio requests immutable snapshots, seeded sessions and traces through a small contract. The standalone game loads the same compiled content used for the preview.

```typescript
interface GameEngine {
  load(content: RuntimePackage): LoadedGame
}

interface LoadedGame {
  createSession(options: SessionOptions): Session
  execute(session: Session, action: GameAction): ExecutionResult
  simulate(scenario: SeededScenario): SimulationResult
  inspect(session: Session): Readonly<GameSnapshot>
}

function compile(project: Draft, env: BuildEnvironment): RuntimePackage {
  const resolved = env.templates.resolveAndCheckCycles(project)
  const linked = env.references.link(resolved)
  env.validation.checkBuild(linked).throwIfBlocking()
  const payload = {
    objects: env.objects.compile(linked),
    rules: env.rules.compile(linked),
    scoring: env.scoring.compile(linked),
    theme: env.themes.compile(linked),
    assets: env.assets.manifest(linked),
    providers: env.runtimeProviders.lockVersions()
  }
  return { ...payload, hash: canonicalHash(payload) }
}
```

Compile runtime providers and assets for the target platform. Exclude editor-only panels and personal settings. Record the seed, input sequence, provider versions and content hash with each simulation so a discrepancy can be replayed.

## One rule in three editors

Guided forms, visual graphs and structured code share a typed rule tree. Unsupported custom operations remain intact as labeled extension nodes. Validate a code draft before replacing the active tree.

```mermaid
flowchart LR
  E["Damage received"] --> Q{"Health below 50%?"}
  Q -->|Yes| B["Gain 10 Block"]
  B --> D["Draw 1 card"]
  D --> X["Complete"]
  Q -->|No| X
```

```json
{
  "event": "damageReceived",
  "conditions": [
    {
      "property": "self.healthFraction",
      "operator": "lessThan",
      "value": 0.5
    }
  ],
  "actions": [
    {
      "operation": "gainBlock",
      "amount": 10
    },
    {
      "operation": "drawCards",
      "amount": 1
    }
  ]
}
```

At 42% health, the trace should show the condition passing, Block increasing by 10 and the draw request. At exactly 50%, it should identify the failed comparison and skip both actions. Use the runtime to determine the actual draw result, including an empty deck or full hand.

## Reusable gameplay operations

```typescript
function runOperation(step: Step, ctx: ExecutionContext) {
  const operation = ctx.operations.require(step.operation)
  const values = ctx.expressions.evaluate(step.parameters, ctx.scope)
  const args = operation.schema.parse(values)
  return operation.execute(args, ctx)
}

function modifyResource(args: ResourceChange, ctx: ExecutionContext) {
  const target = ctx.targets.resolve(args.target)
  const rules = ctx.resources.definition(args.resource)
  return ctx.resources.apply(target, rules, args.amount)
}
```

The compiler translates forms like “Gain 10 Block” into typed runtime steps. The resource provider applies caps and overflow policies. A configurable expression provider evaluates formulas against declared variables within a step budget. Custom executable logic goes through the extension contract.

# 9 Scoring and diagnostic feedback

The scoring service returns one contribution tree. Gallery totals, Inspector chips, breakdowns, comparison tools and simulation reports consume that result. Show per-unit weight and final contribution separately.

| Dawn Bulwark example | Calculation | Contribution |
|---|---|---:|
| Block | 9 × +1 | +9 |
| Draw | 1 × +5 | +5 |
| Stamina | 1 × −5 | −5 |
| Mana | 2 × −15 | −30 |
| Rare | Rarity adjustment | −20 |
| Effect count | Configured adjustment | +5 |
| **Combat Power** | **14 − 35 − 20 + 5** | **−36** |

The AshenSpire adapter translates a stored positive discount of 20 into a signed contribution of −20 and reverses that conversion on save. Apply the conversion exactly once. Label multipliers with × and absolute assignments with =.

```typescript
function score(object: GameObject, ctx: ScoreContext): ScoreResult {
  const parts = ctx.rules.applicableTo(object).map(rule => {
    const input = ctx.properties.read(object, rule.source)
    const operation = ctx.operations.require(rule.operation)
    const result = operation.evaluate(input, rule, ctx.arithmetic)
    return {
      ruleId: rule.id, source: rule.source, input,
      contribution: result.value, trace: result.trace
    }
  })
  return ctx.aggregation.combine(parts, ctx.rounding)
}
```

Selecting a contribution opens its formula, inputs, source, scope and affected objects. Changing the global SP weight from −5 to −7 changes this example from −36 to −38. Show the dependency list, rank changes and new warnings before applying it.

Each diagnostic includes severity, object ID, property path, message, related objects and suggested commands. Clicking a diagnostic reveals the precise field. A suggested fix previews its changes and uses the same undo pipeline as a manual edit.

# 10 World design and themes

World Designer groups identity and terminology, palette and typography, environments, object artwork, interface layouts, audio, lighting and transitions. Each screen shows its effective values, inherited sources and local overrides.

```mermaid
flowchart TD
  O["Object override"] --> E["Encounter"]
  E --> R["Region"]
  R --> T["Active world profile"]
  T --> B["Base game"]
  B --> M["Missing asset diagnostic"]
```

This is the example profile’s lookup order. Drag a source to change its priority, insert a location scope or choose another resolver. Detect inheritance cycles and show an explanation for each winning value.

```json
{
  "id": "daybreak",
  "name": "High Fantasy · Daybreak",
  "inherits": "baseFantasy",
  "colors": {
    "surface.primary": "#193650",
    "text.primary": "#FFF4D6",
    "accent.primary": "#F6CD79",
    "accent.magic": "#8AEFEA"
  },
  "assets": {
    "scene.title": "environment.castleGrounds",
    "scene.combat": "environment.sunlitForest",
    "scene.merchant": "environment.royalMarket",
    "frame.card.rare": "frame.celestialGold"
  },
  "effects": {
    "ambient": "particles.goldenMotes"
  },
  "terminology": {
    "world.subtitle": "The Starbound Realms"
  }
}
```

The asset IDs above illustrate semantic roles. Resolve each against the project catalog and report missing art before saving a release build. A profile switch selects existing assets. Creating new paintings, animations or music remains a separate production task.

## High fantasy acceptance run

Duplicate the dark fantasy profile. Select its base, map art roles, change terminology and tune typography and contrast. Inspect the actual title, character creation, map, combat, reward, merchant, rest, event and ending screens at desktop and narrow widths. Save through Studio, reload the game, then switch back to the original profile. Compare seeded gameplay results across both profiles to catch accidental changes to mechanics.

# 11 Delivery and acceptance

Build one complete workflow early. Use the existing Studio alongside the replacement until the new workflow passes the same project round trip.

| Stage | Deliverable | Acceptance test |
|---|---|---|
| 1 Foundations | Registry, schemas, commands, selection, history and surfaces | Swap a provider and restore its prior profile without editing the host |
| 2 First editor | Explorer, Gallery, Inspector, card preview and score | Create, style, score, add to a deck, simulate, save and reload a card |
| 3 More content | Characters, enemies, gear, encounters and maps | Reuse controls and effect editors across object types |
| 4 Rules | Guided editor, graph, code and trace | Round-trip a rule across all views and reproduce its outcome |
| 5 World Designer | Complete presentation profiles | Run the high fantasy acceptance test and restore the original |
| 6 Release checks | Migrations, diagnostics, performance and recovery | Reopen an older project, rebuild and compare runtime results |

## Regression checks for the first editor
- Dock Effects and Score parts together. Switch between them at different widths. Check that Tags remains clear and keyboard focus stays in the visible panel.
- Pin one card, choose Edit on another, then switch rapidly. Verify the header, properties, artwork, layers and score all match the requested card.
- Change a rarity adjustment through the Inspector, reset it, save and reopen. Verify the signed value and actual engine score agree.
- Cancel an asset picker after docking it. Confirm the original artwork remains unchanged and keyboard focus returns to its source.
- Edit several objects together. Verify one undo restores every affected field.
- Simulate a stale save, missing provider, invalid expression and failed rebuild. Verify each error identifies the affected object and offers a recovery path.

**Development rule.** Try to build each new game feature through Studio first. When a capability is missing, extend the reusable editor or engine contract, add a regression test, then complete the feature through the same authoring workflow available to the developer.

## Implementation priorities

| Priority | Scope | Acceptance |
|---|---|---|
| P0 | Domain contracts, schema and provider registry, commands and transactions, selection and documents, shared controls and surface lifecycle | Validate a replacement provider, edit through a common command, undo it and retain the active document. |
| P1 | Configurable workspaces and docking, universal Inspector, AshenSpire adapters and scoring | Complete the first card workflow with matching preview and engine totals. |
| P2 | Visual programming, themes and world design, extension API, simulation and debugging | Round-trip a rule, replay its trace, switch world profiles and verify unchanged gameplay. |

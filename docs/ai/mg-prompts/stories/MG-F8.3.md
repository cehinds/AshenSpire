# MG-F8.3 Agent skill

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 A fresh agent session, given only the skill, lists the commands, runs a script headless and replays it, with no browser.
- AC2 `studio-edit` sends agents to commands first and to the UI only for visual checks.

Model: Haiku. Sessions: 1. Switch: none.

### Steps

1. Create `.claude/skills/engine-command/SKILL.md` (≤ 80 lines):
   - When to use: any change to game content or game state; building a new game.
   - How: `npm run game -- run <game> <script>`, `system.listCommands`, `system.describe`, writing a script,
     replaying, `--confirm` for unsafe commands.
   - One short worked example: list commands → describe one → run a 3-step script → read the hash.
2. In `studio-edit/SKILL.md` and `studio-extend/SKILL.md`, add a first section: "Use engine-command first;
   use the Studio UI only to check visuals."
3. Test by hand: a fresh Haiku session given only the skill completes the worked example. Record its output in the PR.

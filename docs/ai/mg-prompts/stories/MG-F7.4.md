# MG-F7.4 Secure write paths

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 Every write route in `tools/serve.mjs` and `tools/studio-deploy-routes.mjs` binds to 127.0.0.1 only and checks a path allowlist that comes from `game.json` plus the Studio config.
- AC2 Commands not marked `agentSafe` (deploy, git, delete, publish) need explicit confirmation in the headless runner (`--confirm <id>`).
- AC3 Tests cover path traversal, symlinks, absolute paths and non-local requests.
- AC4 Git calls keep `execFile` argument arrays (as in `studio-git.mjs`); no shell strings.

Model: Sonnet. Sessions: 2. Switch: `security.writeAllowlist` (`warn` | `enforce`).

### Steps

1. List every route that writes in `tools/serve.mjs`, `tools/studio-deploy-routes.mjs`, `tools/score-studio-save.mjs`,
   `tools/score-studio-projects.mjs` and `tools/score-studio-pack-cards.mjs`. Put the list in the PR description.
2. Write `tools/lib/writeGuard.mjs`. Start from `guardedRepoPath` in `tools/score-studio-save.mjs`,
   which already refuses a symlinked final path; move it here and reuse it rather than rewriting it.

   ```js
   /**
    * Throws unless a path is inside an allowed root of this repo.
    * @param {string} requestedPath Path from a request.
    * @param {string[]} allowedRoots Repo-relative roots from config.
    * @returns {string} The resolved absolute path.
    */
   export function AssertWritable(requestedPath, allowedRoots)
   {
       const absolutePath = path.resolve(
           REPO_ROOT,
           requestedPath,
       );
       const realPath = resolveRealPathOfParent(absolutePath);
       const isAllowed = allowedRoots.some(root => isInside(
           realPath,
           path.resolve(
               REPO_ROOT,
               root,
           ),
       ));

       if (!isAllowed)
       {
           throw new Error(`Write outside allowlist: ${requestedPath}`);
       }

       return absolutePath;
   }
   ```

   Allowed roots come from `games/<id>/game.json` → `studio.writableRoots` plus Studio's appsettings.
   The destination itself must be checked too: if it exists, or is a dangling link (`lstat`), and is a
   symlink, refuse it. Checking only the parent lets `writeFile` follow a link out of the repo.
3. Every write route calls `AssertWritable`. In `warn` mode it logs instead of throwing.
4. `serve.mjs` already checks the loopback address and the `Host` header on its write routes. Audit
   every write route in the five files for the same checks and add them where missing.
5. Bus: commands with `agentSafe: false` need `--confirm <id>` in headless runs, or a confirm dialog in Studio.
6. Tests: `../` traversal, absolute path, symlink out of the repo, a symlinked or dangling-link
   destination file inside an allowed root, Windows drive letter, non-local Host header.

### Acceptance

```
node --test tests/write-guard.test.mjs
```

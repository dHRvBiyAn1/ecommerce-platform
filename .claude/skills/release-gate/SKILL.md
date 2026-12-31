---
name: release-gate
description: Full pre-merge check of a branch, covering linters, all tests, a secret scan, and merge state, ending in a deployment summary.
argument-hint: <branch>
disable-model-invocation: true
context: fork
agent: integrator
---

# Release gate for `$ARGUMENTS`

Check the branch `$ARGUMENTS`. If that is empty, stop and ask for a branch name. This is a check only: do not merge,
push, or fix anything. Run every step even if an earlier one fails, and record each exit code.

1. **Set up.** `git fetch origin`, then
   `git worktree add --detach "$(git rev-parse --show-toplevel)/.claude/worktrees/gate" $ARGUMENTS`.
   Run all later steps inside that worktree.
2. **Merge state.** `git merge-base --is-ancestor origin/main HEAD` shows whether the branch has the latest main.
   `git merge-tree --write-tree origin/main HEAD` shows conflicts. Use `git worktree list` and
   `git branch --no-merged HEAD` to find this task's `-ui`, `-api`, or `-qa` branches that were not merged.
3. **Secrets.** `bash .claude/skills/release-gate/scan-secrets.sh origin/main` (use the main checkout's copy if the branch
   does not have it). Then `npm --prefix frontend/ecommerce-app audit --omit=dev --audit-level=high`, and read the diff for
   missing ownership checks, personal data in logs, edits to an applied Flyway migration, and disabled tests.
4. **Backend.**
   - `bash scripts/check-jacoco-baseline.test.sh`
   - `bash scripts/smoke-release.test.sh`
   - `./mvnw -B -ntp -fae clean verify` (includes the Spotless lint)
   - `python3 scripts/check-openapi-artifacts.py`
   - `bash scripts/check-jacoco-baseline.sh coverage-baseline/backend-modules.json`
   - `bash scripts/test-active-service-routes.sh`
   - `bash scripts/test-openapi-contracts.sh`
5. **Frontend.**
   - `npm --prefix frontend/ecommerce-app ci --ignore-scripts --no-audit --no-fund`
   - `npm --prefix frontend/ecommerce-app run quality`
   - `npm --prefix frontend/ecommerce-app run build`
6. **Clean up.** `git worktree remove` the gate worktree.

Report in this shape. Any failed or skipped step means `NO-GO`.

```
GO | NO-GO: <branch> @ <short sha>
- Merge state: pass/fail, detail
- Secrets: pass/fail
- Backend: pass/fail, tests run, first failing test
- Frontend: pass/fail, tests run, first failing test
Ships: <services and pages changed>
Deploy notes: <migrations, new config keys, order, rollback>
Not checked: <anything skipped and why>
```

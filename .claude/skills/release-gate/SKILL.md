---
name: release-gate
description: Run lint, tests and security checks on this branch and give a GO or NO-GO before deployment.
argument-hint: "[base ref, default origin/main]"
disable-model-invocation: true
---

# Release gate

Base ref: `$ARGUMENTS` (use `origin/main` when empty). Run every step even after a failure,
so the report is complete. Report failures; leave fixing them for after the gate. Never deploy.

Record each command's exit code. A step that could not run is NOT RUN, which counts as a
failure. Skip steps 2 or 3 only when the diff has no file in that area, using the `backend`
and `frontend` path filters in `.github/workflows/ci.yml`.

1. **Scope.** `git status --porcelain` must be empty. Then fetch the base branch and list the
   change: `git diff --stat <base>...HEAD` and `git log --oneline <base>..HEAD`.

2. **Backend.** The same commands as the CI `backend` job, in order:
   ```bash
   bash scripts/test-openapi-contracts.sh
   bash scripts/check-jacoco-baseline.test.sh
   bash scripts/test-active-service-routes.sh
   bash scripts/smoke-release.test.sh
   ./mvnw -B -ntp -fae clean verify
   python3 scripts/check-openapi-artifacts.py
   bash scripts/check-jacoco-baseline.sh coverage-baseline/backend-modules.json
   ```
   `verify` includes the Spotless lint. Without Docker the Testcontainers suites cannot run.
   Then build the image of each service that the `images` filter in `ci.yml` selects:
   `docker build -f services/<service>/Dockerfile .`

3. **Frontend.** Can run at the same time as step 2:
   ```bash
   npm --prefix frontend/ecommerce-app ci --ignore-scripts --no-audit --no-fund
   npm --prefix frontend/ecommerce-app run quality
   npm --prefix frontend/ecommerce-app run build
   ```

4. **Security.**
   ```bash
   bash .claude/skills/release-gate/scan-secrets.sh <base>
   npm --prefix frontend/ecommerce-app audit --omit=dev --audit-level=high
   bash .claude/hooks/hooks.test.sh
   ```
   Then read the diff for: endpoints missing an authorization or ownership check, secrets or
   personal data in logs, edits to an applied Flyway migration, removed or disabled tests.

5. **Report.**
   ```
   Verdict: GO | NO-GO
   | Check | Command | PASS / FAIL / NOT RUN / SKIPPED | Evidence |
   Changes: grouped by service, in plain words
   Deploy notes: migrations, new environment variables, contract or event changes, rollback
   Blockers: file:line and the fix
   ```
   GO requires every check to be PASS or a permitted SKIPPED.

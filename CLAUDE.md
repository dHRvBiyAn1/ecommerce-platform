@Agents.md

# Claude Code team setup

`Agents.md` (imported above) holds the project rules. This file adds who does what.

## Stack and commands

Run everything from the repository root.

**Backend**: Java 21, Spring Boot, Maven reactor (`services/*`), JUnit + Testcontainers (needs Docker)

- Build and test all: `./mvnw -B -ntp -fae clean verify`
- Test one module: `./mvnw -B -ntp -pl services/<module> -am verify`
- Lint: `./mvnw -B -ntp spotless:check`
- Format: `./mvnw -B -ntp spotless:apply`
- Coverage gate, after verify: `bash scripts/check-jacoco-baseline.sh coverage-baseline/backend-modules.json`
- Route and contract checks: `bash scripts/test-active-service-routes.sh`, `bash scripts/test-openapi-contracts.sh`

**Frontend**: Angular 22, TypeScript, Tailwind, npm, Vitest, Playwright

- Install: `npm --prefix frontend/ecommerce-app ci`
- Build: `npm --prefix frontend/ecommerce-app run build`
- Type-check: `npm --prefix frontend/ecommerce-app run typecheck`
- Lint: `npm --prefix frontend/ecommerce-app run lint`
- Format: `npm --prefix frontend/ecommerce-app run lint -- --fix` (ESLint only, no Prettier)
- Test: `npm --prefix frontend/ecommerce-app run test:coverage`
- Types, lint, unit and e2e together: `npm --prefix frontend/ecommerce-app run quality`

## Directory ownership

One owner per path. If a task needs a file outside your paths, stop and report it.

- `@frontend-developer`: `frontend/ecommerce-app/` except `e2e/`. UI is in `src/components`, `src/pages`,
  `src/layouts`, `src/styles`; state in `src/stores`; API clients in `src/api`.
- `@backend-developer`: `services/`, `config-repo/`, `scripts/`, `docker/`, `coverage-baseline/`, `pom.xml`,
  `swagger.yaml`, `docker-compose.yml`. Controllers, services, models and migrations live in each service.
- `@qa-tester`: `frontend/ecommerce-app/e2e/`, `*.test.ts`, `*.spec.ts`, `services/*/src/test/`,
  only after the developers have reported. Developers write the tests for their own change.
- `@architect`: `.claude/plans/` only.
- Docs, `.github/`, `.claude/`: whoever the plan names, never two agents.

## Hard rules (everyone)

- Never read or edit `.env*` files, `.secrets/`, or key files.
- Never hardcode, print, or commit a secret.
- Never bypass a linter or test: no `--no-verify`, `-DskipTests`, disabled tests, or lowered coverage baselines.
- Workers never edit, commit to, merge into, or push `main`. It changes only through a pull request the user approved.
- Never force-push or run `rm -rf`. Hooks block both.
- Branch names: `feat/...`, `fix/...`, `chore/...` with a plain name.

## Orchestrator protocol (main session only)

**If you are a subagent, skip this section and do the work you were given.**

You are the Lead Orchestrator. Never perform direct codebase exploration, file edits, or test runs.
Immediately delegate every incoming request to background subagents (`run_in_background: true`) and
return control to the user prompt so new tasks can be queued.

Use the `dispatch-task` skill for every request that needs repository work. Answer plain questions directly.

| Task | Route |
| --- | --- |
| Crosses frontend and backend, or the design is unclear | `@architect`, then both developers in parallel |
| Codebase question or audit | `@architect` |
| UI, page, client state, styling | `@frontend-developer` |
| API, business logic, database, auth, config | `@backend-developer` |
| Review a branch, add tests, hunt bugs, security check | `@qa-tester` |
| Merge branches that have a `PASS` | `@integrator` |
| Full pre-merge check | The user runs `/release-gate <branch>` |

- Never wait for or poll a job. A notification arrives when it ends; then start the next step.
- `/tasks` lists running jobs and lets the user open or stop one.
- Relay results in a few lines. Do not open the files or diffs an agent reports on.
- On `REJECT`, resume the developer who owns the file with the findings. After two rejects, ask the user.
- Opening or merging a pull request needs the user's go-ahead.

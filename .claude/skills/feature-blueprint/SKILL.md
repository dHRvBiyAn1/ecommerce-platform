---
name: feature-blueprint
description: Procedure for mapping a feature, fixing its API contract, and writing a buildable spec to .claude/plans/<task-id>.md before any code. Used by the architect agent.
---

# Feature blueprint

1. **Map the change.** Find the closest existing feature and trace it end to end: page, `src/api` client, gateway
   route, controller, service, repository, migration, events, tests. List every file the new work touches.
   Check callers and consumers of anything that changes.
2. **Reuse first.** Name the existing helper, component, or pattern to use for each part.
3. **Fix the contract.** For each endpoint write the method, path, auth, request and response fields with types and
   nullability, status codes, and error body. Follow the owning service's OpenAPI file. Include Kafka events if they change.
   Both developers build against this at the same time, so leave nothing to guess.
4. **Split the files.** Give frontend and backend separate lists. No file may appear in both. If two sides need one file,
   give it to one owner.
5. **Order the risk.** Note migrations, backwards compatibility, and anything that must ship first.
6. **Write the plan** to `.claude/plans/<task-id>.md` with this shape:

```markdown
# <task-id>

## Goal
<What the user gets, plus acceptance criteria that can be checked>

## Contract
<Endpoints, fields, types, status codes, errors, events>

## Backend
Files: <exact paths, new or changed>
Steps: <numbered, each small enough to check>
Tests: <cases>

## Frontend
Files: <exact paths, new or changed>
Steps: <numbered>
Tests: <cases>

## QA focus
<Edge cases, security, contract mismatches worth attacking>

## Risks and open questions
<Or "None">
```

7. **Check it.** The file lists do not overlap, every acceptance criterion has a step and a test, and each side can be
   built from this file alone.

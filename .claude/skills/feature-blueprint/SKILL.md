---
name: feature-blueprint
description: Turn a raw requirement into an approved execution plan before any code is written. Use for a new feature, a behaviour change spanning several files, or an API, event or schema change.
---

# Feature blueprint

Output a plan, not code. Leave every file unchanged until the user approves it.

1. **Restate the requirement** as testable acceptance criteria. Ask the user only about
   gaps that would change the design; list the rest as assumptions.
   *Done when each criterion can be answered pass or fail.*

2. **Map the blast radius.** Launch one `codebase-scout` per area, in parallel: the owning
   service, its callers and event consumers, the frontend, the existing tests. Ask each for
   code to reuse as well as code to change.
   *Done when every caller, consumer, contract, migration and test touched has a path.*

3. **Hunt edge cases.** Give each heading a concrete case or "n/a, because ...":
   - Authorization: wrong role, another user's resource, missing or expired token
   - Input: empty, duplicate, oversized, malformed
   - Money and stock: rounding, negative amounts, overselling, partial refunds
   - Concurrency: retried request, redelivered or out-of-order Kafka event, parallel updates
   - Failure: dependency down halfway, and what compensates
   - Compatibility: old clients, existing rows and documents, events already in flight

4. **Design.** Send the criteria, scout findings and edge cases to `architect`. Check its
   spec against `constitution.md` and send it back if any criterion or edge case is missing.

5. **Present the plan** in this shape, then stop and ask for approval:

   ```
   Goal: one sentence
   Acceptance criteria: numbered
   Files: path | change | why
   Edge cases: case -> handling -> test
   Slices: ordered; disjoint file lists; which can run in parallel
   Verification: exact commands
   Risks, assumptions, out of scope
   ```

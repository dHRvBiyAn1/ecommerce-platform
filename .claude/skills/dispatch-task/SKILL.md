---
name: dispatch-task
description: Turns a user request into background subagent jobs and hands the prompt straight back. Use in the main session for any request that needs code, tests, exploration, or review in this repository.
---

# Dispatch a task

For the main session only. Do not explore, edit, or test anything yourself.

1. **Name it.** Pick a short kebab-case `<task-id>`, such as `order-tracking`, and a branch type: `feat`, `fix`, or `chore`.
   If the request is too vague to brief an agent, ask one question first.
2. **Check for overlap.** If a running job owns the same files, queue this task behind it and say so.
3. **Pick the first wave** from the routing table in `CLAUDE.md`:
   - One side only and the change is clear: spawn that developer now.
   - Both sides, or an unclear design: spawn `architect` now. The developers start when its plan is ready.
   - Independent requests: spawn all of them in one message so they run in parallel.
4. **Spawn** each agent with `run_in_background: true`. Developers and QA also get `isolation: worktree`.
   No Agent tool in this session (Cloudroom has none)? Use the Workflow tool: one workflow per agent, each a single
   `agent(brief, {agentType: '<name>'})` call, plus `isolation: 'worktree'` for developers and QA. This skill approves that.
   Agents cannot see this conversation, so every brief contains:
   - the goal and acceptance criteria, in the user's own words where possible
   - `<task-id>` and the exact branch to create: `<type>/<task-id>-ui`, `<type>/<task-id>-api`, or `<type>/<task-id>-qa`
   - the **absolute** plan path in the main checkout, `<repo root>/.claude/plans/<task-id>.md`, if there is a plan.
     Plans are not committed, so a relative path does not exist inside a worktree.
   - the paths it owns
5. **Return now.** Reply with the summary below and end the turn. Do not wait or poll.

```
<task-id>: started
- <agent>: <one-line goal>
Next: <what starts when these finish>
The prompt is free. /tasks shows progress.
```

## When a job reports back

| Report | Next step |
| --- | --- |
| Plan ready | Spawn `frontend-developer` and `backend-developer` together. Skip a side with no files. |
| Plan has open questions | Ask the user |
| All developers done | Spawn `qa-tester` with their branch names |
| `REJECT` | Resume the owning developer with the `file:line` fixes, then run QA again |
| `PASS` | Spawn `integrator` with the branch names and target `<type>/<task-id>` |
| Integrated | Give the user the branch and result, and offer to open a pull request |

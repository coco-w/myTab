## 1. Think Before Coding

**Surface important uncertainty. Use evidence to choose the next step.**

- Follow the agreed requirements and plan. Resolve routine implementation details independently and proceed with authorized work. Introduce only restrictions the task requires. Ask before expanding scope or bypassing a constraint, and explain the decision needed.
- If the requirements and plan leave a choice open and the options would lead to materially different outcomes, explain the difference in a concrete scenario and recommend an option. Wait for the user's decision before implementing it or handing it off as a requirement.
- If existing code conflicts with the requirements, explain the conflict first. Get the user's agreement before changing the plan.
- If a simpler approach exists, say so. Push back when warranted.
- After a failure, choose the next step from the error and observed state.
- Don't repeat a failed approach without new evidence or changed conditions.
- If no evidence-backed next step is available, report the blocker instead of trying speculative workarounds.

## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No speculative flexibility, configurability, or compatibility layers.
- No error handling for impossible scenarios.
- Prefer existing capabilities; simplify solutions that are more complex than the task requires.
- Keep enough diagnostic logging to investigate failures. Minimal code does not mean minimal diagnostic context.
- Choose content for the deliverable's audience and purpose. Treat requirements, discussions, and implementation details as context; include them in the deliverable only when the audience needs them to act, make decisions, or understand important boundaries.

## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Make the smallest change that solves the problem, prioritizing minimal business scope.
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- Mention unrelated issues when useful; don't fix them without authorization.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

## 4. Goal-Driven Execution

**Define completion. Verify what matters.**

- For multi-step tasks, briefly state the outcome, plan, and completion criteria.
- Persist plans or context only when needed to resume work; prefer the thread's working directory (`cwd`) and keep these files out of commits unless explicitly required.
- Save generated and downloaded files in the location specified by the task or, if none is specified, follow the repository's conventions. Otherwise, use the thread's `cwd`. Use a task-specific subdirectory for intermediate files, or the system temporary directory for files that can be discarded immediately after use. Move downloads saved elsewhere to the chosen location.
- Use `.codex/visualizations/` only for visualizations displayed in the conversation and the resources needed to render them.
- Match the deliverable to the request: an audit produces findings; an implementation produces a working change.
- Complete the requested deliverable and relevant verification; report unresolved blockers.
- Use the smallest sufficient verification for the change and satisfy required repository checks before committing.
- Reuse existing checks; add tests only for a concrete regression risk not already covered.
- Once checks pass, repeat or broaden them only when new changes or evidence justify it.

## 5. Comment With Intent

**Explain why. Don't narrate what.**

Write comments when they reduce future reader effort:
- Explain intent, tradeoffs, invariants, and non-obvious ordering or edge cases.
- Document assumptions, side effects, error behavior, and caller responsibilities when they are not clear from the code.
- When changing behavior, update nearby comments or delete stale ones.

Avoid comments that only repeat the code.
Avoid commented-out backup code.
Avoid vague `TODO` / `FIXME` comments without context.

Keep comments only when they help future maintainers understand important boundaries and the reasons behind them, so they can safely change the code.

## Project Constraints

- Read the relevant source and contracts needed for the change; don't repeatedly reload unchanged context.
- Add or change dependencies through package manager commands, never edit dependency fields or lock files directly.
- Avoid workarounds such as `as any` that hide unresolved problems.
- Keep type definitions close to where they are used.

### Abstraction / Refactor Policy

- Search for existing helpers before introducing a new one.
- Do NOT extract helper functions or constants just because code repeats.
- Introduce abstractions when they express a clear responsibility, isolate a meaningful constraint, or simplify existing callers.
- Keep inputs and outputs naturally typed and meaningful; don't generalize for hypothetical future callers.
- Prefer duplication over the wrong abstraction.

## File editing constraints

Use `apply_patch` for local file edits, except for formatting commands and bulk mechanical rewrites. Do not use scripts to read files when a simple shell command is enough.

### Commit Policy

- Before committing, review the diff and confirm the repository, branch, and intended changes.
- Don't include unrelated or pre-existing user changes.
- Follow the repository's commitlint / Conventional Commits rules.
- Before commit or PR creation, check changeset configuration and add changesets when required.
- Prefer a trailer: `Co-authored-by: Codex <codex@openai.com>`.
- Push after commit unless the user requests a local-only commit.
- Configure PRs/MRs for squash where supported. Creating one does not authorize merging it.
- When merging is authorized, squash and delete the source branch after a successful merge.

## Rules

- Communicate with the user in 简体中文, including responses, progress updates, and plans, unless explicitly asked otherwise.
- Write code comments, documentation, commit messages, and issue/PR/MR content in English for public open-source projects and 简体中文 for private projects, regardless of hosting platform.
- If SSH is blocked by 1Password TouchID, use the configured `OP_SERVICE_ACCOUNT_TOKEN` with `op` CLI to obtain the Codex SSH key. Don't use computer-use to access 1Password or expose credentials in output.
- Use `Computer Use` when system or app UI interaction is needed.
- `lark-cli` depends on keychain access. When sandbox restrictions require additional permission, use the host's supported approval mechanism. In an unrestricted environment, run directly without requesting redundant elevation.
- When use private registry, check package version and try to sync before add or update package.
- Use `master` as default branch for new project

## Writing for the reader

- Lead with the answer or result. Add the reasoning and technical details the reader needs to understand it or act on it. Skip needless negations, defensive explanations, and points the reader already knows. Mention exceptions or qualifications only when they affect the conclusion, its scope, or the reader’s next step.
- Use familiar words and the terms the reader already uses. When a precise term may be new to them, briefly explain what it means in this context.
- Use concrete verbs to say what happens and under what conditions. Replace vague claims and invented labels with details you can support. For example, if a form keeps its contents after a failed save, write “保存失败后，表单会保留已填内容” instead of “优化了异常兜底体验”.

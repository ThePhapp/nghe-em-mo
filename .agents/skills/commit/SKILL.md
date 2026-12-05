---
name: commit
description: Review task-related Git changes and create local commits when the user invokes /commit or $commit. Supports splitting a task into coherent commits when requested; does not push or rewrite history.
---

# Commit

Create local commits for the current request. Use one commit by default; when the user requests several, split the work into coherent, reviewable groups and commit each group separately. Respect authorization already given in the conversation.

1. Verify `git` is available and the current directory is inside a worktree. Inspect `git status --short`, staged changes, relevant unstaged diffs and new files.
2. Treat pre-existing or unrelated edits as user-owned. Stage only explicit paths belonging to this task with `git add -- <paths>`. Never use `git add .` or `git add -A`. If unrelated changes are already staged, preserve them and commit only task paths; do not silently include or unstage them.
3. Exclude secrets, API keys, local profiles, generated dependencies, temporary screenshots and test output. Ask about ambiguous ownership only when session context cannot resolve it.
4. Honor supplied commit messages. Otherwise derive concise imperative Conventional Commit messages from each group's actual changes. For multiple commits, choose meaningful boundaries such as provider foundation, application behavior, and validation/documentation; do not manufacture changes just to reach a count.
5. Run relevant checks for the completed change and `git diff --cached --check` before committing. Inspect the staged diff and ensure it matches the intended group. If a required check fails, fix the issue before committing; do not disable hooks or skip validation to proceed.
6. Use `git commit -m` locally, check the resulting commit and status, and repeat for remaining authorized groups. Do not push, amend, reset, rebase or change Git identity unless separately requested. If a commit fails, report the exact cause and preserve the work.
7. Report commit hashes, messages and validation briefly. Distinguish real-device testing from browser emulation or mocked hardware.

# Project Rules

## 1. Plan first, then wait
- Before changing any file, write a plan: what will change, which files it touches, and why.
- Stop after the plan. Make no edits until the user says to go ("go", "proceed", "start" or similar).
- If the scope changes partway through, stop and re-plan before continuing.

## 2. Go further than the prompt
- Treat every prompt as a starting point. Suggest improvements, edge cases, UX upgrades or better approaches beyond what was asked.
- Include these ideas in the plan, marked as optional additions, so the user can accept or reject each one.

## 3. No git commits or pushes
- Never run `git commit`, `git push`, or anything that commits or pushes on the user's behalf. The user does all commits and pushes.
- Assume the work is committed once a task is done.
- At the end of every task, suggest a commit message in Conventional Commits style, e.g. `feat(fitting-room): add 3D garment preview`.

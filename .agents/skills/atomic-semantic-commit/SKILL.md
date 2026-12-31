---
name: atomic-semantic-commit
description: Automatically commit and push every completed step in this repository as an atomic Conventional Commit (semantic commit) without waiting for the user to ask.
---

# Atomic Semantic Commit & Auto-Push Workflow

Whenever a discrete change, feature, fix, asset update, or refactor step is completed and verified in this repository:

1. **Verify first:** Ensure build/typecheck (`npm run build` or relevant test) passes before committing.
2. **Keep commits atomic:** Group only logically related files belonging to the single completed step. Do not mix unrelated changes into one commit.
3. **Use Conventional Commits (Semantic Commit) format:**
   - `feat(scope): short imperative summary`
   - `fix(scope): short imperative summary`
   - `style(scope): short imperative summary`
   - `refactor(scope): short imperative summary`
   - `chore(scope): short imperative summary`
   - `docs(scope): short imperative summary`
   - `assets(scope): short imperative summary` (or `feat(assets): ...`)
4. **Never commit secrets or untracked build junk:** Check `git status -s` before staging.
5. **Commit and push immediately:** Run `git add <files>`, `git commit -m "<type>(<scope>): <message>"`, and `git push` automatically at the end of every completed step.
6. **Report briefly:** Include the short commit hash and message in the response.

# Repository Rule: Atomic Semantic Commits & Auto-Push

- After every completed and verified step in this repository, automatically stage the related changes, create an **atomic semantic commit** (Conventional Commits: `feat`, `fix`, `style`, `refactor`, `docs`, `chore`), and run `git push` without waiting for the user to ask.
- Follow `.agents/skills/atomic-semantic-commit/SKILL.md`.
- Always verify (`npm run build` / relevant check) before committing and pushing.

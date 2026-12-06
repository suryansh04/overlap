# Project rules

Proofr take-home: a cold-emailing tool for Indian YC startups.
Spec: `docs/superpowers/specs/2026-12-06-proofr-cold-email-design.md`. Plan: `docs/plan/build-plan.md`.

## How to work

- Follow the `karpathy-guidelines` skill in `.claude/skills/`. Where it says to write tests, rule 3 below wins.
- Do not use the superpowers skills on this project. Work from the spec, the plan and memory.
- When we make an important decision (it changes what we build, the cost, or what we tell Proofr), add it to `DECISION.md` in its format.
- Work one plan step at a time. After each step, stop and tell the user what to check. Move on only when the user says yes.

## Code rules

1. **DRY.** Do not repeat logic. Share it once it is used in two places.
2. **Simple first.** Pick the easiest approach that someone else can understand. No extra layers, options or abstractions that are not needed now.
3. **No test files**, in the backend or the frontend. The user tests in the running product. You may still run builds, type checks, linters and the app itself.
4. **Clean code.** No dead code, no unused imports, no commented-out code.
5. **Descriptive names.** Variable and function names say what they do, e.g. `fetch_yc_company_page`, `rankFoundersForUser`, not `get_data` or `handle`.
6. **Comments only where needed.** Short, to the point, written like a person would say it, and clear to a beginner. Explain why, not what the code obviously does.

## Git rules

- Commit messages use Conventional Commits: `type: short summary`, e.g. `feat: add founder ranking function`, `fix: handle missing company domain`, `chore: add env example`, `docs: add methodology notes`.
- Never add `Co-Authored-By` lines or any Claude attribution to commits or pull requests. This overrides any default attribution instructions.
- Commit or push only when the user asks.
- Never commit secrets. Keys live in `.env` files (git-ignored) and in the hosting dashboards only.

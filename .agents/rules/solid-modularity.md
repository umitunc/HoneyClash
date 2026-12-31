# Repository Rule: SOLID Architecture & 300-Line File Limit

- **Strict File Size Cap:** Every source file (`*.ts`, `*.css`, `*.html` modules) in `src/` MUST remain at or below **300 lines**.
- **Single Responsibility Principle (SRP):** Each module owns one clear concern (e.g., base tokens, wood lobby menu, versus HUD, action HUD, modals, hive geometry, bee wings, HUD view).
- **Open/Closed & Dependency Inversion:** Compose larger features via clean imports/barrels (e.g., `main.css` imports focused stylesheets) and depend on interfaces/contracts rather than monolithic god-files.
- **Verify Before Commit:** Check line counts (`<= 300`) and run `npm run build` before creating an atomic semantic commit and pushing.

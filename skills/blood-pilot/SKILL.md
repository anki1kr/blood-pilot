---
name: blood-pilot
description: >
  Standalone browser automation and web scraping CLI for Windows using blood-pilot.
  Use for fast batch extraction (markdown, scrape, images, links, tables, screenshot,
  pdf, eval), headless forms, or live Brave control (task brave, active tab, visible cursor).
---

# Blood Pilot

Use `blood-pilot` for browser automation and scraping on Windows (zero Node/Python/Playwright runtime deps).

## Mode Selection

- **Public pages, scraping, capture:** `blood-pilot markdown|read|links|images|tables|metadata|scrape|screenshot|pdf|eval <url>` or `blood-pilot batch <urls.txt> <op>` (hybrid `blood-browser -j 16` fast-path; auto-falls back to headless Chrome CDP). Set `BLOOD_PILOT_JOBS` (`1..64`) or `BLOOD_PILOT_ENGINE=chrome` when needed.
- **Live user Brave (`brave://inspect/#remote-debugging`):** `blood-pilot task brave <plan.json>`. Waits up to 120 s for the one-time **Allow** click in Brave, then stays connected through a persistent local bridge so repeated commands reuse the same WebSocket without re-prompting.

## Commands

```powershell
blood-pilot markdown <url> [css]
blood-pilot read <url> [css]
blood-pilot metadata <url>
blood-pilot scrape <url> <css> [attr]
blood-pilot images <url> [css]
blood-pilot links <url> [css]
blood-pilot tables <url>
blood-pilot snapshot <url>
blood-pilot screenshot <url> <out.png>
blood-pilot pdf <url> <out.pdf>
blood-pilot eval <url> <js>
blood-pilot batch <urls.txt> <op> [css] [attr]
blood-pilot run <plan.json>
blood-pilot task brave <plan.json>
blood-pilot session status
blood-pilot session stop
```

## Plan Rules

- Write JSON plans without a UTF-8 BOM (`[IO.File]::WriteAllText(...)` in PowerShell).
- Use `active` (or `use` without `url`) to act on the user's currently focused tab in Brave.
- Use `use` with an exact `url` to target a specific open tab.
- Use `snapshot` for `@e1` element refs, and `wait` (`selector` or `ms`) after navigation.
- Controlled tabs show `[BP]` in the title, a top-right `Blood Pilot` status pill, and a labeled cursor (`↖ Label`) with `elementFromPoint` obstruction/disabled checks before `click`, `fill`, or `hover`.
- Supported ops: `new`, `use`, `active`, `goto`, `back`, `wait`, `read`, `text`, `markdown`, `html`, `links`, `images`, `tables`, `metadata`, `snapshot`, `scrape`, `click`, `fill`, `select`, `hover`, `press`, `scroll`, `eval`, `screenshot`.
- Never bypass CAPTCHAs or log in for the user.

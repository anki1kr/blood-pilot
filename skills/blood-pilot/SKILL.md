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

- **Public pages, scraping, capture:** `blood-pilot markdown|read|links|images|tables|metadata|scrape|screenshot|pdf|eval <url>` or `blood-pilot batch <urls.txt> <op>` (hybrid `blood-browser -j 16` fast-path; pages that fail or come back empty are retried in headless Chrome; in a batch a page that still fails has its own `error` row and the exit code is 1). Set `BLOOD_PILOT_JOBS` (`1..64`) or `BLOOD_PILOT_ENGINE=chrome` when needed.
- **Live user Brave (`brave://inspect/#remote-debugging`):** `blood-pilot task brave <plan.json>`. Waits up to 120 s for the one-time **Allow** click in Brave, then stays connected through a persistent local bridge so repeated commands reuse the same WebSocket without re-prompting.
- **MCP (fastest for many steps):** register `blood-pilot mcp` as a stdio MCP server; tools `run {steps}` and `status` use the same plan steps, stay on the tab between calls and keep `@e1` refs. A call that reads nothing replies with the page (text plus `@eN` controls), so do not ask for a snapshot after acting. `confirm`/`alert` are dismissed unless the step has `"dialog":"accept"`; new tabs are followed. A failed step replies with the page too. `selector` is `@eN`, CSS or `text=Label`; frames from other sites are read and clickable by `@eN`. Connects to Brave on the first call.

- **Known result in Chrome or Brave MCP:** use `ready` on new, goto, fill, click, select or press only when a visible top-level CSS selector proves success. It replaces the usual quiet wait. Omit it for popups, frames and uncertain transitions.
- **Native Blood Browser:** `blood-pilot mcp blood` requires an MCP-enabled `blood-browser-mcp.exe`. Use `act` with ordered steps, `observe` with optional case-sensitive `find`, and `extract` with a selector or schema. This mode has its own refs and waits. Check the page after errors before retrying.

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
blood-pilot screenshot <url> <out.png> [390x844] [full]
blood-pilot errors <url>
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
- `snapshot` returns the page as text with `@eN` controls and dropdown options; on long pages use `"find":"words|other"`. `wait` (`selector`, `text` or `ms`) for content that arrives later.
- Controlled tabs show `[BP]` in the title and a labeled cursor (`↖ Label`) with `elementFromPoint` obstruction/disabled checks before `click`, `fill`, or `hover`.
- Supported ops: `new`, `use`, `active`, `goto`, `back`, `wait`, `read`, `text`, `markdown`, `html`, `links`, `images`, `tables`, `metadata`, `snapshot`, `scrape`, `click`, `fill`, `select`, `hover`, `press`, `scroll`, `eval`, `screenshot` (`path`, `full`), `viewport`, `errors` (page console); `upload`, `drag` (`selector`, `to`) and `close` (`task` and MCP only).
- Phone check: `{"op":"new","url":"...","width":390,"height":844}` then `screenshot`; `viewport` changes the size later, and without `width` restores it.
- Growing list: `{"op":"scroll","selector":".row","count":25}` scrolls until 25 rows exist; do not write a scroll loop.
- `Bot check` in an error means the site asks for a human: say so, and offer `task brave`. Never bypass CAPTCHAs or log in for the user.
- Work that must not touch the owner's open Brave: `blood-pilot task brave2 plan.json` (second Brave, own profile, headless, closes the browser it started). Its first sign-in is the owner's: `blood-pilot brave2 login`.

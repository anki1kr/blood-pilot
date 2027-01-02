# Blood Pilot reference

[Quick start](README.md) ? [MCP](#mcp-server) ? [Commands](#usage) ? [Plans](#plan-format)

## For humans and agents

Both humans and AI agents share the same workflow:

- **Isolated headless mode:** `blood-pilot markdown|read|scrape|images|links|tables|metadata|screenshot|pdf|eval <url>` and `batch <urls.txt> <op>` run through the `blood-browser` fast-path (or fall back automatically to isolated headless Chrome, temp profile deleted on exit).
- **Live Brave control:** `blood-pilot task brave <plan.json>` connects once through a persistent local bridge (`blood-pilot session status` / `session stop`) so your running Brave (`brave://inspect/#remote-debugging`) stays attached across commands while leaving your other tabs untouched. First-time approval waits up to **120 seconds** and prints a stderr hint before opening the socket.
- **Second Brave for one job (`task brave2`):** starts a second, separate Brave in its own profile folder (`%LOCALAPPDATA%\blood-pilot\brave2\profile`), headless, with its own debugging port bound to `127.0.0.1`. It runs the plan, then closes only the browser process it started; your open Brave is never touched. It finds the process by its executable path and profile folder, never by name. Sign-in: nothing is copied from your own profile. You sign in once with `brave2 login` (a window opens; you sign in yourself; press Enter). Later runs reuse that profile. `brave2 stop PID` closes one brave2 process and refuses any other.
- **Visible cursor and safety gate:** Controlled tabs show a `[BP]` title prefix and a labeled pointer (`↖ Label`) that moves to the target center and checks `document.elementFromPoint` before dispatching `click`, `fill`, or `hover`. Blocked or disabled elements fail with the real JS error message (`Error: Blocked or moved target`).
- **Tab ownership and active-tab attach:** Explicit `new` steps are tracked by target ID (capped at 3 open simultaneously, closed on failure). `use` matches an exact URL, and `active` (or `use` without `url`) attaches to whichever tab you currently have focused in Brave.

### Which engine reads a page

`markdown`, `read`, `text`, `links`, `scrape`, `images`, `tables` and `batch` try `blood-browser` first. A page that fails there, or comes back empty, is read again in headless Chrome, which also waits up to `6 s` for a given selector.

- In a `batch` only those pages are retried. Order is kept, and rows read by Chrome carry `"engine":"chrome"`.
- A page neither engine can read gets its own row, `{"url","error":{"code":"failed","message"}}`, and the exit code is `1`. The other pages are still returned.
- A "prove you are human" page is reported as `Bot check`, never returned as the site's content, and never bypassed. Open such a site in your own browser with `task brave`.

## MCP server

See [workflow timings](README.md#performance) for aggregate results.

### Wait for a specific result

In Chrome or Brave MCP, add `ready` to a `new`, `goto`, `fill`, `click`, `select` or `press` step when you know which visible element proves success. Each step with this option waits for its top-level CSS selector in place of the usual DOM and request settling. A missing match fails the plan after up to 500 polls spaced 20 ms apart, plus browser time. Normal navigation and input checks still run.

```json
{"steps":[
  {"op":"new","url":"https://books.toscrape.com/","ready":"article.product_pod"},
  {"op":"click","selector":"a[href*='travel_2']","ready":".side_categories strong"},
  {"op":"text","selector":"h1"}
]}
```

Use `new` for the first step of a fresh session. Choose a selector unique to the **new** state. A match already visible before the action can return stale data. Omit `ready` for unknown pages, popups and frame transitions. Default waits still apply to every other step.

### Optional Blood Browser MCP

`blood-pilot mcp blood` starts one persistent Blood Browser child. It requires an MCP-enabled binary named `blood-browser-mcp.exe` beside Blood Pilot or in `%APPDATA%\npm`. Set `BLOOD_PILOT_MCP_EXE` to override that path. The regular Windows CLI can lack MCP support. Check with `node bench/native-check.mjs`.

Call `act` with `{"steps":[{"op":"goto","url":"https://books.toscrape.com/"},{"op":"observe","find":"Travel"}]}`, then `extract` with `{"schema":{"heading":"h1"}}`. The three tools share the page. `observe.find` filters the current tree slice by case-sensitive substring. Native mode uses the child's own waits and refs. It has no Chrome fallback, Brave login state or `ready` option. After errors inspect the current page before retrying an action.

### Chrome and Brave

On a numeric port, MCP detects headless Chrome and skips the cursor animation. Set `fast:false` or supply `delay` on a step to show it. Brave keeps the visible cursor by default.

A CLI call pays about `50` to `100 ms` just to start a process. An MCP server is started once, so each call costs about what the browser itself takes.

```json
{ "mcpServers": { "blood-pilot": { "command": "blood-pilot", "args": ["mcp"] } } }
```

- `mcp` or `mcp brave` drives your running Brave; `mcp <PORT>` drives any browser started with `--remote-debugging-port`.
- Nothing connects until the first tool call, so starting the server never prompts.
- Two tools: `run {steps}` (same steps as a plan file) and `status`.
- A call that reads nothing replies with the page itself, so an agent does not spend a turn asking for a snapshot. It first waits for a navigation the step started, for up to `2 s` for the requests it made, and for the DOM to go quiet.
- A failed step replies with the error and then the page, so the next call can correct it.
- `selector` takes an `@eN` ref, CSS, or `text=Label`.
- Later calls stay on the same tab. An `@eN` ref keeps naming the same element until the page is left, so no repeated `use` step.
- `alert`, `confirm` and `prompt` are dismissed as they open and reported in the reply; add `"dialog":"accept"` to the step to accept.
- A link that opens a new tab is followed; `close` shuts it and returns. `close` only closes tabs blood-pilot opened.
- A failed call leaves its tabs open for a retry, and the `[BP]` badge stays while the server controls a tab.
- A page counts as loaded once it is complete, or `3 s` after it was parsed, so one hanging image does not hold up the call.
- `{"op":"scroll","selector":".row","count":25}` keeps scrolling a growing list until 25 rows exist, or says how many there were.
- Right after a scroll, Chrome can still send the mouse to the frame that was at that place before: the press lands there, the release on the button, and there is no click (20 of 143 tries on a page with frames). So the pointer is moved until the target's own frame feels it, and only then pressed (0 of 146). If the press still does not arrive, the element is clicked through the page and the reply says so.
- If the link to the browser drops, the call says so and the next one is back on the same tab.
- A page that stops answering (a busy loop) fails that call after `30 s` and does not slow the next tab.

### What a snapshot looks like

The page in reading order: its text, with each control named where it sits.

```text
Corner Store — http://127.0.0.1:52011/
# Corner Store
Product | Price (Rs) | Stock
Desk lamp | 940 | In stock
## Order
@e4 input "Your name" @e5 select "Product" = "Choose" options: Choose | Desk lamp | Notebook
@e6 button "Place order"
```

A bare `@e1 "Home"` is a link. Password and card fields show `(hidden)`, never the value. Open shadow DOM and frames are included, also frames from another site (up to 6 a page, `2,000` characters each); their `@eN` refs work like any other. Text from a named frame of the same site starts with `[frame "name"]`. Long pages stop at `12,000` characters; `{"op":"snapshot","find":"price|total"}` returns only the matching lines, up to `4,000` characters. `"format":"json"` returns the earlier `[{ref,role,name}]` list, now with `options`, `value` and state.

Not covered: closed shadow roots, `canvas`, and dragging an HTML `draggable` item onto a site that insists on real (trusted) drag events.

### Phone and desktop size

```powershell
blood-pilot screenshot https://example.com/ phone.png 390x844
blood-pilot screenshot https://example.com/ phone-full.png 390x844 full
```

In a plan or MCP call: `{"op":"new","url":"...","width":390,"height":844}` opens the page at that size, and `{"op":"viewport","width":1440,"height":900}` changes it; without `width` the normal size returns. Up to 600 wide the page is told it is a touch phone (`"mobile":false` turns that off; `"scale":2` gives a sharper picture). `"full":true` on `screenshot` takes the whole page, up to `16,000` pixels. A sized or full screenshot runs in Chrome, a plain one in `blood-browser`.

## Usage

```powershell
# Single-URL extraction & capture
blood-pilot markdown https://quotes.toscrape.com/
blood-pilot read https://books.toscrape.com/ h1
blood-pilot metadata https://quotes.toscrape.com/
blood-pilot scrape https://quotes.toscrape.com/ .author
blood-pilot scrape https://books.toscrape.com/ "article h3 a" href
blood-pilot images https://example.com/
blood-pilot links https://example.com/
blood-pilot tables https://example.com/
blood-pilot snapshot https://example.com/
blood-pilot screenshot https://example.com/ page.png
blood-pilot screenshot https://example.com/ phone.png 390x844 full
blood-pilot pdf https://example.com/ page.pdf
blood-pilot errors https://example.com/
blood-pilot eval https://example.com/ "document.title"

# Multi-URL batch (one URL per line in urls.txt, default -j 16)
blood-pilot batch urls.txt markdown
blood-pilot batch urls.txt read .content
blood-pilot batch urls.txt scrape .item data-id
blood-pilot batch urls.txt images

# Multi-step plans (headless or live Brave)
blood-pilot run sample.json
blood-pilot task brave my-plan.json
blood-pilot session status
blood-pilot session stop

# Second Brave for one job: starts, runs the plan, closes its own browser
blood-pilot task brave2 my-plan.json
blood-pilot brave2 login            # once: visible window, you sign in, press Enter
blood-pilot brave2 stop 12345       # close one brave2 process by pid (refuses others)

# MCP server over stdio (live Brave, or a debugging port)
blood-pilot mcp
blood-pilot mcp 9222
blood-pilot mcp blood

# Optional env vars
$env:BLOOD_PILOT_JOBS = "16"        # 1..64 parallel pages for batch fast-path
$env:BLOOD_PILOT_ENGINE = "chrome"  # force Chrome CDP instead of blood-browser fast-path
$env:BLOOD_PILOT_BRAVE_EXE = "C:\path\to\chrome.exe"  # browser for task brave2 (default: Brave under LOCALAPPDATA)
```

## Plan format

Write JSON plan files without a UTF-8 BOM (in PowerShell 5.1, use `[IO.File]::WriteAllText(...)` rather than `Set-Content -Encoding utf8`):

```json
[
  {"op": "use", "url": "http://127.0.0.1:3000/"},
  {"op": "snapshot"},
  {"op": "fill", "selector": "@e1", "value": "books", "label": "Search"},
  {"op": "click", "selector": "@e2", "label": "Submit"},
  {"op": "wait", "selector": "#results"},
  {"op": "scrape", "selector": ".row", "fields": {"title": "h2", "price": ".price"}}
]
```

Supported ops: `new`, `use`, `active` (currently focused tab), `goto`, `back`, `wait` (`selector` or `ms`), `read`, `text`, `markdown`, `html`, `links`, `images`, `tables`, `metadata`, `snapshot` (text and `@e1` refs; `selector`, `find`, `from`, `format`), `scrape` (`fields` or `attribute`), `click`, `fill` (text, date, number and rich-text fields), `select` (`value` or `label`), `hover`, `press` (`Enter`, `Tab`, `Control+a` ...), `upload` (`path`, MCP and `task`), `scroll` (`selector`, `count`), `eval`, `screenshot` (absolute PNG `path`, `full`), `viewport` (`width`, `height`, `mobile`, `scale`), `errors` (the page's console errors and warnings, uncaught exceptions and failed loads), `drag` (`selector`, `to`; MCP and `task`), `close` (MCP and `task`). `wait` also takes `text`.

## Agent setup prompt

Copy [skills/blood-pilot/SKILL.md](skills/blood-pilot/SKILL.md) into your agent's skills directory (`.agents/skills/`, `.claude/skills/`, or `.codex/skills/`), or paste this into `AGENTS.md`, `CLAUDE.md`, or chat:

```text
Use blood-pilot for browser automation and web scraping on Windows.
1. Build and install: run `node build.cjs`, then `blood build --release --opt 3 .`, copy `blood_agent.exe` to `blood-pilot.exe` on PATH, and verify with `python verify.py`.
2. Public scraping & capture: use `blood-pilot markdown|read|links|images|tables|metadata|scrape|screenshot|pdf|eval <url>` or `blood-pilot batch <urls.txt> markdown|read|scrape|images` (hybrid `-j 16` via `blood-browser`, auto-falls back to Chrome CDP).
3. Interactive or logged-in tasks: write a UTF-8 JSON plan without BOM (`[IO.File]::WriteAllText(...)`), then run `blood-pilot run plan.json` (isolated headless) or `blood-pilot task brave plan.json` (live Brave with `brave://inspect/#remote-debugging` enabled; waits up to 120s for the one-time Allow click, then stays attached via persistent bridge).
4. Use `active` for the user's focused tab, `use` for an exact tab URL, `snapshot` for `@e1` element refs, `wait` after navigation, and `blood-pilot session status` / `session stop` to inspect or close the live Brave bridge. Never bypass CAPTCHAs or log in for the user.
```

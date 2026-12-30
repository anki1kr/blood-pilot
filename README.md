![Blood Pilot](assets/banner.svg)

# Blood Pilot

A Windows browser automation and web scraping CLI and MCP server written in [Blood](https://github.com/context-dot-dev/blood). It compiles to a single `1.2 MB` executable (`blood-pilot.exe`) with:

- A native Blood RFC 6455 WebSocket CDP client (`cdp.blood`) and plan engine (`engine.blood`).
- A native MCP stdio server (`blood-pilot mcp`) and a native bridge behind `task brave` (`server.blood`): one browser connection, reused by every call.
- A hybrid `blood-browser` fast-path (`-j 16`, tunable via `BLOOD_PILOT_JOBS`) for headless extraction, CSS `scrape`, `images`, `screenshot`, `pdf`, `eval`, and `batch` runs (`BLOOD_PILOT_ENGINE=chrome` overrides).
- A PowerShell fallback that runs isolated headless Chrome for the pages `blood-browser` fails on or returns empty.

At runtime, it runs without Node.js, Python, Playwright, or Puppeteer.

## For humans and agents

Both humans and AI agents share the same workflow:

- **Isolated headless mode:** `blood-pilot markdown|read|scrape|images|links|tables|metadata|screenshot|pdf|eval <url>` and `batch <urls.txt> <op>` run through the `blood-browser` fast-path (or fall back automatically to isolated headless Chrome, temp profile deleted on exit).
- **Live Brave control:** `blood-pilot task brave <plan.json>` connects once through a persistent local bridge (`blood-pilot session status` / `session stop`) so your running Brave (`brave://inspect/#remote-debugging`) stays attached across commands while leaving your other tabs untouched. First-time approval waits up to **120 seconds** and prints a stderr hint before opening the socket.
- **Visible cursor, status pill, and safety gate:** Controlled tabs show a `[BP]` title prefix, a top-right `Blood Pilot` status pill, and a labeled pointer (`↖ Label`) that moves to the target center and checks `document.elementFromPoint` before dispatching `click`, `fill`, or `hover`. Blocked or disabled elements fail with the real JS error message (`Error: Blocked or moved target`).
- **Tab ownership and active-tab attach:** Explicit `new` steps are tracked by target ID (capped at 3 open simultaneously, closed on failure). `use` matches an exact URL, and `active` (or `use` without `url`) attaches to whichever tab you currently have focused in Brave.

### Which engine reads a page

`markdown`, `read`, `text`, `links`, `scrape`, `images`, `tables` and `batch` try `blood-browser` first. A page that fails there, or comes back empty, is read again in headless Chrome, which also waits up to `6 s` for a given selector.

- In a `batch` only those pages are retried. Order is kept, and rows read by Chrome carry `"engine":"chrome"`.
- A page neither engine can read gets its own row, `{"url","error":{"code":"failed","message"}}`, and the exit code is `1`. The other pages are still returned.
- A "prove you are human" page is reported as `Bot check`, never returned as the site's content, and never bypassed. Open such a site in your own browser with `task brave`.

## MCP server (fastest way to drive your own browser)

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

## Warm calls compared

One already-open local page in headless Chrome, median, same harness and machine (`2026-12-30`, Windows 11):

| Tool | Read title | Snapshot | Click |
| --- | --- | --- | --- |
| Raw CDP (the floor) | `0.8 ms` | | `6.9 ms` |
| **`blood-pilot mcp`** | **`2.7 ms`** | **`6 ms`** | **`110 ms`** (`fast`), `480 ms` with the visible cursor |
| Playwright library | `1.3 ms` | `14.9 ms` | `21.1 ms` |
| Playwright MCP | `513 ms` | `18.6 ms` | `539 ms` |
| Chrome DevTools MCP | `220 ms` (`114 ms` without DOM wait) | `30.6 ms` | `242 ms` |
| Playwright CLI | `1,136 ms` | `663 ms` | `1,177 ms` |
| `blood-pilot task brave` (CLI) | `120 ms` | `120 ms` | `140 ms` (`fast`), `510 ms` with the visible cursor |

A `blood-pilot mcp` click waits until the page has been quiet for `80 ms` and returns the new page, so no second call is needed to see the result. The blood-pilot rows were measured again on the current build, later the same day than the other rows. The tools do not do identical work per call (each has its own waits and checks). Live Brave with many heavy tabs and real network pages were not part of this run.

## The same agent with each tool

Claude Haiku does 24 browser tasks three times with each MCP server (`2026-12-30`, Windows 11, headless Chrome, code grades the answers). Tasks, rules and limits: [bench/README.md](bench/README.md).

| MCP server | Solved | Tool calls | Input tokens |
| --- | --- | --- | --- |
| **blood-pilot** | `71/72` | **`167`** | **`740,632`** |
| Playwright MCP | `72/72` | `495` | `4,345,202` |
| Chrome DevTools MCP | `72/72` | `520` | `7,336,126` |

blood-pilot's one miss counted the right number of books but wrapped it in sentences where only the number was asked. The other two were measured earlier the same day, not side by side with this build.

## Measured benchmarks (`v1.0.0.0`, scraping)

Measured on Windows 11 against a local HTTP test server (Blood `0.0.25`, `blood-browser 0.1.12`, same Chrome binary):

| Check | Result | Notes |
| --- | --- | --- |
| Binary size (`blood build --release --opt 3`) | `881,152` bytes (`860.5 KiB`) | Single exe, native WebSocket CDP + hybrid `-j 16` router |
| `blood-pilot batch 100 read .sub` | **`0.545 s`** (`100/100`) | Hybrid `blood-browser -j 16` with `--selector` (`~72×` faster than Chrome `39.31 s`) |
| `blood-pilot batch 100 scrape .item data-k` | **`0.559 s`** (`100/100`) | Hybrid `blood-browser extract --spec -j 16` |
| `blood-pilot batch 100 markdown` | **`0.814 s`** (`100/100`) | Hybrid `blood-browser -j 16` (`~14×` faster than Playwright `j=4` `11.37 s`) |
| `blood-pilot scrape` (single URL + attr) | **`0.136 s`** | Clean JSON (`{"items":["v1","v2"]}`) |
| `blood-pilot images` (single URL) | **`0.200 s`** | Clean JSON array (`2.745 s` forced Chrome fallback, `13.7×` faster) |
| `blood-pilot screenshot` (single URL) | **`0.226 s`** | `10,406` B PNG (`blood-browser` fast-path) |
| `blood-pilot pdf` (single URL) | **`0.183 s`** | `7,033` B PDF (`blood-browser` fast-path) |
| `blood-pilot eval` (single URL) | **`0.186 s`** | Direct JS expression evaluation |
| `blood-pilot read` async `fetch` SPA | **`0.164 s`** | Returns `SPA_OK:payload42` |
| `blood-pilot markdown` `quotes.toscrape.com/js/` | **`1.563 s`** | Real external JS-rendered site (`1,704` B) |
| `blood-pilot task <PORT>` warm form (`fast`) | **`0.693 s`** | Native Blood WebSocket, full process (`new` + `snapshot` + `fill` + `click` + `eval`) |
| Blocked modal click (`task <PORT>`) | **`0.483 s`**, `rc=1` | Prints `Error: Blocked or moved target` |
| `blood-pilot session status` | **`119.9 ms`** | Native Blood HTTP client (earlier idle run: `38 ms`) |
| Integration suite (`python verify.py`) | **`PASS`** (`13 s`) | 25 opened / 24 closed, cursor check, failure cleanup, original tabs preserved |
| Leaked `%TEMP%\blood-agent-*` dirs | **`0`** | Verified after QA runs |

Comparison baselines from earlier runs on the same machine:

- `playwright-core` `j=4` (100 pages): `11.37 s` (`100/100`, seq: `11.62 s`).
- `playwright-core` form fill + click: `0.49 s` warm in-page, `3.54 s` cold.
- `blood-pilot` forced Chrome `batch 100 read`: `39.31 s` (`100/100`).

Where each tool wins: `blood-pilot` wins bulk scraping, CSS extraction, images, screenshots, PDFs, async SPAs, and live Brave human-in-the-loop control with `[BP]` tab badges and safety checks. For repeated in-page actions use `blood-pilot mcp` (table above); the one-shot CLI still pays a process start per command. Note: `blood-browser` on Windows does not expose `serve --cdp` (WSL only), so interactive Chrome CDP runs through `cdp.blood`.

## Usage

```powershell
# Single-URL extraction & capture
blood-pilot markdown https://quotes.toscrape.com/
blood-pilot read https://example.com/ main
blood-pilot metadata https://quotes.toscrape.com/
blood-pilot scrape https://quotes.toscrape.com/ .author
blood-pilot scrape https://example.com/ a.item href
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

# MCP server over stdio (live Brave, or a debugging port)
blood-pilot mcp
blood-pilot mcp 9222

# Optional env vars
$env:BLOOD_PILOT_JOBS = "16"        # 1..64 parallel pages for batch fast-path
$env:BLOOD_PILOT_ENGINE = "chrome"  # force Chrome CDP instead of blood-browser fast-path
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

## Build and test

Requires Node.js (to bundle `transport.blood` from `transport.ps1` and `page.js`) and the Blood compiler:

```powershell
node build.cjs
blood build --release --opt 3 .
Copy-Item blood_agent.exe blood-pilot.exe -Force
python verify.py
```

## License

MIT

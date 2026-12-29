![Blood Pilot](assets/banner.svg)

# Blood Pilot

A Windows browser automation and web scraping CLI written in [Blood](https://github.com/context-dot-dev/blood). It compiles to a single `881,152`-byte (`860.5 KiB`) executable (`blood-pilot.exe`) with:

- A native Blood RFC 6455 WebSocket CDP client (`cdp.blood`) for `task <PORT>`.
- Direct native HTTP for `session status`/`stop` and warm `task brave` calls.
- A hybrid `blood-browser` fast-path (`-j 16`, tunable via `BLOOD_PILOT_JOBS`) for headless extraction, CSS `scrape`, `images`, `screenshot`, `pdf`, `eval`, and `batch` runs (`BLOOD_PILOT_ENGINE=chrome` overrides).
- A PowerShell fallback used only to spawn detached Chrome or start the persistent Brave bridge daemon.

At runtime, it runs without Node.js, Python, Playwright, or Puppeteer.

## For humans and agents

Both humans and AI agents share the same workflow:

- **Isolated headless mode:** `blood-pilot markdown|read|scrape|images|links|tables|metadata|screenshot|pdf|eval <url>` and `batch <urls.txt> <op>` run through the `blood-browser` fast-path (or fall back automatically to isolated headless Chrome, temp profile deleted on exit).
- **Live Brave control:** `blood-pilot task brave <plan.json>` connects once through a persistent local bridge (`blood-pilot session status` / `session stop`) so your running Brave (`brave://inspect/#remote-debugging`) stays attached across commands while leaving your other tabs untouched. First-time approval waits up to **120 seconds** and prints a stderr hint before opening the socket.
- **Visible cursor, status pill, and safety gate:** Controlled tabs show a `[BP]` title prefix, a top-right `Blood Pilot` status pill, and a labeled pointer (`↖ Label`) that moves to the target center and checks `document.elementFromPoint` before dispatching `click`, `fill`, or `hover`. Blocked or disabled elements fail with the real JS error message (`Error: Blocked or moved target`).
- **Tab ownership and active-tab attach:** Explicit `new` steps are tracked by target ID (capped at 3 open simultaneously, closed on failure). `use` matches an exact URL, and `active` (or `use` without `url`) attaches to whichever tab you currently have focused in Brave.

## Measured benchmarks (`v1.0.0.0`)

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

Where each tool wins: `blood-pilot` wins bulk scraping, CSS extraction, images, screenshots, PDFs, async SPAs, and live Brave human-in-the-loop control with `[BP]` tab badges and safety checks. Playwright stays slightly faster when keeping a single warm headless Chrome page open for raw in-page form loops (`0.49 s` vs `0.693 s` full CLI process). Note: `blood-browser` on Windows does not expose `serve --cdp` (WSL only), so interactive Chrome CDP runs through `cdp.blood`.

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
blood-pilot pdf https://example.com/ page.pdf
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

Supported ops: `new`, `use`, `active` (currently focused tab), `goto`, `back`, `wait` (`selector` or `ms`), `read`, `text`, `markdown`, `html`, `links`, `images`, `tables`, `metadata`, `snapshot` (`@e1` refs), `scrape` (`fields` or `attribute`), `click`, `fill`, `select` (`value` or `label`), `hover`, `press`, `scroll`, `eval`, `screenshot` (absolute PNG path).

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

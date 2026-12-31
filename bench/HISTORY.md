# Earlier measurements

These tables describe earlier builds and test setups. See the [current comparison](../README.md#performance) for complete workflow timings.

## Historical warm calls compared

One already-open local page in headless Chrome, median, same harness and machine (`2026-12-30`, Windows 11):

| Tool | Read title | Snapshot | Click |
| --- | --- | --- | --- |
| Raw CDP (the floor) | `0.8 ms` | | `6.9 ms` |
| **`blood-pilot mcp`** | **`2.3 ms`** | **`6.7 ms`** | **`108.3 ms`** (headless default), `492 ms` with `fast:false` |
| Playwright library | `1.3 ms` | `14.9 ms` | `21.1 ms` |
| Playwright MCP | `513 ms` | `18.6 ms` | `539 ms` |
| Chrome DevTools MCP | `220 ms` (`114 ms` without DOM wait) | `30.6 ms` | `242 ms` |
| Playwright CLI | `1,136 ms` | `663 ms` | `1,177 ms` |
| `blood-pilot task brave` (CLI) | `120 ms` | `120 ms` | `140 ms` (`fast`), `510 ms` with the visible cursor |

A `blood-pilot mcp` click waits until the page has been quiet for `80 ms` and returns the new page, so no second call is needed to see the result. The MCP row uses 11 measured calls per operation after three warm-ups on a numeric port. Other rows are earlier measurements. The tools do not do identical work per call (each has its own waits and checks). Live Brave with many heavy tabs and real network pages were not part of this run.

## The same agent with each tool

Claude Haiku does 24 browser tasks three times with each MCP server (`2026-12-30`, Windows 11, headless Chrome, code grades the answers). Tasks, rules and limits: [agent benchmark](README.md).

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

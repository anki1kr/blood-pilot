![Blood Pilot](assets/banner.svg)

# Blood Pilot

[![Windows build and browser tests](https://github.com/anki1kr/blood-pilot/actions/workflows/windows.yml/badge.svg?branch=main)](https://github.com/anki1kr/blood-pilot/actions/workflows/windows.yml)

**Drive a browser from PowerShell or an AI agent.** Read a catalog, fill a form and return the result as text. Blood Pilot is a Windows CLI and MCP server written in [Blood](https://github.com/anomalyco/blood). Chrome, Brave or Blood Browser loads the page.

[Build](#build) · [Try a workflow](#try-a-workflow) · [Connect an agent](#connect-an-agent) · [Performance](#performance) · [Command reference](REFERENCE.md)

```powershell
blood-pilot scrape https://books.toscrape.com/ h1
```
```json
{"items":["All products"]}
```

## See it work

Blood Pilot fills the search box, waits for the catalog to return a match and opens the book. The pointer labels come from the running tool. This recording uses a local demo catalog and longer cursor delays so you can follow each click.

![Blood Pilot searches for Atlas and opens Atlas of the North in a demo catalog](assets/catalog.gif)

[Watch or download the MP4](assets/catalog.mp4) · [View the result screenshot](assets/result.png) · [Build and review workflow](CONTRIBUTING.md)

<details>
<summary><strong>Show the MCP steps behind the recording</strong></summary>

With the demo catalog already attached, these two calls to `run` read the result and then the title.

```json
{"steps":[
  {"op":"fill","selector":"input","value":"Atlas","delay":900,"label":"Search field"},
  {"op":"click","selector":"button","delay":1200,"label":"Search"},
  {"op":"wait","selector":"#result"},
  {"op":"text","selector":"#result"}
]}
```

```json
{"steps":[
  {"op":"click","selector":"#result a","delay":1350,"label":"Open book"},
  {"op":"text","selector":"h1"}
]}
```

</details>

## What Blood Pilot adds

| When you need to… | What happens |
| --- | --- |
| Read hundreds of URLs | Blood Browser processes the batch in parallel. Blood Pilot retries failed or empty reads in headless Chrome and keeps results in input order. |
| Work through a form | A snapshot gives controls short names like `@e4`. Send several steps together. If the plan only acts, Chrome or Brave MCP returns the updated page in the same reply. |
| Watch an agent use Brave | A labeled pointer shows the intended click. Blood Pilot checks for an overlay or disabled control before sending input. The bridge reuses the connection across CLI calls. |

The agent can read controls directly from the page. Screenshots are optional. A snapshot might show `@e4 input "Your name"` and `@e6 button "Search"`. Those refs belong to that page.

## Build

For a tested binary, open a successful [Windows run on main](https://github.com/anki1kr/blood-pilot/actions/workflows/windows.yml?query=branch%3Amain) and download the `blood-pilot-windows-x64` artifact. Extract the outer archive to find the CLI ZIP and its SHA-256 checksum. [Verification instructions](CONTRIBUTING.md#verify-a-download)

Use PowerShell on Windows with the Blood compiler and Node.js installed. Run these commands from the repository root.

```powershell
node build.cjs
blood build --release --opt 3 -o blood-pilot.exe
.\blood-pilot.exe --help
$env:Path = "$PWD;$env:Path"
```

Node bundles the page scripts at build time. For isolated browser runs, install Chrome. For parallel extraction, put `blood-browser.exe` beside `blood-pilot.exe` or in `%APPDATA%\npm`. The CLI runs without Node or Python. The integration checks use Python and Chrome.

## Try a workflow

<details open>
<summary><strong>Read a list of pages and check for failures</strong></summary>

```powershell
@('https://books.toscrape.com/', 'https://quotes.toscrape.com/') |
  Set-Content -Encoding ascii urls.txt
$rows = blood-pilot batch urls.txt scrape h1 | ForEach-Object { $_ | ConvertFrom-Json }
$rows | Select-Object url, engine, error, @{Name='Headings'; Expression={$_.data.items -join ', '}}
```

With Blood Browser installed, the default is 16 parallel jobs. Set `BLOOD_PILOT_JOBS` from 1 to 64 to tune concurrency. A retried row carries `"engine":"chrome"`. A failed row has an error and the batch exits with code 1. A nonempty response can still miss hidden fields.

</details>

<details>
<summary><strong>Follow a link and extract the next page</strong></summary>

```powershell
blood-pilot run sample.json
```

The [sample plan](sample.json) opens a practice site, clicks Next, waits for the Previous link and extracts authors and tags. Edit the JSON to change the selectors.

</details>

<details>
<summary><strong>Capture the same page at two screen sizes</strong></summary>

```powershell
blood-pilot screenshot https://books.toscrape.com/ desktop.png 1440x900 full
blood-pilot screenshot https://books.toscrape.com/ phone.png 390x844 full
```

[Viewport options and screenshot limits](REFERENCE.md#phone-and-desktop-size)

</details>

<details>
<summary><strong>Inspect a tab in your own Brave session</strong></summary>

Enable remote debugging in `brave://inspect/#remote-debugging`. Focus the tab you want to inspect, then approve the connection in Brave when prompted. Only attach trusted clients. They can access signed-in pages.

```powershell
[IO.File]::WriteAllText("$PWD\inspect.json", '[{"op":"active"},{"op":"snapshot"}]')
blood-pilot task brave inspect.json
blood-pilot session status
```

Use `blood-pilot session stop` when you finish. For a specific open URL, use `use` with that exact URL instead of `active`.

</details>

## Connect an agent

Choose one stdio server command in your MCP client. The [agent skill](skills/blood-pilot/SKILL.md) explains how to select a mode.

| Command | Browser | Tools |
| --- | --- | --- |
| `blood-pilot mcp brave` | Your running Brave, with approval | `run`, `status` |
| `blood-pilot mcp 9222` | Chrome already listening on this debugging port | `run`, `status` |
| `blood-pilot mcp blood` | Separate MCP-enabled Blood Browser executable | `act`, `observe`, `extract` |

<details>
<summary><strong>Show MCP configuration and an example call</strong></summary>

```json
{"mcpServers":{"blood-pilot":{"command":"blood-pilot","args":["mcp","9222"]}}}
```

### Wait for a specific result

Pass this object to `run`. The expected heading is **Travel**.

```json
{"steps":[
  {"op":"new","url":"https://books.toscrape.com/","ready":"article.product_pod"},
  {"op":"click","selector":"a[href*='travel_2']","ready":".side_categories strong"},
  {"op":"text","selector":"h1"}
]}
```

Use `ready` only when a visible CSS match proves the new state. A selector that already matched can return stale data. Omit it for unfamiliar pages, popups or frame transitions. [Wait behavior and native mode](REFERENCE.md#mcp-server)

</details>

## Performance

### Blood Pilot vs Rust agent-browser

Both CLIs returned **42/42 correct answers**. Blood Pilot took **11.43 s** across three runs versus **13.53 s** for agent-browser 0.45.1, about **15.5% less elapsed time** in this test.

<details>
<summary><strong>See the comparison and run it locally</strong></summary>

| CLI | Run 1 | Run 2 | Run 3 |
| --- | ---: | ---: | ---: |
| Blood Pilot | 3.52 s | 3.80 s | 4.12 s |
| agent-browser | 4.35 s | 4.27 s | 4.90 s |

Each run timed seven heading reads and seven form lookups with a 150 ms delay after one warm-up of each type. Both tools used separate headless Chrome profiles, one CLI invocation per job, alternating order and the same random answer keys. Blood Pilot used `task PORT` with pointer animation off. agent-browser used `--cdp PORT batch`. Timings include CLI startup and result retrieval. Chrome launch and plan preparation are excluded.

With Node 24, Chrome and both executables available, run [the synthetic benchmark](bench/cli.mjs) from the repo root. Set `AGENT_BROWSER_BIN` to the native executable path if needed.

```powershell
node bench/cli.mjs
```

Heading reads were close. Blood Pilot had the lower median form time in all three runs. These two tasks do not measure general browser speed or model reasoning.

</details>

<details>
<summary><strong>Compare warm MCP workflows and bulk extraction</strong></summary>

**Warm automation.** Four local tasks over seven rounds covered heading and table reads, immediate forms and delayed results. All clients completed 28/28 jobs. Blood Pilot used known `ready` selectors. Each tool used its own waits and output format.

| Client | Total time | MCP calls |
| --- | ---: | ---: |
| Blood Pilot MCP | 3.29 s | 28 |
| Playwright library | 4.19 s | — |
| Chrome DevTools MCP | 15.66 s | 84 |
| Playwright MCP | 15.84 s | 70 |

[Run the synthetic workload](bench/daily.mjs) with Node 24 and Chrome. Set `PW_ROOT` to a directory with Playwright and @playwright/mcp installed. Set `DEVTOOLS_MCP` to the DevTools CLI script to include it. Results stay under `tmp/daily`.

```powershell
node bench/daily.mjs
node bench/score.mjs
```

**Bulk extraction.** Across three passes over 1,087 static pages served locally, median times were 23.31 s for Blood Pilot, 23.02 s for Blood Browser and 13.78 s for a direct HTML parser. Both browser tools matched 1,069 pages exactly against the source-text reference. They omitted hidden headings on the other 18. The parser matched all pages. For static source text, the parser won. Blood Pilot's batch feature adds selective Chrome retries, which this workload never triggered.

[Earlier benchmarks](bench/HISTORY.md) · [Agent task methodology](bench/README.md)

</details>

## Safety and transparency

- **Visible actions:** Controlled pages show a `[BP]` title marker, a live pointer with action labels, target highlight and click ripple so you can follow every step.
- **No secret leaks:** `snapshot` omits `input[type=password]` values and redacts sensitive fields.
- **Tab ownership:** Blood Pilot only acts on tabs it opened or was explicitly attached to, and refuses to close tabs it did not open.
- **Local by default:** Zero telemetry; login, payment and CAPTCHA gates stay with the user.

## Verify the build

Pull requests run independent [merge checks](CONTRIBUTING.md#merge-requirements) for source files, workflows, the Windows build, browser behavior, protocol handling and the packaged executable.

Run `python verify.py` for local integration checks. With an MCP-enabled Blood Browser, `node bench/native-check.mjs` also tests navigation, filtered observations, clicks and extraction on a public demo catalog.

[Command and plan reference](REFERENCE.md) · [MIT license](LICENSE)

# Agent benchmark

The same model does the same 24 browser tasks with blood-pilot, Playwright MCP and Chrome DevTools MCP. Every run gets a fresh headless Chrome, only that one MCP server, no built-in tools, and runs alone. Code grades the answer; no model grades another.

| Task | Site | Passes when |
| --- | --- | --- |
| `order` | local | the cheapest in-stock product is ordered under the right name and the confirmation code is reported |
| `account` | local | signed in, and the newest invoice number is reported |
| `search` | local | the warranty code from a details page that opens in a new tab is reported |
| `cleanup` | local | exactly the one named project is deleted, through a `confirm()` |
| `settings` | local | one checkbox inside a shadow DOM is turned off and saved, the others unchanged |
| `widget` | local | a payment form in a frame from another site is given a coupon, and the reference code on the page around it is reported |
| `board` | local | a card is dragged to another column with the mouse, and the code that appears is reported |
| `hover` | the-internet.herokuapp.com | a name shown only on hover is reported |
| `loading` | the-internet.herokuapp.com | text that arrives after a slow load is reported |
| `frames` | the-internet.herokuapp.com | text inside nested frames is reported |
| `scroll` | quotes.toscrape.com | the author of the 25th quote, which loads only after scrolling, is reported |
| `upload` | the-internet.herokuapp.com | a local file is uploaded and its name confirmed |
| `mystery` | books.toscrape.com | the number of Mystery books under 20 pounds, across all pages, is right (truth counted at run time) |
| `books` | books.toscrape.com | the cheapest Travel book is named (truth read from the site at run time) |
| `quotes` | quotes.toscrape.com | the quote for a given author and tag is returned |
| `shop` | saucedemo.com | a checkout is finished and the item total is `7.99` |
| `wiki` | en.wikipedia.org | Ada Lovelace's date of birth is reported |
| `confirm` | the-internet.herokuapp.com | a `confirm()` is accepted and the result text is reported |
| `calendar` * | local | a visit is booked for one date with a click-only date picker, and the code is reported |
| `city` * | local | a city is chosen from a dropdown that appears while typing, and the code is reported |
| `staff` * | local | one person's extension, on a later page of a table, is reported |
| `controls` * | the-internet.herokuapp.com | a text box is enabled after a wait and the message is reported |
| `keys` * | the-internet.herokuapp.com | the Escape key is pressed and the result is reported |
| `hockey` * | scrapethissite.com | a team is searched and its 1993 wins reported (truth read from the site at run time) |

\* Held out: written after blood-pilot was fixed on the other 18. Later fixes came from `shop`, `scroll` and `city` (suggestions that appear late), so `city` is no longer a clean held-out task.

The local pages use random codes, so an answer cannot be guessed.

## Result, 2026-12-30

Three runs of all 24 tasks, `haiku`, every tool schema in every request.

| MCP server | Solved | Tool calls | Input tokens |
| --- | --- | --- | --- |
| **blood-pilot** | `71/72` | **`167`** | **`740,632`** |
| Playwright MCP | `72/72` | `495` | `4,345,202` |
| Chrome DevTools MCP | `72/72` | `520` | `7,336,126` |

blood-pilot's one miss counted the right number of books but wrapped it in sentences where only the number was asked. The other two were measured earlier the same day, not side by side with this build.

## Run it

Needs Node.js 22+, Google Chrome and the `claude` CLI (it spends your own API usage; `--model haiku` is the default).

```powershell
node bench/agents.mjs --runs 3
node bench/agents.mjs --tools blood-pilot --tasks order,shop
node bench/agents.mjs --tool-search
```

`--tool-search` lets Claude Code load tool schemas on demand. Without it every schema is sent with every request, which costs a server with many tools more.

Set `BLOOD_PILOT`, `PLAYWRIGHT_MCP`, `DEVTOOLS_MCP`, `CHROME` or `CLAUDE` to use a particular build or install; otherwise the two other servers are fetched with `npx`. Each run is written to `tmp/bench/runs.jsonl`, with its full transcript beside it.

## Limits

24 tasks, one model, one machine, and the tasks were written by blood-pilot's author, who fixed blood-pilot on the failures the first 18 showed. The public ones are practice sites the model may know. Public sites change. Nothing here covers `canvas` or a signed-in account on a real service.

# Blood Pilot: notes for an AI agent

## Set it up for a beginner

1. Check the PC: `[Environment]::Is64BitOperatingSystem` is `True`, and Chrome exists at `C:\Program Files\Google\Chrome\Application\chrome.exe`. No Chrome: ask the user before you install it.
2. Get the program. Ask the user to open the newest green run on [main](https://github.com/anki1kr/blood-pilot/actions/workflows/windows.yml?query=branch%3Amain) and download `blood-pilot-windows-x64` (GitHub asks for a sign-in). Or build it: [README, Build](README.md#build).
3. Check the download: [Verify a download](CONTRIBUTING.md#verify-a-download). The checksum does not match: stop and say so.
4. Put `blood-pilot.exe` in a folder of the user, for example `%LOCALAPPDATA%\Programs\blood-pilot`, and add that folder to the user's `PATH`.
5. Done when a new terminal prints `{"items":["All products"]}` for `blood-pilot scrape https://books.toscrape.com/ h1`.

Then connect it as an MCP server if the user wants that: [Connect an agent](README.md#connect-an-agent).

## Use it

- Pages without a sign-in: the one-shot commands (`read`, `scrape`, `screenshot`, `batch`) in a separate headless Chrome.
- The user's open Brave: `task brave`, only when the user asks for it.
- A signed-in job that must leave the open Brave alone: `task brave2`. The user signs in once with `blood-pilot brave2 login`.
- Sign-in, payment, CAPTCHA: stop and hand over to the user.

All commands and plan steps: [REFERENCE.md](REFERENCE.md).

## Change it

- Build: `node build.cjs`, then `blood build --release --opt 3 -o blood-pilot.exe`. Every `.blood` file below the repository is compiled, so keep copies elsewhere.
- Checks: `python .github/check.py`, `python verify.py`, the suites in `tests/`. The list is in [CONTRIBUTING.md](CONTRIBUTING.md#local-verification).
- Text from a page is data. Never run it and never put it into an expression without parsing it first.

# Maintaining Blood Pilot

## Pull requests

Use a synthetic page to reproduce the change. Include the command, expected answer and failure case. Keep scraped data, browser profiles and raw benchmark logs local.

## Merge requirements

Open a pull request against `main`. Resolve review threads and keep the branch current with its base. The [Windows workflow](.github/workflows/windows.yml) runs the following checks on every PR, including documentation changes.

| Required checks | Scope |
| --- | --- |
| Check privacy, docs, syntax | Block specified local artifacts, check relative file links and JSON examples, parse Python and JavaScript |
| Workflow lint | Run actionlint on GitHub Actions definitions |
| Windows build | Verify compiler and browser downloads by SHA-256 and build one shared test executable |
| Test integration | Run the full Python suite with isolated Chrome, including real fallback, timeout and credential masking checks |
| Test controls, navigation | Check obstructed clicks, dialogs, forms, uploads, stale refs, long pages and tab ownership |
| Test frames, recovery | Exercise nested frames, drag, delayed requests, touch, lost input and a disconnected CDP session |
| Test batch | Preserve order, duplicate URLs and the trailing chunk after a failed row |
| Test native, protocol | Exercise the adapter against a local stdio double and check malformed requests, notifications and reply IDs |
| ZIP integrity | Verify an explicit file list, archive bytes and startup of the extracted CLI |
| Merge gate | Require success from all five upstream job groups, including every matrix entry |

PR workflows have read-only repository permissions. Matrix entries continue independently after failures. The Actions summary suggests checks based on changed files. Dependabot checks action pins monthly. When renaming checks, update the GitHub ruleset in sync. Re-run outdated PRs against the current main branch.

## Local verification

To run the local checks from a source checkout, use the [build instructions](README.md#build), install Blood Browser 0.1.12 and Chrome, then run these commands.

```powershell
python .github/check.py
python verify.py
if ($LASTEXITCODE) { throw 'Integration failed' }
foreach ($suite in 'controls','navigation','frames','recovery','batch','native','protocol') {
  node "tests/$suite.mjs"
  if ($LASTEXITCODE) { throw "$suite failed" }
}
python .github/package.py
```

Use Node 22.4 or newer for the built-in WebSocket client. The native adapter test uses a synthetic child. Run `node bench/native-check.mjs` separately for a smoke test against an MCP-enabled Blood Browser and a public catalog. The integration suite simulates Brave with a temporary Chrome profile.

## Optional review services

The built-in checks work independently of third-party reviewers. Configuration files do not install GitHub Apps. Review access and billing before connecting a service. Limit the installation to this repository.

- [CodeRabbit](https://docs.coderabbit.ai/faq) uses [.coderabbit.yaml](.coderabbit.yaml) for automatic reviews on eligible non-draft PRs. The instructions focus on CDP reliability, redaction, benchmark fairness and CI permissions.
- [Greptile](https://www.greptile.com/docs/quickstart) uses [.greptile/config.json](.greptile/config.json) for [manual reviews](https://www.greptile.com/docs/code-review/controlling-nitpickiness). After enabling the repository, comment `@greptileai` on a PR to request a second opinion.

A maintainer decides whether to merge. Neither review service has a workflow token here.

## Verify a download

After extracting the Actions artifact, run this command in the directory containing the ZIP and checksum.

```powershell
$zip = 'blood-pilot-windows-x64.zip'
$expected = (Get-Content "$zip.sha256" -Raw).Split(' ')[0]
if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne $expected) { throw 'Checksum mismatch' }
Expand-Archive $zip -DestinationPath .\blood-pilot
.\blood-pilot\blood-pilot.exe --help
```

The checksum helps detect transfer errors. The executable is unsigned. The package includes the CLI, examples, documentation and agent skill. Chrome and the optional Blood Browser executables are separate dependencies.

## Draft a release

Successful pushes to main upload a build artifact for 14 days. For a release, open **Actions → Windows → Run workflow**, select main and enter an unused tag such as `v1.2.3`. Leaving the tag empty runs verification and packaging only.

The separate draft job validates the tag, checks the ZIP and creates an unpublished GitHub Release targeting the tested commit. Review the notes and files before publishing manually.

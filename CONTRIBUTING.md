# Maintaining Blood Pilot

## Pull requests

Use a synthetic page to reproduce the change. Include the command, expected answer and failure case. Keep scraped data, browser profiles and raw benchmark logs local.

The [Windows workflow](.github/workflows/windows.yml) checks tracked files, Markdown examples, local links and JavaScript syntax. It verifies the SHA-256 of the compiler and Blood Browser downloads, builds the CLI and runs `verify.py` against isolated Chrome. The Actions summary suggests checks based on the files in the PR. PR jobs have read-only repository permissions. Dependabot checks action pins monthly.

To run the local checks from a source checkout, use the [build instructions](README.md#build), install Blood Browser 0.1.12 and Chrome, then run these commands.

```powershell
python .github/check.py
python verify.py
```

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

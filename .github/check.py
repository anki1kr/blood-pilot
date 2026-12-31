"""Check committed docs and files, then highlight review areas in the Actions summary."""
import json
import os
from pathlib import Path
import re
import subprocess

def git(*args):
    return subprocess.check_output(['git', *args]).decode('utf-8').rstrip('\0').split('\0')

files = set(git('ls-files', '-z'))
errors = []
for name in sorted(files):
    path = Path(name)
    if (name.startswith(('tmp/', '.env', 'bench/projects.')) or
            path.suffix.lower() in {'.csv', '.exe', '.jsonl', '.log', '.pem', '.zip'} or
            re.fullmatch(r'bench/(?:[\w-]+-)?results\.json', name)):
        errors.append('Local data or binary in the Git index')
    if path.suffix in {'.mjs', '.cjs', '.js'}:
        subprocess.run(['node', '--check', str(path)], check=True)
    if path.suffix == '.json':
        json.loads(path.read_text(encoding='utf-8'))
    if path.suffix == '.md':
        text = path.read_text(encoding='utf-8')
        for block in re.findall(r'^\x60{3}json\n(.*?)^\x60{3}', text, re.S | re.M):
            json.loads(block)
        for link in re.findall(r'\]\(([^ )]+)\)', text):
            rel = link.split('#')[0]
            if rel and '://' not in rel:
                dest = Path(os.path.normpath(path.parent / rel)).as_posix()
                if dest not in files:
                    errors.append('Broken local documentation link')
        if text.count('<details') != text.count('</details>'):
            errors.append('Unbalanced collapsible sections')

if errors:
    raise SystemExit('\n'.join(errors))
print('Tracked file, JavaScript, JSON and Markdown checks passed')
if os.environ.get('GITHUB_EVENT_NAME') == 'pull_request':
    event = json.loads(Path(os.environ['GITHUB_EVENT_PATH']).read_text(encoding='utf-8'))
    base = event['pull_request']['base']['sha']
    changed = set(git('diff', '--name-only', '-z', base, 'HEAD'))
    checks = {
        'engine.blood|page.js|cdp.blood': 'Test blocked clicks, stale refs, frames and navigation recovery.',
        'native.blood|server.blood': 'Check tool errors, secret redaction and session isolation after reconnect.',
        'main.blood|transport.ps1': 'Check batch order, failed rows and Chrome fallback using a mixed batch.',
        'bench/.*': 'Check equal workloads, answer validation and aggregate-only reporting.',
        r'\.github/.*': 'Check permissions, pinned downloads and the draft release boundary.',
    }
    with open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf-8') as summary:
        print('## Review guide\n', len(changed), 'changed files\n', file=summary)
        for pattern, advice in checks.items():
            if any(re.fullmatch(pattern, name) for name in changed):
                print('-', advice, file=summary)
        print('- Verify the user-facing example against the built CLI.', file=summary)

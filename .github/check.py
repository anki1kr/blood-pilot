"""Check committed docs and files, then highlight review areas in the Actions summary."""
import argparse
import ast
import json
import os
from pathlib import Path
import re
import subprocess

def git(*args):
    return subprocess.check_output(['git', *args]).decode('utf-8').rstrip('\0').split('\0')

parser = argparse.ArgumentParser()
parser.add_argument('area', choices=['all', 'privacy', 'docs', 'syntax'], nargs='?', default='all')
area = parser.parse_args().area
files = set(git('ls-files', '-z'))
errors = []
for name in sorted(files):
    path = Path(name)
    if area in ('all', 'privacy') and (
            any(part.lower() in ('tmp', 'node_modules', '.ssh') for part in path.parts) or
            path.name.lower().startswith('.env') or name.startswith('bench/projects.') or
            path.suffix.lower() in {'.csv', '.exe', '.jsonl', '.log', '.pem', '.zip'} or
            re.fullmatch(r'bench/(?:[\w-]+-)?results\.json', name)):
        errors.append('Local data or binary in the Git index')
    if area in ('all', 'syntax') and path.suffix == '.py':
        ast.parse(path.read_bytes(), filename=name)
    if area in ('all', 'syntax') and path.suffix in {'.mjs', '.cjs', '.js'}:
        subprocess.run(['node', '--check', str(path)], check=True)
    if area in ('all', 'syntax') and path.suffix == '.json':
        json.loads(path.read_text(encoding='utf-8'))
    if area in ('all', 'docs') and path.suffix == '.md':
        text = path.read_text(encoding='utf-8')
        for block in re.findall(r'^\x60{3}json\n(.*?)^\x60{3}', text, re.S | re.M):
            json.loads(block)
        for link in re.findall(r'\]\(([^ )]+)\)', text):
            rel = link.split('#')[0]
            if rel and '://' not in rel:
                dest = Path(os.path.normpath(path.parent / rel)).as_posix()
                if dest not in files:
                    errors.append(f'Broken local documentation link in {name} to {dest}')
        if text.count('<details') != text.count('</details>'):
            errors.append('Unbalanced collapsible sections')

if errors:
    raise SystemExit('\n'.join(errors))
print(f'Checks passed for {area}')
if area in ('docs', 'all') and os.environ.get('GITHUB_EVENT_NAME') == 'pull_request':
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

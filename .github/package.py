"""Build from an allowlist, verify the bytes and run the unpacked CLI before distribution."""
import hashlib
import os
from pathlib import Path
import subprocess
import tempfile
from zipfile import ZipFile, ZIP_DEFLATED

files = [
    'blood-pilot.exe', 'LICENSE', 'sample.json', 'README.md', 'REFERENCE.md',
    'CONTRIBUTING.md', 'skills/blood-pilot/SKILL.md', 'assets/banner.svg',
    'assets/catalog.gif', 'assets/catalog.mp4', 'assets/result.png',
]
Path('tmp').mkdir(exist_ok=True)
archive = Path('tmp/blood-pilot-windows-x64.zip')
with ZipFile(archive, 'w', compression=ZIP_DEFLATED) as package:
    for name in files:
        package.write(name)
with ZipFile(archive) as package, tempfile.TemporaryDirectory() as temp:
    if package.namelist() != files or package.testzip() is not None:
        raise ValueError('Invalid release contents')
    package.extractall(temp)
    for name in files:
        if (Path(temp) / name).read_bytes() != Path(name).read_bytes():
            raise ValueError(f'Archive mismatch for {name}')
    output = subprocess.check_output([str(Path(temp) / files[0]), '--help'], cwd=temp, timeout=15)
    if b'Blood Pilot' not in output or b'batch' not in output or b'mcp' not in output:
        raise ValueError('Extracted CLI help missing expected commands')
digest = hashlib.sha256(archive.read_bytes()).hexdigest()
archive.with_suffix('.zip.sha256').write_bytes(f'{digest}  {archive.name}\n'.encode('ascii'))
print('Verified archive contents and CLI startup', digest)
if 'GITHUB_STEP_SUMMARY' in os.environ:
    with open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf-8') as summary:
        print('Verified Windows CLI ZIP SHA-256', digest, file=summary)

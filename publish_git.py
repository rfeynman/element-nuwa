#!/usr/bin/env python3
# Run these commands from /Users/wange/Coding/html/elementary_table:
#
# 1. python3 publish_git.py
#    Test and build the website, copy the files into a publishing checkout,
#    commit, and push to GitHub. GitHub Pages then deploys automatically.
#
# 2. python3 publish_git.py --dry-run
#    Test and build, then preview the files that would be uploaded.
#    Do not commit or push; the live website remains unchanged.
#
# 3. python3 publish_git.py --skip-build
#    Run only publishing steps 4-5: copy, commit, and push an existing tested
#    dist/ build. Reject missing or stale build files. Use this only after
#    completing the tests and build in steps 1-3.
#
"""Build and publish Element Nuwa to its existing GitHub Pages repository."""
import argparse
import hashlib
import json
import os
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

REPOSITORY = 'https://github.com/rfeynman/element-nuwa.git'
SITE = 'https://rfeynman.github.io/element-nuwa/'
BRANCH = 'main'
GOOGLE_FILE = 'googlea3b2da7159d02bfb.html'
ROOT_FILES = ('index.html', 'package.json', 'package-lock.json', 'tsconfig.json',
              'vite.config.ts', '.gitignore', 'publish_git.py', 'publish_flare.py', 'PUBLISHING.md')
REQUIRED_BUILD = ('index.html', 'analytics.json', 'release.json', GOOGLE_FILE,
                  'data/explorer.json', 'data/reactions.json', 'data/spectra.json')


class PublishError(Exception):
    pass


def run(command, cwd, capture=False):
    result = subprocess.run([str(value) for value in command], cwd=str(cwd),
                            text=True, stdout=subprocess.PIPE if capture else None,
                            stderr=subprocess.PIPE if capture else None)
    if result.returncode:
        detail = (result.stderr or '').strip() if capture else ''
        raise PublishError('Command failed: ' + shlex.join([str(v) for v in command]) +
                           ('\n' + detail if detail else ''))
    return result.stdout.strip() if capture else ''


def git(cwd, *arguments, capture=False):
    return run(['git', *arguments], cwd, capture)


def find_node(requested=None):
    codex_node = Path.home() / '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node'
    candidates = [requested, os.environ.get('ELEMENT_NUWA_NODE'), shutil.which('node'),
                  '/opt/homebrew/bin/node', '/usr/local/bin/node', codex_node]
    # Compatibility with the temporary runtime used while developing this project.
    candidates += [str(p) for p in sorted(Path('/private/tmp').glob('node-v*-darwin-*/bin/node'), reverse=True)]
    for value in candidates:
        if not value or not Path(value).is_file():
            continue
        result = subprocess.run([str(value), '--version'], text=True, capture_output=True)
        match = re.fullmatch(r'v(\d+)\.(\d+)\.(\d+)\s*', result.stdout)
        if result.returncode == 0 and match and tuple(map(int, match.groups())) >= (22, 16, 0):
            return str(Path(value).resolve())
    raise PublishError('Node.js 22.16+ is required. Install Node.js, or pass --node /path/to/node.')


def build_project(root, requested_node=None):
    node = find_node(requested_node)
    for entry in ('typescript/bin/tsc', 'vite/bin/vite.js'):
        if not (root / 'node_modules' / entry).is_file():
            raise PublishError('Dependencies are missing. Run npm ci in this project, then retry.')
    print('Running publisher checks and application tests...', flush=True)
    run([sys.executable, '-m', 'unittest', 'discover', '-s', 'scripts', '-p', 'test_publish*.py'], root, capture=True)
    print('Publisher checks passed.', flush=True)
    run([node, '--test', '--test-reporter=dot', *sorted((root / 'scripts').glob('test-*.mjs'))], root)
    print('Application tests passed.', flush=True)
    print('Building the production website...', flush=True)
    run([node, root / 'node_modules/typescript/bin/tsc', '-b'], root)
    run([node, root / 'node_modules/vite/bin/vite.js', 'build'], root)


def checked_files(directory):
    for path in sorted(directory.rglob('*')):
        relative = path.relative_to(directory)
        if any(part in {'.DS_Store', '__pycache__'} for part in relative.parts):
            continue
        if path.is_symlink():
            raise PublishError('Symlinks cannot be published: ' + str(path))
        if path.is_file():
            if any(part.startswith('.env') or part in {'.git', 'raw', 'staging', 'source-archive'} for part in relative.parts):
                raise PublishError('Private/source evidence cannot be published: ' + str(path))
            if path.suffix.lower() in {'.zip', '.pem', '.key', '.p12'}:
                raise PublishError('Unexpected private/archive file: ' + str(path))
            yield path, relative


def validate_build(root):
    dist = root / 'dist'
    if not dist.is_dir():
        raise PublishError('No dist/ build exists. Run this command without --skip-build.')
    files = dict((str(relative), path) for path, relative in checked_files(dist))
    for name in REQUIRED_BUILD:
        if name not in files:
            raise PublishError('Required production file is missing: dist/' + name)
    for name, path in files.items():
        relative = Path(name)
        if len(relative.parts) > 1 and relative.parts[0] not in {'assets', 'data'}:
            raise PublishError('Unexpected folder in production build: ' + name)
        if path.suffix == '.json':
            try:
                json.loads(path.read_text())
            except (ValueError, UnicodeError) as error:
                raise PublishError('Invalid production JSON: ' + name) from error
    for name in REQUIRED_BUILD[1:]:
        public = root / 'public' / name
        if not public.is_file() or public.is_symlink() or public.read_bytes() != files[name].read_bytes():
            raise PublishError('Build is stale or differs from public/: ' + name + '. Rebuild first.')
    release = json.loads(files['release.json'].read_text())
    package = json.loads((root / 'package.json').read_text())
    if release.get('appVersion') != package.get('version'):
        raise PublishError('package.json and public/release.json have different app versions.')
    for field, name in [('reactionSha256', 'data/reactions.json'), ('spectraSha256', 'data/spectra.json')]:
        if field in release and release[field] != hashlib.sha256(files[name].read_bytes()).hexdigest():
            raise PublishError('Scientific snapshot checksum differs from release.json: ' + name)
    original = root / GOOGLE_FILE
    if original.is_file() and original.read_bytes() != files[GOOGLE_FILE].read_bytes():
        raise PublishError('Google verification HTML differs from the original file.')
    built = files['index.html'].stat().st_mtime_ns
    inputs = list((root / 'src').rglob('*')) + [root / name for name in ROOT_FILES[:5]]
    if any(path.is_file() and path.stat().st_mtime_ns > built for path in inputs):
        raise PublishError('Source files are newer than dist/. Rebuild before publishing.')
    html = files['index.html'].read_text()
    for asset in re.findall(r'(?:src|href)=[\"\']\./(assets/[^\"\']+)', html):
        if asset not in files:
            raise PublishError('The HTML references a missing built asset: ' + asset)
    return files


def copy_tree(source, destination):
    for path, relative in checked_files(source):
        target = destination / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(path, target)


def prepare_checkout(root, checkout, files):
    # Publish application code and packaged data, never this workspace's docs/.
    for directory in ('src', 'public'):
        destination = checkout / directory
        if destination.is_symlink():
            raise PublishError('Managed checkout folder is a symlink: ' + directory)
        if destination.exists():
            shutil.rmtree(destination)
        copy_tree(root / directory, destination)
    for name in ROOT_FILES:
        source = root / name
        if source.is_file():
            if source.is_symlink():
                raise PublishError('A source file is a symlink: ' + name)
            shutil.copy2(source, checkout / name)
    scripts = checkout / 'scripts'
    scripts.mkdir(exist_ok=True)
    for source in [*sorted((root / 'scripts').glob('test-*.mjs')), *sorted((root / 'scripts').glob('test_publish*.py'))]:
        if source.is_file():
            if source.is_symlink():
                raise PublishError('A test file is a symlink: ' + str(source))
            shutil.copy2(source, scripts / source.name)
    manifests = root / 'data/manifests'
    if manifests.is_dir():
        copy_tree(manifests, checkout / 'data/manifests')
    docs = checkout / 'docs'
    docs.mkdir(exist_ok=True)
    for name, source in files.items():
        destination = docs / name
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, destination)
    (docs / '.nojekyll').touch()
    # Keep previous hashed assets available to browsers with a cached old index.
    readme = checkout / 'README.md'
    if readme.exists() and (root / 'PUBLISHING.md').exists() and '(PUBLISHING.md)' not in readme.read_text():
        readme.write_text(readme.read_text().rstrip() + '\n\n[Publish this website yourself](PUBLISHING.md).\n')


def push(cwd):
    gh = shutil.which('gh')
    command = ['git']
    remote = git(cwd, 'remote', 'get-url', 'origin', capture=True)
    if gh and remote.startswith('https://github.com/'):
        authenticated = subprocess.run([gh, 'auth', 'status', '--hostname', 'github.com'],
                                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0
        if authenticated:
            command += ['-c', 'credential.helper=', '-c',
                        'credential.helper=!' + shlex.quote(gh) + ' auth git-credential']
    # Never force-push: another person's concurrent update must not be overwritten.
    run([*command, 'push', 'origin', 'HEAD:' + BRANCH], cwd)


def publish_project(root, repository=REPOSITORY, dry_run=False, build=True,
                    message=None, node=None):
    root = Path(root).resolve()
    if not shutil.which('git'):
        raise PublishError('Git is required.')
    if build:
        build_project(root, node)
    files = validate_build(root)
    print('Destination: ' + repository + ' (' + BRANCH + ':/docs)', flush=True)
    with tempfile.TemporaryDirectory(prefix='element-nuwa-publish-') as temporary:
        checkout = Path(temporary) / 'repository'
        git(root, 'clone', '--single-branch', '--branch', BRANCH, repository, str(checkout))
        prepare_checkout(root, checkout, files)
        paths = ['docs', 'src', 'public', 'scripts', *[name for name in ROOT_FILES if (checkout / name).exists()]]
        if (checkout / 'README.md').exists():
            paths.append('README.md')
        if (checkout / 'data/manifests').exists():
            paths.append('data/manifests')
        git(checkout, 'add', '--', *paths)
        changes = git(checkout, 'diff', '--cached', '--name-only', capture=True)
        if not changes:
            print('The remote repository already matches this build. No commit or push needed.')
            return {'status': 'unchanged'}
        print('\nFiles to publish:\n' + changes, flush=True)
        git(checkout, 'diff', '--cached', '--check')
        git(checkout, 'diff', '--cached', '--stat')
        if dry_run:
            print('\nDRY RUN: no commit or push was made. The live website is unchanged.')
            return {'status': 'dry-run', 'files': changes.splitlines()}
        version = json.loads((root / 'package.json').read_text())['version']
        git(checkout, 'commit', '-m', message or 'Update Element Nuwa ' + version)
        commit = git(checkout, 'rev-parse', 'HEAD', capture=True)
        push(checkout)
        print('\nUploaded commit ' + commit + '.', flush=True)
        print('GitHub Pages will deploy it automatically. Website: ' + SITE)
        print('Deployment progress: https://github.com/rfeynman/element-nuwa/actions')
        return {'status': 'pushed', 'commit': commit}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dry-run', action='store_true', help='Build and preview uploads; never commit or push.')
    parser.add_argument('--skip-build', action='store_true', help='Use an existing tested dist/ build; reject stale files.')
    parser.add_argument('-m', '--message', help='Git commit message.')
    parser.add_argument('--node', help='Path to Node.js 22.16+ if it is not on PATH.')
    args = parser.parse_args()
    try:
        publish_project(Path(__file__).resolve().parent, dry_run=args.dry_run,
                        build=not args.skip_build, message=args.message, node=args.node)
    except (PublishError, OSError, ValueError) as error:
        print('\nPublish stopped: ' + str(error), file=sys.stderr)
        print('Your working project is unchanged by the Git upload. Fix the error, then retry.', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())

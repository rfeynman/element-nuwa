#!/usr/bin/env python3
# Run these commands from /Users/wange/Coding/html/elementary_table:
#
# 1. python3 publish_flare.py
#    Test and build the website, upload the checked files with Wrangler,
#    and verify the live website at https://element-nuwa.pages.dev/.
#
# 2. python3 publish_flare.py --dry-run
#    Test and build, then list the files that would be uploaded.
#    Do not upload or change Cloudflare or GitHub.
#
# 3. python3 publish_flare.py --skip-build
#    Upload an existing tested dist/ build without rebuilding it.
#    Reject missing or stale files, then verify the live website.
#
"""Publish Element Nuwa to its existing Cloudflare Pages project using Wrangler."""
import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from publish_git import PublishError, build_project, find_node, validate_build

PROJECT = 'element-nuwa'
BRANCH = 'main'
SITE = 'https://element-nuwa.pages.dev/'
WRANGLER_VERSION = '4.168.0'


def find_wrangler(root):
    for base in [root / '.cloudflare/tools/node_modules/wrangler', root / 'node_modules/wrangler']:
        cli = base / 'bin/wrangler.js'
        metadata = base / 'package.json'
        if cli.is_file() and metadata.is_file():
            if json.loads(metadata.read_text()).get('version') != WRANGLER_VERSION:
                raise PublishError('Wrangler version differs from the checked version ' + WRANGLER_VERSION + '.')
            return cli
    raise PublishError('Local Wrangler is missing. Install it with: npm install --prefix .cloudflare/tools wrangler@' + WRANGLER_VERSION)


def cloudflare_environment(root):
    env = os.environ.copy()
    env.update({'XDG_CONFIG_HOME': str(root / '.cloudflare/config'),
                'WRANGLER_LOG_PATH': str(root / '.cloudflare/logs'),
                'WRANGLER_SEND_METRICS': 'false', 'WRANGLER_SEND_ERROR_REPORTS': 'false',
                'CLOUDFLARE_AUTH_USE_KEYRING': 'true'})
    settings = root / '.cloudflare/deployment.json'
    if settings.is_file():
        config = json.loads(settings.read_text())
        if config.get('projectName', PROJECT) != PROJECT or config.get('productionBranch', BRANCH) != BRANCH:
            raise PublishError('Local Cloudflare settings do not match element-nuwa / main.')
        if config.get('accountId'):
            env['CLOUDFLARE_ACCOUNT_ID'] = config['accountId']
    return env


def run_wrangler(command, cwd, env, capture=False):
    result = subprocess.run([str(v) for v in command], cwd=str(cwd), env=env, text=True,
                            stdout=subprocess.PIPE if capture else None,
                            stderr=subprocess.PIPE if capture else None)
    if result.returncode:
        raise PublishError('Wrangler failed. Check your Cloudflare login and Pages permissions.\n' +
                           ((result.stderr or '').strip() if capture else ''))
    return result.stdout if capture else ''


def live_bytes(path):
    url = SITE + ('' if path == 'index.html' else path)
    for _ in range(4):
        try:
            request = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0', 'Cache-Control': 'no-cache'})
            with urllib.request.urlopen(request, timeout=15) as response:
                if urllib.parse.urlparse(response.geturl()).netloc != urllib.parse.urlparse(SITE).netloc:
                    raise PublishError('The live website redirected to a different host.')
                return response.read()
        except urllib.error.HTTPError as error:
            # Python 3.9 does not automatically follow Cloudflare's canonical 308 HTML redirects.
            if error.code not in {301, 302, 303, 307, 308} or not error.headers.get('Location'):
                raise
            target = urllib.parse.urljoin(url, error.headers['Location'])
            if not target.startswith(SITE):
                raise PublishError('The live website redirected outside its HTTPS origin.')
            url = target
    raise PublishError('Too many redirects while checking ' + path)


def verify_site(files, timeout=120):
    expected = {name: hashlib.sha256(path.read_bytes()).hexdigest() for name, path in files.items()}
    deadline = time.monotonic() + timeout
    while True:
        try:
            for name, checksum in expected.items():
                if hashlib.sha256(live_bytes(name)).hexdigest() != checksum:
                    raise PublishError('The live file has not updated yet: ' + name)
            return expected
        except (OSError, PublishError) as error:
            if time.monotonic() >= deadline:
                raise PublishError('Upload completed, but live verification is pending: ' + str(error)) from error
            print('Waiting for Cloudflare to serve the new build...', flush=True)
            time.sleep(5)


def publish_project(root, dry_run=False, build=True, node=None):
    root = Path(root).resolve()
    if build:
        build_project(root, node)
    files = validate_build(root)
    print('Cloudflare destination: ' + SITE + ' (project: ' + PROJECT + ', production branch: ' + BRANCH + ')')
    print('Files to upload:\n' + '\n'.join(files), flush=True)
    if dry_run:
        print('\nDRY RUN: no upload or account request was made. Cloudflare and GitHub are unchanged.')
        print('Cloudflare credentials are not checked in dry-run mode.')
        return {'status': 'dry-run', 'files': list(files)}
    command = [find_node(node), str(find_wrangler(root))]
    env = cloudflare_environment(root)
    projects = json.loads(run_wrangler(command + ['pages', 'project', 'list', '--json'], root, env, capture=True))
    matching = [p for p in projects if p.get('Project Name') == PROJECT]
    if not matching or urllib.parse.urlparse(SITE).netloc not in [domain.strip() for domain in matching[0].get('Project Domains', '').split(',')]:
        raise PublishError('The authorized account does not contain the existing element-nuwa.pages.dev project. No upload was made.')
    with tempfile.TemporaryDirectory(prefix='element-nuwa-cloudflare-upload-') as directory:
        work = Path(directory)
        upload = work / 'site'
        staged = {}
        for name, source in files.items():
            target = upload / name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, target)
            staged[name] = target
        # Run from a clean folder so unrelated root Functions/configuration cannot be uploaded.
        run_wrangler(command + ['pages', 'deploy', str(upload), '--project-name', PROJECT, '--branch', BRANCH], work, env)
        print('Upload completed. Verifying the public website...', flush=True)
        checksums = verify_site(staged)
    print('Verified ' + str(len(checksums)) + ' live files. Published: ' + SITE)
    return {'status': 'published', 'site': SITE, 'checksums': checksums}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dry-run', action='store_true', help='Build and preview files without an upload or account request.')
    parser.add_argument('--skip-build', action='store_true', help='Use an existing tested dist/ build; reject stale files.')
    parser.add_argument('--node', help='Path to Node.js 22.16+ if it is not on PATH.')
    args = parser.parse_args()
    try:
        publish_project(Path(__file__).resolve().parent, dry_run=args.dry_run, build=not args.skip_build, node=args.node)
    except (PublishError, OSError, ValueError) as error:
        print('\nCloudflare publishing stopped: ' + str(error), file=sys.stderr)
        print('If an upload completed, check the website before retrying. GitHub is not changed by this script.', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())

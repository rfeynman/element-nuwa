"""Integration checks use disposable local Git repositories; never GitHub."""
import hashlib
import importlib.util
import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

SPEC = importlib.util.spec_from_file_location('element_nuwa_publisher', Path(__file__).resolve().parents[1] / 'publish_git.py')
publisher = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(publisher)


class PublishTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix='nuwa-publisher-test-')
        self.base = Path(self.temporary.name)
        self.project = self.base / 'project with spaces'
        self.project.mkdir()
        self.remote = self.base / 'origin.git'
        self.identity = mock.patch.dict(os.environ, {'GIT_AUTHOR_NAME': 'Publisher Test', 'GIT_AUTHOR_EMAIL': 'test@example.invalid', 'GIT_COMMITTER_NAME': 'Publisher Test', 'GIT_COMMITTER_EMAIL': 'test@example.invalid'})
        self.identity.start()
        self.git(self.base, 'init', '--bare', '--initial-branch=main', str(self.remote))
        seed = self.base / 'seed'
        seed.mkdir()
        self.git(seed, 'init', '--initial-branch=main')
        (seed / 'README.md').write_text('Public project documentation.\n')
        (seed / 'remote-only.txt').write_text('Preserve other remote files.\n')
        self.git(seed, 'add', '.')
        self.git(seed, 'commit', '-m', 'Initial test commit')
        self.git(seed, 'remote', 'add', 'origin', str(self.remote))
        self.git(seed, 'push', 'origin', 'main')
        self.make_build()
        self.initial_head = self.head()

    def tearDown(self):
        self.identity.stop()
        self.temporary.cleanup()

    def git(self, cwd, *args):
        return subprocess.check_output(['git', *args], cwd=cwd, stderr=subprocess.PIPE, text=True).strip()

    def head(self):
        return self.git(self.base, '--git-dir=' + str(self.remote), 'rev-parse', 'main')

    def remote_file(self, path):
        return subprocess.check_output(['git', '--git-dir=' + str(self.remote), 'show', 'main:' + path], cwd=self.base)

    def make_build(self):
        root = self.project
        (root / 'src').mkdir()
        (root / 'src/App.tsx').write_text('export default function App(){return null}\n')
        (root / 'scripts').mkdir()
        (root / 'scripts/test-example.mjs').write_text('// fixture\n')
        (root / 'package.json').write_text(json.dumps({'version': '1.0.0'}))
        (root / 'index.html').write_text('<div id="root"></div>')
        (root / 'publish_git.py').write_text('# publisher fixture\n')
        (root / 'PUBLISHING.md').write_text('Publishing instructions.\n')
        (root / 'README.md').write_text('Private local working notes.\n')
        (root / 'docs/release').mkdir(parents=True)
        (root / 'docs/release/private.zip').write_bytes(b'private archive fixture')
        (root / 'data/staging').mkdir(parents=True)
        (root / 'data/staging/raw.html').write_text('private original evidence')
        public = root / 'public'
        (public / 'data').mkdir(parents=True)
        for name in ['explorer', 'reactions', 'spectra']:
            (public / 'data' / (name + '.json')).write_text(json.dumps({'fixture': name}))
        (public / 'analytics.json').write_text(json.dumps({'goatcounterSite': None}))
        (public / publisher.GOOGLE_FILE).write_text('google-site-verification: fixture\n')
        (root / publisher.GOOGLE_FILE).write_bytes((public / publisher.GOOGLE_FILE).read_bytes())
        release = {'appVersion': '1.0.0', 'reactionSha256': hashlib.sha256((public / 'data/reactions.json').read_bytes()).hexdigest()}
        (public / 'release.json').write_text(json.dumps(release))
        shutil.copytree(public, root / 'dist')
        (root / 'dist/assets').mkdir()
        (root / 'dist/assets/app.js').write_text('// built fixture\n')
        (root / 'dist/index.html').write_text('<script src="./assets/app.js"></script>')

    def publish(self, **options):
        return publisher.publish_project(self.project, repository=str(self.remote), build=False, **options)

    def test_dry_run_leaves_remote_and_working_source_unchanged(self):
        before = (self.project / 'README.md').read_bytes()
        result = self.publish(dry_run=True)
        self.assertEqual(result['status'], 'dry-run')
        self.assertIn('docs/index.html', result['files'])
        self.assertNotIn('docs/dist/index.html', result['files'])
        self.assertEqual(self.head(), self.initial_head)
        self.assertEqual((self.project / 'README.md').read_bytes(), before)

    def test_publish_copies_build_to_docs_root_and_preserves_remote_files(self):
        result = self.publish(message='Test publication')
        self.assertEqual(result['status'], 'pushed')
        self.assertEqual(self.head(), result['commit'])
        self.assertEqual(self.remote_file('docs/index.html'), (self.project / 'dist/index.html').read_bytes())
        self.assertEqual(self.remote_file('docs/' + publisher.GOOGLE_FILE), (self.project / 'public' / publisher.GOOGLE_FILE).read_bytes())
        self.assertEqual(self.remote_file('docs/.nojekyll'), b'')
        self.assertIn(b'Public project documentation.', self.remote_file('README.md'))
        self.assertNotIn(b'Private local working notes.', self.remote_file('README.md'))
        self.assertEqual(self.remote_file('remote-only.txt'), b'Preserve other remote files.\n')
        paths = self.git(self.base, '--git-dir=' + str(self.remote), 'ls-tree', '-r', '--name-only', 'main')
        self.assertNotIn('private.zip', paths)
        self.assertNotIn('data/staging', paths)
        self.assertIn('src/App.tsx', paths)
        self.assertIn('publish_git.py', paths)
        self.assertEqual(self.publish()['status'], 'unchanged')
        self.assertEqual(self.head(), result['commit'])

    def test_concurrent_remote_update_is_not_overwritten(self):
        original_push = publisher.push
        expected = {}

        def racing_push(checkout):
            other = self.base / 'concurrent editor'
            self.git(self.base, 'clone', str(self.remote), str(other))
            (other / 'concurrent.txt').write_text('Another person changed the remote.\n')
            self.git(other, 'add', '.')
            self.git(other, 'commit', '-m', 'Concurrent change')
            self.git(other, 'push', 'origin', 'main')
            expected['head'] = self.head()
            original_push(checkout)

        with mock.patch.object(publisher, 'push', side_effect=racing_push):
            with self.assertRaises(publisher.PublishError):
                self.publish()
        self.assertEqual(self.head(), expected['head'])
        self.assertEqual(self.remote_file('concurrent.txt'), b'Another person changed the remote.\n')
        self.assertEqual((self.project / 'src/App.tsx').read_text(), 'export default function App(){return null}\n')

    def test_stale_source_is_rejected_before_upload(self):
        path = self.project / 'src/App.tsx'
        later = (self.project / 'dist/index.html').stat().st_mtime_ns + 2_000_000_000
        os.utime(path, ns=(later, later))
        with self.assertRaisesRegex(publisher.PublishError, 'newer than dist'):
            self.publish()
        self.assertEqual(self.head(), self.initial_head)

    def test_stale_packaged_data_is_rejected(self):
        (self.project / 'public/data/reactions.json').write_text('{"fixture":"changed"}')
        with self.assertRaisesRegex(publisher.PublishError, 'stale or differs'):
            self.publish()
        self.assertEqual(self.head(), self.initial_head)

    def test_missing_google_verification_is_rejected(self):
        (self.project / 'dist' / publisher.GOOGLE_FILE).unlink()
        with self.assertRaisesRegex(publisher.PublishError, 'Required production file'):
            self.publish()

    def test_private_files_and_symlinks_are_rejected(self):
        private = self.project / 'dist/.env'
        private.write_text('SECRET=fixture')
        with self.assertRaisesRegex(publisher.PublishError, 'Private/source evidence'):
            self.publish()
        private.unlink()
        link = self.project / 'dist/assets/private.json'
        link.symlink_to(self.project / 'package.json')
        with self.assertRaisesRegex(publisher.PublishError, 'Symlinks'):
            self.publish()
        self.assertEqual(self.head(), self.initial_head)

    def test_invalid_scientific_checksum_is_rejected(self):
        for base in ['public', 'dist']:
            path = self.project / base / 'release.json'
            record = json.loads(path.read_text());record['reactionSha256'] = 'incorrect'
            path.write_text(json.dumps(record))
        with self.assertRaisesRegex(publisher.PublishError, 'Scientific snapshot checksum'):
            self.publish()

    def test_public_source_secret_does_not_get_copied(self):
        (self.project / 'public/.env').write_text('SECRET=fixture')
        with self.assertRaisesRegex(publisher.PublishError, 'Private/source evidence'):
            self.publish()
        self.assertEqual(self.head(), self.initial_head)


if __name__ == '__main__':
    unittest.main()

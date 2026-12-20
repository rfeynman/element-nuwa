"""Cloudflare publisher checks use mocked Wrangler/network calls, never a live upload."""
import hashlib
import io
import json
import tempfile
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

import publish_flare as flare
import test_publish as fixtures


class CloudflarePublishTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix='nuwa-flare-test-')
        self.project = Path(self.temporary.name) / 'project with spaces'
        self.project.mkdir()
        fixtures.PublishTests.make_build(self)
        self.patches = [mock.patch.object(flare, 'find_node', return_value='/fixture/node'),
                        mock.patch.object(flare, 'find_wrangler', return_value=Path('/fixture/wrangler.js'))]
        for patch in self.patches:
            patch.start()

    def tearDown(self):
        for patch in reversed(self.patches):
            patch.stop()
        self.temporary.cleanup()

    def projects(self):
        return json.dumps([{'Project Name': 'element-nuwa', 'Project Domains': 'element-nuwa.pages.dev'}])

    def test_dry_run_never_contacts_cloudflare_or_uploads(self):
        with mock.patch.object(flare, 'run_wrangler') as run, mock.patch.object(flare, 'verify_site') as verify:
            result = flare.publish_project(self.project, dry_run=True, build=False)
        self.assertEqual(result['status'], 'dry-run')
        self.assertIn('index.html', result['files'])
        self.assertNotIn('docs/release/private.zip', result['files'])
        run.assert_not_called()
        verify.assert_not_called()

    def test_upload_uses_existing_project_clean_staging_and_live_verification(self):
        uploaded = {}

        def wrangler(command, cwd, env, capture=False):
            if 'list' in command:
                self.assertTrue(capture)
                return self.projects()
            self.assertEqual(command[2:4], ['pages', 'deploy'])
            self.assertEqual(command[-4:], ['--project-name', 'element-nuwa', '--branch', 'main'])
            self.assertNotIn('--force', command)
            stage = Path(command[4])
            self.assertNotEqual(stage, self.project / 'dist')
            self.assertNotEqual(cwd, self.project)
            self.assertFalse((cwd / 'functions').exists())
            self.assertEqual(env['XDG_CONFIG_HOME'], str(self.project.resolve() / '.cloudflare/config'))
            self.assertEqual(env['CLOUDFLARE_AUTH_USE_KEYRING'], 'true')
            uploaded.update({str(p.relative_to(stage)): p.read_bytes() for p in stage.rglob('*') if p.is_file()})
            return ''

        def verify(files):
            self.assertEqual(set(files), set(uploaded))
            return {name: hashlib.sha256(path.read_bytes()).hexdigest() for name, path in files.items()}

        with mock.patch.object(flare, 'run_wrangler', side_effect=wrangler) as run, mock.patch.object(flare, 'verify_site', side_effect=verify) as check:
            result = flare.publish_project(self.project, build=False)
        self.assertEqual(run.call_count, 2)
        check.assert_called_once()
        self.assertEqual(result['status'], 'published')
        self.assertEqual(result['site'], 'https://element-nuwa.pages.dev/')
        self.assertEqual(uploaded['index.html'], (self.project / 'dist/index.html').read_bytes())
        self.assertFalse(any('private.zip' in name or '.cloudflare/' in name or 'staging' in name for name in uploaded))

    def test_account_without_requested_project_is_not_modified(self):
        with mock.patch.object(flare, 'run_wrangler', return_value='[]') as run:
            with self.assertRaisesRegex(flare.PublishError, 'No upload was made'):
                flare.publish_project(self.project, build=False)
        self.assertEqual(run.call_count, 1)

    def test_wrong_project_settings_are_rejected_before_account_request(self):
        folder = self.project / '.cloudflare'
        folder.mkdir()
        (folder / 'deployment.json').write_text(json.dumps({'projectName': 'another-site'}))
        with mock.patch.object(flare, 'run_wrangler') as run:
            with self.assertRaisesRegex(flare.PublishError, 'do not match'):
                flare.publish_project(self.project, build=False)
        run.assert_not_called()

    def test_upload_failure_does_not_report_verified_publication(self):
        with mock.patch.object(flare, 'run_wrangler', side_effect=[self.projects(), flare.PublishError('upload failed')]), mock.patch.object(flare, 'verify_site') as verify:
            with self.assertRaisesRegex(flare.PublishError, 'upload failed'):
                flare.publish_project(self.project, build=False)
        verify.assert_not_called()

    def test_verification_compares_all_bytes_and_reports_pending_when_mismatched(self):
        files = {'index.html': self.project / 'dist/index.html'}
        expected = hashlib.sha256(files['index.html'].read_bytes()).hexdigest()
        with mock.patch.object(flare, 'live_bytes', return_value=files['index.html'].read_bytes()):
            self.assertEqual(flare.verify_site(files, timeout=0), {'index.html': expected})
        with mock.patch.object(flare, 'live_bytes', return_value=b'old deployment'):
            with self.assertRaisesRegex(flare.PublishError, 'Upload completed, but live verification is pending'):
                flare.verify_site(files, timeout=0)

    def test_cloudflare_canonical_html_redirect_stays_on_the_same_origin(self):
        response = mock.MagicMock()
        response.__enter__.return_value = response
        response.geturl.return_value = flare.SITE + 'google-verification'
        response.read.return_value = b'verification bytes'
        redirect = urllib.error.HTTPError(flare.SITE + 'google-verification.html', 308, 'Permanent Redirect', {'Location': '/google-verification'}, io.BytesIO())
        with mock.patch.object(flare.urllib.request, 'urlopen', side_effect=[redirect, response]):
            self.assertEqual(flare.live_bytes('google-verification.html'), b'verification bytes')
        redirect = urllib.error.HTTPError(flare.SITE, 308, 'Permanent Redirect', {'Location': 'https://another.example/'}, io.BytesIO())
        with mock.patch.object(flare.urllib.request, 'urlopen', side_effect=redirect):
            with self.assertRaisesRegex(flare.PublishError, 'outside its HTTPS origin'):
                flare.live_bytes('index.html')

    def test_normal_command_builds_first_and_skip_build_does_not(self):
        with mock.patch.object(flare, 'build_project') as build:
            flare.publish_project(self.project, dry_run=True, build=True)
        build.assert_called_once_with(self.project.resolve(), None)
        with mock.patch.object(flare, 'build_project') as build:
            flare.publish_project(self.project, dry_run=True, build=False)
        build.assert_not_called()


if __name__ == '__main__':
    unittest.main()

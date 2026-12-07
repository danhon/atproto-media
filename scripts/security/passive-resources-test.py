import fcntl
import importlib.util
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('resources', Path(__file__).with_name('passive-resources.py'))
resources = importlib.util.module_from_spec(spec)
spec.loader.exec_module(resources)


class ResourcesTest(unittest.TestCase):
    def test_adopts_existing_identity_and_preserves_it_after_cache_removal(self):
        with tempfile.TemporaryDirectory() as home, patch.object(Path, 'home', return_value=Path(home)), patch.dict(os.environ):
            legacy = Path(home) / '.cache/tvclub-passive/docker.lock'
            legacy.parent.mkdir(parents=True)
            token = 'c' * 32
            legacy.write_text(token)
            def verify_handoff(*args):
                self.assertEqual(resources.require_lock(), token)
                if legacy.exists():
                    with legacy.open() as other:
                        with self.assertRaises(BlockingIOError):
                            fcntl.flock(other, fcntl.LOCK_EX | fcntl.LOCK_NB)
            with patch.object(os, 'execv', side_effect=verify_handoff):
                resources.run_locked('fixture.sh', 'result.json')
                legacy.unlink()
                resources.run_locked('fixture.sh', 'result.json')
                legacy.write_text('d' * 32)
                with self.assertRaisesRegex(RuntimeError, 'Conflicting local fixture owners'):
                    resources.run_locked('fixture.sh', 'result.json')

    def test_owns_only_marked_browser_observer_and_fixture_tag(self):
        owner = 'b' * 32
        owner_filter = 'label=' + resources.OWNER + '=' + owner
        run = 'a' * 32
        tag = 'tvclub-passive-fixture:' + run
        for scope in ('all', run):
            with self.subTest(scope=scope):
                run_filter = 'label=' + resources.RUN + ('' if scope == 'all' else '=' + scope)
                with patch.object(resources, 'docker', side_effect=[
                    ['browser'], [], ['observer'], [], [tag, 'some-other-project:release'], [],
                ]) as docker:
                    resources.reconcile(owner, scope)
                self.assertEqual([c.args for c in docker.call_args_list], [
                    ('container', 'ls', '-aq', '--filter', owner_filter, '--filter', run_filter, '--filter', 'label=' + resources.ROLE + '=browser'),
                    ('container', 'rm', '-fv', 'browser'),
                    ('container', 'ls', '-aq', '--filter', owner_filter, '--filter', run_filter, '--filter', 'label=' + resources.ROLE + '=observer'),
                    ('container', 'rm', '-fv', 'observer'),
                    ('image', 'ls', '--filter', owner_filter, '--filter', run_filter, '--format', '{{.Repository}}:{{.Tag}}'),
                    ('image', 'rm', tag),
                ])

    def test_reconciliation_rejects_a_foreign_lock_or_another_live_run(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'docker.lock'
            foreign = Path(directory) / 'other.lock'
            with patch.object(resources, 'lock_path', return_value=path), path.open('a+') as owner:
                fcntl.flock(owner.fileno(), fcntl.LOCK_EX)
                token = resources.owner_token(owner)
                with foreign.open('a') as other, patch.dict(os.environ, TVCLUB_FIXTURE_LOCK_FD=str(other.fileno())):
                    with self.assertRaises(RuntimeError):
                        resources.require_lock()
                with path.open('a') as waiting, patch.dict(os.environ, TVCLUB_FIXTURE_LOCK_FD=str(waiting.fileno())):
                    with self.assertRaises(BlockingIOError):
                        resources.require_lock()
                with patch.dict(os.environ, TVCLUB_FIXTURE_LOCK_FD=str(owner.fileno()), TVCLUB_FIXTURE_OWNER=token):
                    self.assertEqual(resources.require_lock(), token)
                    with patch.dict(os.environ, TVCLUB_FIXTURE_OWNER='different'):
                        with self.assertRaises(RuntimeError):
                            resources.require_lock()

    def test_lock_identity_survives_reopening_and_is_unique_per_lock(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'first.lock'
            with path.open('a+') as lock:
                token = resources.owner_token(lock)
            with path.open('a+') as lock:
                self.assertEqual(resources.owner_token(lock), token)
            with (Path(directory) / 'other.lock').open('a+') as lock:
                self.assertNotEqual(resources.owner_token(lock), token)

    def test_failed_removal_propagates_for_an_incomplete_result(self):
        with patch.object(resources, 'docker', side_effect=[['browser'], subprocess.CalledProcessError(1, 'docker')]):
            with self.assertRaises(subprocess.CalledProcessError):
                resources.reconcile('a' * 32, 'all')


if __name__ == '__main__':
    unittest.main()

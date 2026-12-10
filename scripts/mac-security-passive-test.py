"""Exercise the Mac scheduler's lock, retry, provenance, retention and redaction on any host."""

from contextlib import redirect_stdout
from datetime import datetime, timedelta, timezone
import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch


spec = importlib.util.spec_from_file_location('nightly', Path(__file__).with_name('mac-security-passive.py'))
nightly = importlib.util.module_from_spec(spec)
spec.loader.exec_module(nightly)
SHA = '4' * 40


def report(revision=SHA):
    return dict(state='clean', revision=revision, scannerVersion='2.17.0',
                journeys=dict(invited=1, signedOut=1, revoked=1), rules=[])


class NightlyTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        for name in ('STATE', 'AUCTION', 'AGENTS'):
            directory = self.root / name.lower()
            directory.mkdir(mode=0o700)
            self.enter_patch(patch.object(nightly, name, directory))

    def enter_patch(self, patcher):
        value = patcher.start()
        self.addCleanup(patcher.stop)
        return value

    def test_auction_sees_live_pid_and_we_never_replace_an_existing_lock(self):
        lock = nightly.AUCTION / 'lock'
        with nightly.auction_lock() as acquired:
            self.assertTrue(acquired)
            self.assertEqual((lock / 'pid').read_text().strip(), str(os.getpid()))
            with nightly.auction_lock() as second:
                self.assertFalse(second)
        self.assertFalse(lock.is_symlink())
        lock.mkdir()
        for contents in ('', '99999999', str(os.getpid())):
            (lock / 'pid').write_text(contents)
            with nightly.auction_lock() as acquired:
                self.assertFalse(acquired)
            self.assertEqual((lock / 'pid').read_text(), contents)

    def test_duplicate_run_skips_then_retries_and_retains_first_request(self):
        early = datetime.now().astimezone().replace(hour=1, minute=0).astimezone(timezone.utc)
        self.enter_patch(patch.object(nightly, 'now', return_value=early))
        request = nightly.STATE / 'first-run'
        request.write_text('first')
        lock = nightly.AUCTION / 'lock'
        lock.mkdir()
        self.assertEqual(nightly.tick(), 0)
        self.assertEqual(nightly.read_status()['lastAttempt']['reason'], 'auction-lock')
        lock.rmdir()

        def fail(data, owner):
            nightly.record(data, state='incomplete', reason='docker-unavailable')
            return 1

        def complete(data, owner):
            nightly.record(data, **report())
            return 0

        with patch.object(nightly, 'fixture', side_effect=fail):
            self.assertEqual(nightly.tick(), 1)
            self.assertTrue(request.exists())
        with patch.object(nightly, 'fixture', side_effect=complete) as worker:
            self.assertEqual(nightly.tick(), 0)
            self.assertFalse(request.exists())
            self.assertEqual(nightly.tick(), 0)
            self.assertEqual(worker.call_count, 1)
        self.assertEqual(nightly.read_status()['lastRequest'], 'first')

    def test_interrupted_owner_relinquishes_only_tv_club_lock(self):
        child = os.fork()
        if child == 0:
            with nightly.auction_lock() as acquired:
                os._exit(0 if acquired else 1)  # skip the owner's finally block
        self.assertEqual(os.waitpid(child, 0)[1], 0)
        lock = nightly.AUCTION / 'lock'
        abandoned = lock.readlink()
        # A reboot can reassign the old PID to a live, unrelated process.
        (abandoned / 'pid').write_text(str(os.getpid()))
        with nightly.auction_lock() as acquired:
            self.assertFalse(acquired)  # give any auction takeover this tick
        self.assertFalse(lock.is_symlink())
        self.assertFalse(abandoned.exists())
        with nightly.auction_lock() as acquired:
            self.assertTrue(acquired)

        external = self.root / 'pid-elsewhere'
        external.mkdir()
        (external / 'pid').write_text('99999999')
        lock.symlink_to(external)
        with nightly.auction_lock() as acquired:
            self.assertFalse(acquired)
        self.assertEqual(lock.readlink(), external)

    def test_workload_inherits_kernel_lock_and_publishes_its_own_pid(self):
        with nightly.auction_lock() as owner:
            pid_file = nightly.AUCTION / 'lock/pid'
            check = (
                'import fcntl, os, pathlib, sys, time\n'
                'pid = pathlib.Path(sys.argv[1])\n'
                'for _ in range(100):\n'
                '    if int(pid.read_text()) == os.getpid(): break\n'
                '    time.sleep(0.01)\n'
                'else: sys.exit(1)\n'
                'fcntl.flock(int(sys.argv[2]), fcntl.LOCK_EX | fcntl.LOCK_NB)\n'
            )
            self.assertTrue(nightly.command([sys.executable, '-Ic', check, str(pid_file), str(owner.fileno())],
                                           owner=owner))
            self.assertEqual(int(pid_file.read_text()), os.getpid())

    def test_parent_dies_before_pid_publication_and_fixture_never_starts(self):
        started = self.root / 'fixture-started'
        parent = os.fork()
        if parent == 0:
            with nightly.auction_lock() as owner, patch.object(nightly, 'replace', side_effect=lambda *_: os._exit(9)):
                nightly.command(['/usr/bin/touch', str(started)], owner=owner)
            os._exit(1)
        self.assertEqual(os.waitpid(parent, 0)[1], 9 << 8)
        lock = nightly.AUCTION / 'lock'
        self.assertEqual(int((lock / 'pid').read_text()), parent)
        with (lock / 'owner').open('rb') as owner:
            deadline = time.monotonic() + 5
            while time.monotonic() < deadline:
                try:
                    nightly.fcntl.flock(owner, nightly.fcntl.LOCK_EX | nightly.fcntl.LOCK_NB)
                    break
                except BlockingIOError:
                    time.sleep(0.01)
            else:
                self.fail('orphaned worker failed to release its inherited lock')
        self.assertFalse(started.exists())

    def test_safe_aggregate_and_missing_coverage(self):
        path = self.root / 'summary.json'
        data = report()
        data.update(state='findings', rules=[dict(id='10010', severity='Low', count=1, url='SECRET')], body='SECRET')
        path.write_text(json.dumps(data))
        self.assertNotIn('SECRET', json.dumps(nightly.aggregate(path, SHA)))
        for field, value in [('severity', 'SECRET'), ('id', '.../SECRET'), ('count', True)]:
            bad = json.loads(json.dumps(data))
            bad['rules'][0][field] = value
            path.write_text(json.dumps(bad))
            with self.assertRaises(ValueError):
                nightly.aggregate(path, SHA)
        data['journeys']['revoked'] = 0
        path.write_text(json.dumps(data))
        with self.assertRaises(ValueError):
            nightly.aggregate(path, SHA)
        with self.assertRaises(ValueError):
            nightly.aggregate(path, '0' * 40)

    def test_stale_last_completion_survives_failed_attempts(self):
        data = nightly.read_status()
        start = nightly.now() - timedelta(hours=37)
        with patch.object(nightly, 'now', return_value=start):
            nightly.record(data, **report())
        for _ in range(8):
            nightly.record(data, state='incomplete', reason='docker-unavailable')
        with redirect_stdout(io.StringIO()) as output:
            self.assertEqual(nightly.show_status(), 1)
        result = json.loads(output.getvalue())
        self.assertTrue(result['stale'])
        self.assertEqual(result['lastCompleted']['revision'], SHA)
        self.assertEqual(len(nightly.read_status()['recent']), 5)
        self.assertEqual((nightly.STATE / 'status.json').stat().st_mode & 0o777, 0o600)

    def test_installs_persistent_agent_and_waits_for_its_own_result(self):
        calls = []

        def launchctl(args):
            calls.append(args)
            if args[1] == 'print':
                return False
            if args[1] == 'kickstart':
                self.assertEqual(nightly.tick(), 0)
            return True

        def complete(data, owner):
            nightly.record(data, **report())
            return 0

        with patch.object(nightly, 'command', side_effect=launchctl), patch.object(nightly.shutil, 'which', return_value='/opt/bin/docker'), patch.object(nightly, 'fixture', side_effect=complete), redirect_stdout(io.StringIO()) as output:
            self.assertEqual(nightly.install(), 0)
        self.assertFalse(json.loads(output.getvalue())['stale'])
        plist = nightly.AGENTS / (nightly.LABEL + '.plist')
        options = nightly.plistlib.loads(plist.read_bytes())
        self.assertEqual(options['StartCalendarInterval'], {'Hour': 3, 'Minute': 15})
        self.assertEqual(options['StartInterval'], 3600)
        self.assertEqual(Path(options['ProgramArguments'][2]).read_bytes(), Path(nightly.__file__).read_bytes())
        self.assertEqual([args[1] for args in calls], ['print', 'enable', 'bootstrap', 'kickstart'])

    def test_fetches_detached_pilot_ref_without_touching_local_edits(self):
        config = patch.dict(os.environ, GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM='1')
        config.start()
        self.addCleanup(config.stop)
        repo = self.root / 'source'
        repo.mkdir()

        def git(*args):
            return subprocess.check_output(['git', '-c', 'user.email=test@example.invalid', '-c', 'user.name=Fixture',
                                            '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null',
                                            '-C', str(repo), *args], text=True).strip()

        git('init', '-q', '-b', 'main')
        git('commit', '-q', '--allow-empty', '-m', 'main')
        git('checkout', '-qb', nightly.BRANCH)
        (repo / 'scripts').mkdir()
        script = repo / 'scripts/security-passive.sh'
        script.write_text('set -eu\ntest -z "$(git branch --show-current)"\nsha=$(git rev-parse HEAD)\n'
                          + "sed \"s/REVISION/$sha/g\" > \"$1\" <<'REPORT'\n"
                          + json.dumps(report('REVISION')) + '\nREPORT\n')
        git('add', 'scripts')
        git('commit', '-qm', 'pilot')
        expected = git('rev-parse', 'HEAD')
        git('checkout', '-q', 'main')
        (repo / 'desk-edits.txt').write_text('ongoing edits')
        docker = self.root / 'docker'
        docker.write_text('#!/bin/sh\ntest "$1" = info\n')
        docker.chmod(0o700)
        with patch.dict(os.environ, PATH=str(self.root) + ':' + os.environ['PATH']), patch.object(nightly, 'ORIGIN', repo.as_uri()):
            self.assertEqual(nightly.fixture(nightly.read_status()), 0)
        self.assertEqual(nightly.read_status()['lastCompleted']['revision'], expected)
        self.assertEqual(git('branch', '--show-current'), 'main')
        self.assertEqual(git('status', '--short'), '?? desk-edits.txt')
        self.assertEqual(list(nightly.STATE.glob('run-*')), [])


if __name__ == '__main__':
    unittest.main()

#!/usr/bin/env python3
"""Install or inspect TV Club's nightly passive browser fixture on shortfall."""

import argparse
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
import fcntl
import json
import os
from pathlib import Path
import plistlib
import re
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import time


LABEL = 'com.verylittlegravitas.atproto-media.passive'
BRANCH = 'pilot/episode-directory'
ORIGIN = 'https://github.com/danhon/atproto-media.git'
SUPPORT = Path.home() / 'Library/Application Support'
STATE = SUPPORT / 'atproto-media-passive'
AUCTION = SUPPORT / 'ss-auction-zap-sweep'
AGENTS = Path.home() / 'Library/LaunchAgents'
JOURNEYS = {'signedOut', 'invited', 'revoked'}
INCOMPLETE_REASONS = {
    'image-build', 'scanner-start', 'fixture-start', 'observer-ready', 'signed-out',
    'invited', 'revoked', 'journey', 'passive-drain', 'passive-control', 'report',
    'fixture-process', 'fixture-import', 'fixture-module-missing', 'fixture-native-library',
    'fixture-data-missing', 'fixture-permissions', 'fixture-initialize', 'fixture-oom',
    'observer-connect', 'observer-version', 'observer-mode', 'browser-start', 'browser-libraries',
    'scanner-exit', 'scanner-oom',
}
LIMIT_SECONDS = 3600


def aggregate(path, revision):
    """Project only validated counts, identifiers, versions and state into reports."""
    if not re.fullmatch(r'[0-9a-f]{40}', revision) or path.stat().st_size > 256 * 1024:
        raise ValueError('invalid summary')
    data = json.loads(path.read_text())
    if not isinstance(data, dict) or not isinstance(data.get('rules'), list):
        raise ValueError('invalid summary')
    state = data['state']
    version = data['scannerVersion']
    if (state not in ('clean', 'findings', 'incomplete') or data['revision'] != revision
            or not re.fullmatch(r'\d{1,3}\.\d{1,3}\.\d{1,3}', version, re.ASCII)):
        raise ValueError('invalid identity')
    counts = data['journeys']
    if not isinstance(counts, dict) or set(counts) != JOURNEYS or any(type(n) is not int or n < 0 for n in counts.values()):
        raise ValueError('invalid counts')
    rules = []
    for item in data['rules']:
        if (not re.fullmatch(r'[0-9]{1,10}', item['id'])
                or item['severity'] not in ('Informational', 'Low', 'Medium', 'High')
                or type(item['count']) is not int or item['count'] < 1):
            raise ValueError('invalid rule')
        rules.append({key: item[key] for key in ('id', 'severity', 'count')})
    if state != 'incomplete' and (min(counts.values()) < 1 or bool(rules) != (state == 'findings')):
        raise ValueError('invalid completion')
    result = dict(state=state, revision=revision, scannerVersion=version, journeys=counts, rules=rules)
    if state == 'incomplete' and data.get('reason') in INCOMPLETE_REASONS:
        result['reason'] = data['reason']
    return result


def now():
    return datetime.now(timezone.utc)


def replace(path, content):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        f.write(content)
    os.replace(f.name, path)


def read_status():
    try:
        return json.loads((STATE / 'status.json').read_text())
    except FileNotFoundError:
        return {'lastCompleted': None, 'lastAttempt': None, 'recent': []}


def record(data, **result):
    attempt = {'at': now().isoformat(), **result}
    data['lastAttempt'] = attempt
    if result['state'] in ('clean', 'findings'):
        data['lastCompleted'] = attempt
    if result['state'] != 'skipped':
        data['recent'] = [attempt, *data['recent']][:5]
    replace(STATE / 'status.json', json.dumps(data).encode())


def show_status():
    data = read_status()
    completed = data['lastCompleted']
    stale = not completed or now() - datetime.fromisoformat(completed['at']) > timedelta(hours=36)
    print(json.dumps({'stale': bool(stale), 'lastCompleted': completed, 'lastAttempt': data['lastAttempt']}))
    if data['lastAttempt'] and data['lastAttempt']['state'] == 'skipped':
        return 2  # queued for the next retry
    return int(bool(stale) or data['lastAttempt']['state'] == 'incomplete')


def release_abandoned_link(lock):
    """Called while the TV Club tick mutex excludes other TV Club acquisitions."""
    try:
        target = Path(os.readlink(lock))
    except OSError:
        return  # The auction owns a real directory.
    if target.parent != STATE or not re.fullmatch(r'pid-[a-z0-9_]+', target.name):
        return
    try:
        owner = (target / 'owner').open('rb')
    except FileNotFoundError:
        # The original runner published only its PID and held no flock.
        try:
            pid = int((target / 'pid').read_text())
            if pid <= 0:
                return
            os.kill(pid, 0)
            return
        except (FileNotFoundError, ProcessLookupError):
            pass
        except (PermissionError, ValueError):
            return
    else:
        with owner:
            try:
                fcntl.flock(owner, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                return
    # unlink cannot remove the auction's directory if it claimed the path
    # meanwhile. Let any stale-PID cleanup already in progress finish before
    # publishing a new link at the next scheduled retry.
    try:
        lock.unlink()
    except (FileNotFoundError, IsADirectoryError, PermissionError):
        pass
    if target.is_dir():
        shutil.rmtree(target)


@contextmanager
def auction_lock():
    # Publish a PID and the lock together. ss-auction treats a lock with no PID
    # as abandoned. The private flock also identifies our owner across reboots.
    AUCTION.mkdir(parents=True, exist_ok=True)
    lock = AUCTION / 'lock'
    with tempfile.TemporaryDirectory(prefix='pid-', dir=STATE) as directory, (Path(directory) / 'owner').open('xb') as owner:
        fcntl.flock(owner, fcntl.LOCK_EX)
        (Path(directory) / 'pid').write_text(str(os.getpid()) + '\n')
        try:
            lock.symlink_to(directory)
        except FileExistsError:
            release_abandoned_link(lock)
            yield False
            return
        try:
            yield owner
        finally:
            if lock.is_symlink() and os.readlink(lock) == directory:
                lock.unlink()


def command(args, cwd=None, timeout=180, owner=None):
    # Aggregate output is read from the fixture's file. Discard process output,
    # including Git errors, Docker diagnostics, request paths and browser traces.
    if owner:
        # exec preserves the PID published below. A dead parent closes stdin
        # without the acknowledgment, so the shell exits before any fixture work.
        gate = 'IFS= read -r ready && [ "$ready" = ready ] || exit 1; exec "$@"'
        args = ['/bin/sh', '-c', gate, 'fixture-handoff', *args]
    with subprocess.Popen(args, cwd=cwd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                          stdin=subprocess.PIPE if owner else subprocess.DEVNULL, start_new_session=True,
                          pass_fds=(owner.fileno(),) if owner else ()) as process:
        # If launchd kills the scheduler, a surviving fixture still owns both
        # the kernel lock and the PID the auction checks. A reboot clears both.
        if owner:
            pid_file = Path(owner.name).with_name('pid')
            replace(pid_file, f'{process.pid}\n'.encode())
            with process.stdin:
                process.stdin.write(b'ready\n')
        try:
            return process.wait(timeout=timeout) == 0
        except subprocess.TimeoutExpired:
            os.killpg(process.pid, signal.SIGTERM)
            try:
                process.wait(timeout=30)
            except subprocess.TimeoutExpired:
                os.killpg(process.pid, signal.SIGKILL)
            return False
        finally:
            if owner:
                replace(pid_file, f'{os.getpid()}\n'.encode())


def fixture(data, owner=None):
    if not command(['docker', 'info'], timeout=20):
        record(data, state='incomplete', reason='docker-unavailable')
        return 1
    # The remote ref is fixed. No user checkout, config file, or .env is copied.
    with tempfile.TemporaryDirectory(prefix='run-', dir=STATE) as directory:
        repo = Path(directory) / 'repo'
        if not command(['git', 'clone', '-q', '--depth=1', '--single-branch', '--branch', BRANCH,
                        '--no-tags', '--no-checkout', ORIGIN, str(repo)]):
            record(data, state='incomplete', reason='fetch')
            return 1
        if not command(['git', 'checkout', '-q', '--detach', 'refs/remotes/origin/' + BRANCH], repo):
            record(data, state='incomplete', reason='checkout')
            return 1
        revision = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=repo, text=True).strip()
        path = Path(directory) / 'summary.json'
        success = command(['/bin/bash', 'scripts/security-passive.sh', str(path)], repo, LIMIT_SECONDS, owner)
        try:
            report = aggregate(path, revision)
        except (OSError, ValueError, KeyError, TypeError):
            record(data, state='incomplete', reason='invalid-or-missing-report', revision=revision)
            return 1
        if not success and report['state'] != 'incomplete':
            record(data, state='incomplete', reason='fixture-exit', revision=revision)
            return 1
        record(data, **report)
        return int(report['state'] == 'incomplete')


def tick():
    with (STATE / 'tick.lock').open('a') as mutex:
        try:
            fcntl.flock(mutex, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return 0
        data = read_status()
        local = now().astimezone()
        last = data['lastCompleted']
        request = STATE / 'first-run'
        requested = request.exists()
        if requested:
            data['lastRequest'] = request.read_text()
        if not requested and last and datetime.fromisoformat(last['at']).astimezone().date() == local.date():
            return 0
        # On wake, give the auction's missed calendar event first use. If the
        # auction never starts, permit TV Club at the following hourly retry.
        auction_plist = AGENTS / 'com.verylittlegravitas.ss-auction.zap-sweep.plist'
        auction_log = Path.home() / 'Library/Logs/ss-auction-zap-sweep.log'
        due = local.replace(hour=3, minute=15, second=0, microsecond=0)
        auction_due = due - timedelta(minutes=75)
        if local < due and not requested:
            record(data, state='skipped', reason='before-nightly-window')
            return 0
        if auction_plist.exists() and auction_due - timedelta(minutes=75) <= local < auction_due:
            record(data, state='skipped', reason='auction-due-soon')
            return 0
        if local >= auction_due and auction_plist.exists() and (not auction_log.exists() or auction_log.stat().st_mtime < auction_due.timestamp()):
            grace = data.get('auctionGrace')
            if not grace or datetime.fromisoformat(grace).astimezone().date() != local.date():
                data['auctionGrace'] = local.isoformat()
                grace = data['auctionGrace']
            if local - datetime.fromisoformat(grace) < timedelta(minutes=45):
                record(data, state='skipped', reason='auction-wake-grace')
                return 0
        with auction_lock() as owner:
            if not owner:
                record(data, state='skipped', reason='auction-lock')
                return 0
            # Remove private remnants from interruptions only after obtaining
            # both locks. No child workload can legitimately be using them now.
            for old in STATE.glob('run-*'):
                shutil.rmtree(old)
            try:
                result = fixture(data, owner)
                if result == 0 and requested:
                    request.unlink()
                return result
            except (OSError, subprocess.SubprocessError):
                record(data, state='incomplete', reason='runner-error')
                return 1


def configure():
    runner = STATE / 'mac-security-passive.py'
    AGENTS.mkdir(parents=True, exist_ok=True)
    path = AGENTS / (LABEL + '.plist')
    # Use the host's real Docker CLI (Docker Desktop and Homebrew both work).
    docker = shutil.which('docker')
    if not docker:
        raise SystemExit('Docker CLI missing from PATH')
    envpath = ':'.join([str(Path(docker).parent), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin'])
    conf = dict(Label=LABEL, ProgramArguments=[sys.executable, '-I', str(runner), 'tick'],
                StartCalendarInterval={'Hour': 3, 'Minute': 15}, StartInterval=3600,
                ProcessType='Background', LowPriorityIO=True, Nice=10,
                EnvironmentVariables={'PATH': envpath, 'HOME': str(Path.home()), 'GIT_TERMINAL_PROMPT': '0'},
                StandardOutPath='/dev/null', StandardErrorPath='/dev/null')
    domain = 'gui/' + str(os.getuid())
    service = domain + '/' + LABEL
    loaded = command(['launchctl', 'print', service])
    if loaded and (not path.exists() or plistlib.loads(path.read_bytes()) != conf):
        raise SystemExit('Installed LaunchAgent settings differ. Unload it after the current run before reinstalling.')
    replace(runner, Path(__file__).read_bytes())
    replace(path, plistlib.dumps(conf))
    token = now().isoformat()
    replace(STATE / 'first-run', token.encode())
    if not command(['launchctl', 'enable', service]) or (not loaded and not command(['launchctl', 'bootstrap', domain, str(path)])):
        raise SystemExit('Could not enable and bootstrap the LaunchAgent in this GUI login.')
    return service, token


def install():
    # Reinstalling during a run must not replace its request or PID marker.
    with (STATE / 'tick.lock').open('a') as mutex:
        fcntl.flock(mutex, fcntl.LOCK_EX)
        service, token = configure()
    if not command(['launchctl', 'kickstart', service]):
        raise SystemExit('LaunchAgent installed but kickstart failed.')
    # kickstart returns at process start. Wait for this request's own evidence.
    deadline = time.monotonic() + LIMIT_SECONDS + 600
    while time.monotonic() < deadline:
        if read_status().get('lastRequest') == token:
            return show_status()
        time.sleep(2)
    raise SystemExit('LaunchAgent still running. Use the status command for its result.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='action', required=True)
    for action in ('install', 'status', 'tick'):
        commands.add_parser(action)
    summary = commands.add_parser('summary')
    summary.add_argument('path', type=Path)
    summary.add_argument('revision')
    args = parser.parse_args()
    if args.action == 'summary':
        try:
            report = aggregate(args.path, args.revision)
        except (OSError, ValueError, KeyError, TypeError):
            raise SystemExit('Invalid fixture summary')
        print(json.dumps(report))
        return int(report['state'] == 'incomplete')
    if sys.platform != 'darwin' or socket.gethostname().split('.')[0].lower() != 'shortfall':
        raise SystemExit('Install and run this LaunchAgent on shortfall.')
    os.umask(0o077)
    STATE.mkdir(mode=0o700, parents=True, exist_ok=True)
    STATE.chmod(0o700)
    return {'tick': tick, 'install': install, 'status': show_status}[args.action]()


if __name__ == '__main__':
    sys.exit(main())

"""Serialize a host's fixture runs and reconcile Docker resources owned by this fixture."""
import fcntl
import os
from pathlib import Path
import re
import subprocess
import sys
import uuid

OWNER = 'com.verylittlegravitas.tvclub.passive.owner'
RUN = 'com.verylittlegravitas.tvclub.passive.run'
ROLE = 'com.verylittlegravitas.tvclub.passive.role'


def docker(*args):
    return subprocess.check_output(['docker', *args], text=True).splitlines()


def reconcile(owner, run):
    owner_filter = 'label=' + OWNER + '=' + owner
    label = RUN if run == 'all' else RUN + '=' + run
    # The browser shares the observer's network namespace. Remove it first,
    # including its writable layer and any anonymous volumes containing session data.
    for role in ('browser', 'observer'):
        ids = docker('container', 'ls', '-aq', '--filter', owner_filter, '--filter', 'label=' + label,
                     '--filter', 'label=' + ROLE + '=' + role)
        if ids:
            docker('container', 'rm', '-fv', *ids)
    tags = docker('image', 'ls', '--filter', owner_filter, '--filter', 'label=' + label,
                  '--format', '{{.Repository}}:{{.Tag}}')
    for tag in tags:
        if re.fullmatch(r'tvclub-passive-fixture:[a-f0-9]{32}', tag):
            docker('image', 'rm', tag)


def lock_path():
    state = (Path.home() / 'Library' / 'Application Support' if sys.platform == 'darwin'
             else Path.home() / '.local' / 'state')
    return state / 'atproto-media-passive' / 'docker.lock'


def owner_token(lock, previous=None):
    # The kernel lock and the random identity live in the same inode. Persist the
    # identity before creating resources so a restarted runner can reclaim them.
    lock.seek(0)
    token = lock.read(33)
    if not token:
        token = previous or uuid.uuid4().hex
        lock.write(token)
        lock.flush()
        os.fsync(lock.fileno())
    if not re.fullmatch('[a-f0-9]{32}', token):
        raise RuntimeError('Invalid fixture lock identity')
    return token


def require_lock():
    fd = int(os.environ['TVCLUB_FIXTURE_LOCK_FD'])
    if not os.path.samestat(os.fstat(fd), lock_path().stat()):
        raise RuntimeError('Missing fixture resource lock')
    fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    owner = os.pread(fd, 33, 0).decode('ascii')
    if not re.fullmatch('[a-f0-9]{32}', owner) or owner != os.environ.get('TVCLUB_FIXTURE_OWNER'):
        raise RuntimeError('Missing fixture owner identity')
    return owner


def run_locked(script, summary):
    path = lock_path()
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    legacy = Path.home() / '.cache' / 'tvclub-passive' / 'docker.lock'
    legacy.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with path.open('a+') as lock, legacy.open('a+') as old:
        fcntl.flock(lock, fcntl.LOCK_EX)
        # Older runners use a cache file. Share their flock during the transition,
        # even when state and cache live on different filesystems.
        previous = None
        if not os.path.samestat(os.fstat(old.fileno()), os.fstat(lock.fileno())):
            fcntl.flock(old, fcntl.LOCK_EX)
            existing = os.pread(lock.fileno(), 33, 0).decode('ascii')
            if existing and not re.fullmatch('[a-f0-9]{32}', existing):
                raise RuntimeError('Invalid fixture lock identity')
            previous = owner_token(old, existing)
            if existing and previous != existing:
                raise RuntimeError('Conflicting local fixture owners; inspect their Docker resources before retrying')
            os.set_inheritable(old.fileno(), True)
        os.environ['TVCLUB_FIXTURE_OWNER'] = owner_token(lock, previous)
        os.set_inheritable(lock.fileno(), True)
        os.environ['TVCLUB_FIXTURE_LOCK_FD'] = str(lock.fileno())
        # exec retains the lock across the whole shell, including its EXIT trap.
        # After termination the OS releases it without a stale PID file.
        os.execv('/bin/bash', ['bash', script, '--under-lock', uuid.uuid4().hex, summary])


if __name__ == '__main__':
    if sys.argv[1] == 'lock':
        run_locked(sys.argv[2], sys.argv[3])
    elif sys.argv[1] == 'reconcile' and (sys.argv[2] == 'all' or re.fullmatch('[a-f0-9]{32}', sys.argv[2])):
        reconcile(require_lock(), sys.argv[2])
    else:
        sys.exit(2)

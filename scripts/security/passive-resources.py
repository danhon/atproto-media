"""Serialize a host's fixture runs and reconcile Docker resources owned by this fixture."""
import fcntl
import os
from pathlib import Path
import re
import subprocess
import sys
import uuid

RUN = 'com.verylittlegravitas.tvclub.passive.run'
ROLE = 'com.verylittlegravitas.tvclub.passive.role'


def docker(*args):
    return subprocess.check_output(['docker', *args], text=True).splitlines()


def reconcile(run):
    label = RUN if run == 'all' else RUN + '=' + run
    # The browser shares the observer's network namespace. Remove it first,
    # including its writable layer and any anonymous volumes containing session data.
    for role in ('browser', 'observer'):
        ids = docker('container', 'ls', '-aq', '--filter', 'label=' + label,
                     '--filter', 'label=' + ROLE + '=' + role)
        if ids:
            docker('container', 'rm', '-fv', *ids)
    tags = docker('image', 'ls', '--filter', 'label=' + label,
                  '--format', '{{.Repository}}:{{.Tag}}')
    for tag in tags:
        if re.fullmatch(r'tvclub-passive-fixture:[a-f0-9]{32}', tag):
            docker('image', 'rm', tag)


def lock_path():
    return Path.home() / '.cache' / 'tvclub-passive' / 'docker.lock'


def require_lock():
    fd = int(os.environ['TVCLUB_FIXTURE_LOCK_FD'])
    if not os.path.samestat(os.fstat(fd), lock_path().stat()):
        raise RuntimeError('Missing fixture resource lock')
    fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)


def run_locked(script, summary):
    path = lock_path()
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with path.open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        os.set_inheritable(lock.fileno(), True)
        os.environ['TVCLUB_FIXTURE_LOCK_FD'] = str(lock.fileno())
        # exec retains the lock across the whole shell, including its EXIT trap.
        # After termination the OS releases it without a stale PID file.
        os.execv('/bin/bash', ['bash', script, '--under-lock', uuid.uuid4().hex, summary])


if __name__ == '__main__':
    if sys.argv[1] == 'lock':
        run_locked(sys.argv[2], sys.argv[3])
    elif sys.argv[1] == 'reconcile' and (sys.argv[2] == 'all' or re.fullmatch('[a-f0-9]{32}', sys.argv[2])):
        require_lock()
        reconcile(sys.argv[2])
    else:
        sys.exit(2)

"""Bounded Git execution shared by source and standalone build workflows."""
from contextlib import contextmanager
import os
from pathlib import Path
import shutil
import subprocess
import time

from research_workbench.domain.errors import SourceError

def git(cwd, *args, input=None, check=True, env=None):
    """Execute bounded Git arguments without shell interpolation.

    @param cwd: Authorized working directory for the subprocess.
    @param input: Optional bytes sent to the process stdin.
    @param check: Raise when the subprocess returns a nonzero status.
    @param args: Literal command arguments; no shell interpolation.
    @param env: Optional subprocess environment, including a private index path.
    @pre Inputs satisfy the operation description; dependencies are initialized.
    @post Only the requested Git operation runs.
    @return CompletedProcess: Captured bytes and status
    @throws SourceError: Checked Git failure; TimeoutExpired,OSError: Process failure.
    """
    result = subprocess.run(['git', *args], cwd=cwd, input=input, env=env, capture_output=True, timeout=120)
    if check and result.returncode:
        raise SourceError('git ' + args[0] + ' failed: ' + result.stderr.decode('utf-8', 'replace').strip())
    return result


def git_text(cwd, *args):
    """Read UTF-8 output from a successful Git operation.

    @param cwd: Authorized working directory for the subprocess.
    @param args: Literal command arguments; no shell interpolation.
    @pre Inputs satisfy the operation description; dependencies are initialized.
    @post Requested Git operation completes.
    @return str: Stripped decoded stdout
    @throws SourceError,TimeoutExpired,OSError,UnicodeError: Git or decoding failure.
    """
    return git(cwd, *args).stdout.decode('utf-8').strip()


@contextmanager
def locked_index(cwd, *, wait=0):
    """Prepare an isolated copy of the current worktree's index under Git's lock.

    @param cwd: Repository worktree root.
    @param wait: Maximum seconds to wait for a competing index writer.
    @pre A Git repository exists at cwd.
    @post The original index stays intact unless the supplied publish callback is called successfully.
    @returns A subprocess environment for the copy and a one-use publish callback.
    @throws SourceError: Index is already locked or Git cannot resolve its path.
    @throws OSError: The index cannot be copied, published, or cleaned up.
    """
    raw = git(cwd, 'rev-parse', '--git-path', 'index').stdout
    index = cwd / os.fsdecode(raw.removesuffix(b'\n'))
    pending = index.with_name(index.name + '.lock')
    deadline = time.monotonic() + wait
    while True:
        try:
            lock = pending.open('xb')
            break
        except FileExistsError as e:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise SourceError('Git is updating the staging area. Wait for it to finish and retry.') from e
            time.sleep(min(0.05, remaining))
    published = False

    def publish():
        """Replace the real index with its prepared copy before releasing the lock."""
        nonlocal published
        pending.replace(index)
        published = True

    try:
        with lock, index.open('rb') as original:
            shutil.copyfileobj(original, lock)
        yield {**os.environ, 'GIT_INDEX_FILE': str(pending)}, publish
    finally:
        if not published:
            pending.unlink()


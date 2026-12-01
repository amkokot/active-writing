"""Small, optional progress snapshots for Aw. No server, threads or dependencies.

with ExperimentMonitor(directory, 'Bandwidth sweep') as run:
    for i in range(100):
        run.update(i + 1, 100, message='Replicate', error=0.1)

Snapshots are observations, not job control or evidence of a surviving process.
Monitoring errors never abort the experiment. Keep complete results in the notebook.
"""
import datetime
import json
import math
import os
from pathlib import Path
import re
import tempfile
import time
import uuid


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def ordinary(path):
    path = Path(os.path.abspath(path))
    for parent in [*reversed(path.parents), path]:
        if parent.is_symlink() or getattr(parent, 'is_junction', lambda: False)():
            raise ValueError('Linked monitor paths refused')
    return path


def atomic(path, value):
    ordinary(path)
    raw = json.dumps(value, allow_nan=False, separators=(',', ':')).encode()
    if len(raw) > 32000:
        raise ValueError('Progress record exceeds 32 KB')
    fd, temporary = tempfile.mkstemp(prefix='.monitor-', suffix='.tmp', dir=path.parent)
    try:
        with os.fdopen(fd, 'wb') as stream:
            stream.write(raw)
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary): os.unlink(temporary)


class ExperimentMonitor:
    def __init__(self, directory, title='Experiment', notebook_id=None, cell_id=None, run_id=None, attach=False):
        self.last = -math.inf
        self.error = None
        self.value = None
        self.directory = Path(directory)
        self.path = None
        try:
            self.directory = ordinary(directory)
            self.directory.mkdir(parents=True, exist_ok=True)
            identifier = run_id or uuid.uuid4().hex
            if not re.fullmatch(r'[A-Za-z0-9_-]{1,80}', identifier): raise ValueError('Invalid run ID')
            self.path = self.directory/(identifier+'.json')
            if attach:
                ordinary(self.path)
                if self.path.stat().st_size > 32000: raise ValueError('Oversized progress file')
                self.value = json.loads(self.path.read_text(encoding='utf-8'))
                if self.value['id'] != identifier: raise ValueError('Progress identity differs')
            else:
                self.value = dict(version=1, id=identifier, title=title[:160], status='working',
                                  startedAt=now(), updatedAt=now(), logs=[], history=[])
                for key, value in [('notebookId', notebook_id), ('cellId', cell_id)]:
                    if value is not None:
                        if not re.fullmatch(r'[A-Za-z0-9_-]{1,100}', value): raise ValueError('Invalid notebook/cell ID')
                        self.value[key] = value
                if self.path.exists(): raise ValueError('Existing progress preserved; choose a fresh run ID')
                atomic(self.path, self.value)
                self.register(identifier)
        except (OSError, ValueError, TypeError, KeyError) as error:
            self.error = str(error)

    def register(self, identifier):
        lock = ordinary(self.directory/'index.lock')
        for attempt in range(20):
            try: lock.mkdir(); break
            except FileExistsError:
                if attempt == 19: raise ValueError('Monitor registration busy')
                time.sleep(.05)
        try:
            path = ordinary(self.directory/'index.json')
            if path.exists() and path.stat().st_size > 10000: raise ValueError('Oversized monitor index')
            ids = json.loads(path.read_text(encoding='utf-8')) if path.exists() else []
            if not isinstance(ids, list) or len(ids) > 100 or any(not isinstance(i, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,80}', i) for i in ids):
                raise ValueError('Invalid monitor index')
            atomic(path, [identifier] + [i for i in ids if i != identifier][:99])
        finally: lock.rmdir()

    def update(self, completed=None, total=None, message=None, **metrics):
        if self.error or self.value is None: return False
        try:
            for key, number in [('completed', completed), ('total', total)]:
                if number is not None:
                    number = float(number)
                    if not math.isfinite(number) or number < 0: raise ValueError('Progress must be finite and nonnegative')
                    self.value[key] = number
            if message is not None:
                self.value['message'] = str(message)[:500]
            if metrics:
                self.value['metrics'] = {str(k)[:60]: float(v) for k, v in list(metrics.items())[:8]
                                         if math.isfinite(float(v))}
            if time.monotonic() - self.last < 2: return False
            return self.flush()
        except (OSError, ValueError, TypeError) as error:
            self.error = str(error); return False

    def flush(self):
        if self.error or self.value is None: return False
        try:
            self.value['updatedAt'] = now()
            metrics = self.value.get('metrics')
            if metrics:
                self.value['history'] = (self.value.get('history', []) + [dict(at=now(), metrics=metrics)])[-60:]
            # Keep telemetry bounded even with long Unicode labels or messages.
            while len(json.dumps(self.value, allow_nan=False).encode()) > 30000:
                if self.value.get('history'): self.value['history'].pop(0)
                elif self.value.get('logs'): self.value['logs'].pop(0)
                else: raise ValueError('Progress metadata exceeds bound')
            atomic(self.path, self.value); self.last = time.monotonic(); return True
        except (OSError, ValueError, TypeError) as error:
            self.error = str(error); return False

    def log(self, message):
        if self.value is not None:
            self.value['logs'] = (self.value.get('logs', []) + [str(message)[:500]])[-20:]
        return self.update()

    def finish(self, status='complete', message=None):
        if self.value is None or status not in ('complete', 'failed', 'cancelled'): return False
        self.value['status'] = status
        if message is not None: self.value['message'] = str(message)[:500]
        return self.flush()

    def __enter__(self): return self
    def __exit__(self, kind, value, traceback):
        self.finish('failed' if kind else 'complete', str(value) if kind else None)
        return False

"""Run an explicitly chosen command and mirror its recent console output into Aw.

python awWatch.py --directory REPORT_FOLDER --title 'Sweep' -- python -u sweep.py
No Aw server, extra package, SSH, background daemon or restart is involved.
"""
import argparse
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import sys

spec = importlib.util.spec_from_file_location('aw_monitor', Path(__file__).resolve().parents[1]/'server/aw_monitor.py')
module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)


def observe(run, text):
    text = re.sub(r'\x1b\[[0-?]*[ -/]*[@-~]', '', text).strip()
    if not text: return
    if text.startswith('AW_PROGRESS '):
        try:
            value = json.loads(text[12:])
            metrics = value.get('metrics', {})
            run.update(value.get('completed'), value.get('total'), value.get('message'), **metrics)
            return
        except (ValueError, TypeError, AttributeError): pass
    # Common tqdm-style output; purely observational, no process-control inference.
    match = re.search(r'(\d{1,3})%.*?\b(\d+)\s*/\s*(\d+)\b', text)
    if match: run.update(int(match[2]), int(match[3]))
    run.log(text)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--directory', required=True)
    parser.add_argument('--title', required=True)
    parser.add_argument('--notebook-id')
    parser.add_argument('command', nargs=argparse.REMAINDER)
    args = parser.parse_args()
    command = args.command[1:] if args.command[:1] == ['--'] else args.command
    if not command: parser.error('Supply the explicitly authorized command after --')
    run = module.ExperimentMonitor(args.directory, args.title, notebook_id=args.notebook_id)
    if run.error: print('Aw monitor unavailable: '+run.error, file=sys.stderr)
    child = None
    try:
        child = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                 env={**os.environ, 'PYTHONUNBUFFERED': '1'})
        pending = ''
        while True:
            chunk = os.read(child.stdout.fileno(), 4096)
            if not chunk: break
            sys.stdout.buffer.write(chunk); sys.stdout.buffer.flush()
            pending += chunk.decode('utf-8', errors='replace')
            parts = re.split(r'[\r\n]', pending)
            pending = parts.pop()[-2000:]
            for line in parts: observe(run, line[:2000])
        if pending: observe(run, pending)
        code = child.wait()
        run.finish('complete' if code == 0 else 'failed', f'Command exited with code {code}.')
        return code
    except KeyboardInterrupt:
        # Only the child this user explicitly launched here; never find/stop other jobs.
        if child is not None: child.terminate(); child.wait()
        run.finish('cancelled', 'Command interrupted.'); return 130
    except OSError as error:
        run.finish('failed', str(error)); print(str(error), file=sys.stderr); return 1


if __name__ == '__main__': raise SystemExit(main())

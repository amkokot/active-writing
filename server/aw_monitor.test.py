import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

spec=importlib.util.spec_from_file_location('monitor',Path(__file__).with_name('aw_monitor.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)

class MonitorTrials(unittest.TestCase):
    def setUp(self): self.tmp=tempfile.TemporaryDirectory();self.root=Path(self.tmp.name)
    def tearDown(self): self.tmp.cleanup()
    def test_throttling_keeps_latest_update_for_final_snapshot(self):
        with m.ExperimentMonitor(self.root,'Trial') as run:
            for i in range(1000): run.update(i+1,1000,loss=1/(i+1))
            disk=json.loads(run.path.read_text());self.assertEqual(disk['completed'],1)
            self.assertLessEqual(len(disk['history']),1)
        disk=json.loads(run.path.read_text());self.assertEqual(disk['completed'],1000)
        self.assertEqual(disk['status'],'complete');self.assertEqual(disk['metrics']['loss'],.001)
    def test_failure_retained_without_swallowing_real_exception(self):
        with self.assertRaises(RuntimeError):
            with m.ExperimentMonitor(self.root,'Failure') as run: raise RuntimeError('experiment failed')
        self.assertEqual(json.loads(run.path.read_text())['status'],'failed')
    def test_telemetry_failure_does_not_break_simulation(self):
        self.root.joinpath('blocked').write_text('ordinary file')
        with m.ExperimentMonitor(self.root/'blocked','Disabled') as run:
            self.assertFalse(run.update(1,2));self.assertIsNotNone(run.error)
    def test_output_feed_and_structured_progress_from_external_command(self):
        wrapper=Path(__file__).resolve().parents[1]/'scripts/awWatch.py'
        code='import json; print("replicate ready"); print("AW_PROGRESS "+json.dumps({"completed":7,"total":10,"metrics":{"error":0.125}}))'
        result=subprocess.run([sys.executable,'-B',str(wrapper),'--directory',str(self.root),'--title','External trial','--',sys.executable,'-u','-c',code],capture_output=True,text=True,timeout=15)
        self.assertEqual(result.returncode,0,result.stderr)
        ids=json.loads((self.root/'index.json').read_text());disk=json.loads((self.root/(ids[0]+'.json')).read_text())
        self.assertEqual(disk['completed'],7);self.assertEqual(disk['metrics']['error'],.125)
        self.assertIn('replicate ready',disk['logs']);self.assertEqual(disk['status'],'complete')
        self.assertIn('replicate ready',result.stdout)
    def test_external_failure_keeps_exit_code_and_failure_status(self):
        wrapper=Path(__file__).resolve().parents[1]/'scripts/awWatch.py'
        result=subprocess.run([sys.executable,'-B',str(wrapper),'--directory',str(self.root),'--title','Failure','--',sys.executable,'-c','raise SystemExit(4)'],capture_output=True,timeout=15)
        self.assertEqual(result.returncode,4)
        identifier=json.loads((self.root/'index.json').read_text())[0]
        self.assertEqual(json.loads((self.root/(identifier+'.json')).read_text())['status'],'failed')

if __name__=='__main__': unittest.main()

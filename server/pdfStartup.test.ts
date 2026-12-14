import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pdfWorkQueue, pdfPageLayout, visiblePdfPages } from '../src/pdfViewport.ts';
import { sendPdf } from './pdfResponse.ts';

test('visible page paints before queued offscreen pages and selectable text', async () => {
  const queue = pdfWorkQueue(), order: string[] = [];
  let visible = 2;
  const tasks = [1, 2, 3].map(page => new Promise<void>(resolve => {
    queue.paint(async () => { order.push(`page ${page}`); resolve(); }, () => page === visible ? 10 : 0);
  }));
  tasks.push(new Promise<void>(resolve => { queue.paint(async () => { order.push('text'); resolve(); }, () => -10); }));
  await tasks[1]; visible = 3;
  await Promise.all(tasks); queue.dispose();
  assert.deepEqual(order, ['page 2', 'page 3', 'page 1', 'text']);
  const layout = pdfPageLayout(Array.from({ length: 1000 }, (_, i) => ({ page: i + 1, width: 600, height: 800 })), 1);
  assert.deepEqual([...visiblePdfPages(layout, layout[719].top + 20, 600)], [720]);
  assert.deepEqual([...visiblePdfPages(layout, layout[719].bottom - 100, 600)], [720, 721]);
});

test('PDF transport streams full and partial bytes with correct lengths', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'aw-pdf-startup-'));
  const filename = path.join(folder, 'example.pdf'), bytes = Buffer.from('%PDF-1.7\n' + 'bounded content\n'.repeat(10000));
  await writeFile(filename, bytes);
  const server = createServer((req, res) => { void sendPdf(req, res, filename).catch(() => res.destroy()); });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  const url = `http://127.0.0.1:${address.port}/example.pdf`;
  try {
    const full = await fetch(url);
    assert.equal(full.headers.get('accept-ranges'), 'bytes');
    assert.equal(full.headers.get('content-length'), String(bytes.length));
    assert.deepEqual(Buffer.from(await full.arrayBuffer()), bytes);
    for (const [range, start, end] of [['bytes=9-24', 9, 24], ['bytes=-17', bytes.length - 17, bytes.length - 1], ['bytes=100-', 100, bytes.length - 1]] as const) {
      const partial = await fetch(url, { headers: { Range: range } });
      assert.equal(partial.status, 206);
      assert.equal(partial.headers.get('content-range'), `bytes ${start}-${end}/${bytes.length}`);
      assert.deepEqual(Buffer.from(await partial.arrayBuffer()), bytes.subarray(start, end + 1));
    }
    const invalid = await fetch(url, { headers: { Range: `bytes=${bytes.length}-` } });
    assert.equal(invalid.status, 416); assert.equal((await invalid.arrayBuffer()).byteLength, 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await rm(folder, { recursive: true, force: true });
  }
});

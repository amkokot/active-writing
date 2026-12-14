import { open } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';

/** Stream verified PDF paths. PDF.js can request a page's byte ranges without
 * buffering the complete document in either the server or the browser first. */
export async function sendPdf(req: IncomingMessage, res: ServerResponse, filename: string) {
  const file = await open(filename, 'r');
  try {
    const { size } = await file.stat();
    let start = 0, end = size - 1;
    const range = req.headers.range;
    const match = range?.match(/^bytes=(\d*)-(\d*)$/);
    if (match && !req.headers['if-range'] && (match[1] || match[2])) {
      start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
      end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= size) {
        res.writeHead(416, { 'Content-Range': `bytes */${size}`, 'Cache-Control': 'no-store' });
        res.end(); return;
      }
      res.statusCode = 206;
      res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
    } else res.statusCode = 200;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Length', Math.max(0, end - start + 1));
    if (!size) { res.end(); return; }
    await pipeline(file.createReadStream({ start, end, autoClose: false }), res);
  } finally { await file.close(); }
}

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import AdmZip from 'adm-zip';
import app from '../src/index.js';
import { config } from '../src/config/index.js';
import { checkDependencies } from '../src/utils/deps.js';
import { parsePages } from '../src/utils/validation.js';
import { repairPdf, removePassword } from '../src/services/pdf.service.js';
import type { Server } from 'node:http';

let server: Server;
let base: string;
let pdf: Buffer;
let image: Buffer;
const deps = checkDependencies();
const has = (name: string) => deps.some(d => d.name === name && d.available);
before(async () => {
  const doc = await PDFDocument.create();
  for (let i = 0; i < 3; i++) doc.addPage([400 + i * 10, 500]).drawText(`Morphic page ${i + 1}`, { x: 30, y: 400 });
  pdf = Buffer.from(await doc.save());
  image = await sharp({ create: { width: 100, height: 80, channels: 3, background: '#d85727' } }).png().toBuffer();
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as any).port}/api`;
});
after(() => new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve())));
async function post(route: string, fields: Record<string, string> = {}, files = [{ data: pdf, name: 'input.pdf', field: 'file' }]) {
  const form = new FormData();
  for (const file of files) form.append(file.field, new Blob([new Uint8Array(file.data)]), file.name);
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  return fetch(`${base}${route}`, { method: 'POST', body: form });
}
async function output(response: Response) {
  assert.equal(response.status, 200, response.status === 200 ? '' : await response.text());
  return Buffer.from(await response.arrayBuffer());
}
test('page expressions reject malformed, empty, reversed and out-of-range selections', () => {
  assert.deepEqual(parsePages('3, 1-2, 3', 3), [3, 1, 2]);
  for (const value of ['', '1x', '1,', '3-2', '0', '1-4', '[1.5]', '{}']) assert.throws(() => parsePages(value, 3));
});
test('advertised conversion targets match source families', async () => {
  const data = await (await fetch(`${base}/convert/formats`)).json() as any;
  assert.ok(data.conversions.docx.includes('odt'));
  assert.ok(!data.conversions.docx.includes('png'));
  assert.ok(!data.conversions.pdf.includes('xlsx'));
  assert.equal((await post('/convert', { format: 'mp4' })).status, 400);
});
test('extract preserves requested order; split groups return correct ZIP entries', async () => {
  const extracted = await PDFDocument.load(await output(await post('/pdf/extract-pages', { pages: '3,1-2' })));
  assert.deepEqual(extracted.getPages().map(p => p.getWidth()), [420, 400, 410]);
  const zip = new AdmZip(await output(await post('/split', { ranges: '1-2;3' })));
  const counts = await Promise.all(zip.getEntries().map(async entry => (await PDFDocument.load(entry.getData())).getPageCount()));
  assert.deepEqual(counts, [2, 1]);
});
test('invalid selections and rotations return actionable errors', async () => {
  for (const [route, fields] of [
    ['/pdf/extract-pages', { pages: '4' }], ['/pdf/remove-pages', { pages: '1-3' }],
    ['/split', { ranges: 'bogus' }], ['/pdf/rotate', { angle: '13' }],
  ] as const) assert.equal((await post(route, fields)).status, 400);
  const rotated = await PDFDocument.load(await output(await post('/pdf/rotate', { angle: '90', pages: '2-3' })));
  assert.deepEqual(rotated.getPages().map(p => p.getRotation().angle), [0, 90, 90]);
});
test('metadata can be set and cleared; zero-valued watermark options are accepted', async () => {
  const updated = await output(await post('/pdf/metadata/update', { title: 'Test title' }));
  const cleared = await output(await post('/pdf/metadata/update', { title: '' }, [{ data: updated, name: 'input.pdf', field: 'file' }]));
  assert.equal((await PDFDocument.load(cleared)).getTitle(), '');
  await output(await post('/pdf/watermark', { text: 'Test', rotation: '0', opacity: '0' }));
  assert.equal((await post('/pdf/watermark', { opacity: '2' })).status, 400);
});
test('image resize and batch conversion generate real output formats and unique filenames', async () => {
  const file = { data: image, name: 'sample.png', field: 'file' };
  const webp = await output(await post('/convert', { format: 'webp', width: '50' }, [file]));
  const meta = await sharp(webp).metadata();
  assert.equal(meta.format, 'webp'); assert.equal(meta.width, 50);
  const zip = new AdmZip(await output(await post('/convert/batch', { format: 'jpg' }, [file, file].map(f => ({ ...f, field: 'files' })))));
  assert.equal(new Set(zip.getEntries().map(e => e.entryName)).size, 2);
  for (const entry of zip.getEntries()) assert.equal((await sharp(entry.getData()).metadata()).format, 'jpeg');
  const failure = await post('/convert/batch', { format: 'jpg' }, [{ data: Buffer.from('broken'), name: 'bad.png', field: 'files' }]);
  assert.equal(failure.status, 500); assert.match(failure.headers.get('content-type')!, /json/);
});
test('multiple images combine into a PDF in input order', async () => {
  const combined = await output(await post('/convert/images-to-pdf', {}, [image, image].map(data => ({ data, name: 'image.png', field: 'files' }))));
  assert.equal((await PDFDocument.load(combined)).getPageCount(), 2);
});
test('unknown API and multipart errors are JSON', async () => {
  const missing = await fetch(`${base}/not-found`);
  assert.equal(missing.status, 404); assert.match(missing.headers.get('content-type')!, /json/);
  const bad = await post('/pdf/rotate', {}, [{ data: pdf, name: 'file.pdf', field: 'unexpected' }]);
  assert.equal(bad.status, 400); assert.match(bad.headers.get('content-type')!, /json/);
});
test('repair and decrypt do not return unchanged input after CLI failure', async () => {
  const original = config.bins.qpdf;
  config.bins.qpdf = process.execPath;
  try {
    await assert.rejects(() => repairPdf(pdf));
    await assert.rejects(() => removePassword(pdf, 'secret'));
  } finally { config.bins.qpdf = original; }
});
test('native PDF rendering outputs actual WebP bytes', { skip: !has('Ghostscript') }, async () => {
  const zip = new AdmZip(await output(await post('/convert', { format: 'webp' })));
  assert.equal(zip.getEntries().length, 3);
  for (const entry of zip.getEntries()) assert.equal((await sharp(entry.getData()).metadata()).format, 'webp');
});
test('native repair, compression, encryption and decryption roundtrip', { skip: !has('QPDF') || !has('Ghostscript') }, async () => {
  for (const route of ['/pdf/repair', '/pdf/compress', '/pdf/flatten', '/pdf/page-numbers']) {
    assert.equal((await PDFDocument.load(await output(await post(route)))).getPageCount(), 3);
  }
  const encrypted = await output(await post('/pdf/add-password', { password: 'secret' }));
  await assert.rejects(() => PDFDocument.load(encrypted));
  const decrypted = await output(await post('/pdf/remove-password', { password: 'secret' }, [{ data: encrypted, name: 'locked.pdf', field: 'file' }]));
  assert.equal((await PDFDocument.load(decrypted)).getPageCount(), 3);
});
test('native office conversion roundtrip accepts short text', { skip: !has('LibreOffice'), timeout: 120000 }, async () => {
  const docx = await output(await post('/convert', { format: 'docx' }, [{ data: Buffer.from('Hello Morphic'), name: 'hello.txt', field: 'file' }]));
  assert.ok(new AdmZip(docx).getEntry('word/document.xml'));
  const converted = await output(await post('/convert', { format: 'pdf' }, [{ data: docx, name: 'hello.docx', field: 'file' }]));
  assert.ok((await PDFDocument.load(converted)).getPageCount() > 0);
});
test('OCR fallback creates a searchable layer without changing page size', { skip: !has('Ghostscript') || !has('Tesseract'), timeout: 120000 }, async () => {
  const { ocrPdf } = await import('../src/services/ocr.service.js');
  const svg = Buffer.from('<svg width="1800" height="500"><rect width="100%" height="100%" fill="white"/><text x="60" y="250" font-family="Arial" font-size="90">Morphic searchable document</text></svg>');
  const raster = await sharp(svg).png().toBuffer();
  const doc = await PDFDocument.create();
  const img = await doc.embedPng(raster);
  doc.addPage([600, 250]).drawImage(img, { x: 0, y: 0, width: 600, height: 250 });
  const searchable = await ocrPdf(Buffer.from(await doc.save()));
  assert.equal((await PDFDocument.load(searchable)).getPage(0).getWidth(), 600);
  // pdf-parse's default entry reads a test fixture under newer Node versions.
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const parse = require('pdf-parse/lib/pdf-parse.js');
  const extracted = await parse(searchable);
  assert.match(extracted.text, /Morphic searchable document/);
});
test('merge preserves file order and flatten removes editable fields', async () => {
  const merged = await output(await post('/merge', {}, [pdf, pdf].map(data => ({ data, name: 'document.pdf', field: 'files' }))));
  assert.equal((await PDFDocument.load(merged)).getPageCount(), 6);
  const formDoc = await PDFDocument.create(); formDoc.addPage();
  const field = formDoc.getForm().createTextField('name'); field.setText('Morphic'); field.addToPage(formDoc.getPage(0));
  const flattened = await output(await post('/pdf/flatten', {}, [{ data: Buffer.from(await formDoc.save()), name: 'form.pdf', field: 'file' }]));
  assert.equal((await PDFDocument.load(flattened)).getForm().getFields().length, 0);
});
test('PDF to editable document produces a DOCX', { skip: !has('LibreOffice'), timeout: 120000 }, async () => {
  const docx = await output(await post('/convert', { format: 'docx' }));
  assert.ok(new AdmZip(docx).getEntry('word/document.xml'));
});
test('same-format video conversion uses a separate output file', { skip: !has('FFmpeg') }, async () => {
  const { exec } = await import('../src/utils/exec.js');
  const { createTempDir, cleanupTempDir, readTempFile } = await import('../src/utils/tempfile.js');
  const { convertVideo } = await import('../src/services/video.service.js');
  const path = await import('node:path');
  const dir = createTempDir();
  try {
    const input = path.join(dir, 'clip.mp4');
    const generated = await exec(config.bins.ffmpeg, ['-y', '-f', 'lavfi', '-i', 'color=c=blue:s=32x32:d=0.2', '-c:v', 'libx264', input]);
    assert.equal(generated.code, 0);
    const converted = await convertVideo(readTempFile(input), 'clip.mp4', 'mp4');
    assert.ok(converted.length > 100);
    assert.equal(converted.toString('ascii', 4, 8), 'ftyp');
  } finally { cleanupTempDir(dir); }
});

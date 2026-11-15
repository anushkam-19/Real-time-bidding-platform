import express from 'express';
import { fileTypeFromBuffer } from 'file-type';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, unlink, access } from 'node:fs/promises';
import path from 'node:path';
import { requireLegal, requireUser } from './auth.js';
import { HttpError } from './validation.js';
import { pool } from './db.js';

const allowed = new Set(['image/png', 'image/jpeg', 'image/webp']);
const imageName = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$/i;
const directory = process.env.UPLOAD_DIR
  ? path.resolve(process.env.UPLOAD_DIR)
  : path.resolve(import.meta.dirname, '../../.local-postgres/uploads');

export async function removeUnusedImage(imageUrl) {
  const name = imageUrl?.startsWith('/images/') ? imageUrl.slice('/images/'.length) : '';
  if (!imageName.test(name)) return;
  const referenced = await pool.query('SELECT 1 FROM auctions WHERE image_url=$1 LIMIT 1', [imageUrl]);
  if (referenced.rowCount) return;
  await pool.query('DELETE FROM image_uploads WHERE image_url=$1', [imageUrl]);
  try { await unlink(path.join(directory, name)); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

export async function verifyOwnedImage(imageUrl, userId) {
  if (imageUrl === '/demo-camera.svg') return;
  const { rowCount } = await pool.query('SELECT 1 FROM image_uploads WHERE image_url=$1 AND uploader_id=$2', [imageUrl, userId]);
  if (!rowCount) throw new HttpError(400, 'Upload your own image before creating the auction.');
  try { await access(path.join(directory, imageUrl.slice('/images/'.length))); }
  catch { throw new HttpError(400, 'The uploaded image is no longer available. Upload it again.'); }
}

export async function cleanupOrphanImages() {
  const { rows } = await pool.query(`SELECT i.image_url FROM image_uploads i
    WHERE i.created_at < clock_timestamp() - interval '1 day'
      AND NOT EXISTS (SELECT 1 FROM auctions a WHERE a.image_url=i.image_url)
    LIMIT 100`);
  for (const row of rows) await removeUnusedImage(row.image_url);
}

export function imageRoutes(app) {
  app.get('/images/:name', async (req, res, next) => {
    try {
      if (!imageName.test(req.params.name)) throw new HttpError(404, 'Image not found.');
      const referenced = await pool.query('SELECT 1 FROM auctions WHERE image_url=$1 LIMIT 1', [`/images/${req.params.name}`]);
      if (!referenced.rowCount) throw new HttpError(404, 'Image not found.');
      res.set('Cache-Control', 'public, max-age=300');
      res.set('Content-Type', req.params.name.endsWith('.png') ? 'image/png' : req.params.name.endsWith('.webp') ? 'image/webp' : 'image/jpeg');
      res.sendFile(path.join(directory, req.params.name), error => { if (error) next(error); });
    } catch (error) { next(error); }
  });

  app.post('/api/images', requireUser, requireLegal,
    express.raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: '5mb' }),
    async (req, res, next) => {
      try {
        if (!Buffer.isBuffer(req.body) || !req.body.length) throw new HttpError(400, 'Choose a PNG, JPEG, or WebP image.');
        const detected = await fileTypeFromBuffer(req.body);
        if (!detected || !allowed.has(detected.mime)) throw new HttpError(400, 'Only PNG, JPEG, and WebP images are allowed.');
        let normalized;
        try {
          normalized = await sharp(req.body, { limitInputPixels: 25_000_000, failOn: 'error' })
            .rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 82 }).toBuffer();
        } catch { throw new HttpError(400, 'The image could not be processed. Choose a valid image under 25 megapixels.'); }
        const filename = `${randomUUID()}.webp`;
        const imageUrl = `/images/${filename}`;
        await mkdir(directory, { recursive: true });
        await writeFile(path.join(directory, filename), normalized, { flag: 'wx' });
        try { await pool.query('INSERT INTO image_uploads (image_url,uploader_id) VALUES ($1,$2)', [imageUrl, req.user.id]); }
        catch (error) { await unlink(path.join(directory, filename)).catch(console.error); throw error; }
        res.status(201).json({ imageUrl });
      } catch (error) { next(error); }
    });
}

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { detectImageMimeFromBuffer, resolveSafeUploadPath } from '../src/lib/security';

describe('Avatar Upload Security & Validation', () => {
  let tmpDir: string;

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uzm-avatar-test-'));
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('validates real JPEG, PNG, and WebP magic bytes and rejects forged/dangerous files', () => {
    const validJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    const validWebp = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x24, 0, 0, 0]), Buffer.from('WEBP')]);

    expect(detectImageMimeFromBuffer(validJpeg)).toBe('image/jpeg');
    expect(detectImageMimeFromBuffer(validPng)).toBe('image/png');
    expect(detectImageMimeFromBuffer(validWebp)).toBe('image/webp');

    // Forged or dangerous payloads
    expect(detectImageMimeFromBuffer(Buffer.from('<svg onload=alert(1)>'))).toBeNull();
    expect(detectImageMimeFromBuffer(Buffer.from('<!DOCTYPE html><script>'))).toBeNull();
    expect(detectImageMimeFromBuffer(Buffer.from('MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00'))).toBeNull();
    expect(detectImageMimeFromBuffer(Buffer.from('%PDF-1.7\n1 0 obj'))).toBeNull();
    expect(detectImageMimeFromBuffer(Buffer.from([0xff, 0xd8]))).toBeNull();
  });

  it('enforces auth, file type, magic bytes, 5MB limit, and old file cleanup on avatar endpoints', async () => {
    let currentStoredFilename: string | null = null;

    const app = express();
    const storage = multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, tmpDir),
      filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname).slice(0, 8) || '.png';
        cb(null, `${crypto.randomUUID()}${ext}`);
      },
    });
    const avatarUpload = multer({
      storage,
      limits: { fileSize: 5 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
        if (!allowed.includes(file.mimetype.toLowerCase())) {
          cb(new Error('Unsupported format'));
          return;
        }
        cb(null, true);
      },
    });

    const requireUser: express.RequestHandler = (req, res, next) => {
      if (req.headers.authorization !== 'Bearer valid-user-token') {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      next();
    };

    app.post('/api/me/avatar', requireUser, (req, res) => {
      avatarUpload.single('avatar')(req, res, (err: any) => {
        if (err) {
          res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: err.message });
          return;
        }
        if (!req.file) {
          res.status(400).json({ error: 'Missing file' });
          return;
        }
        const buf = fs.readFileSync(req.file.path);
        const mime = detectImageMimeFromBuffer(buf);
        if (!mime) {
          fs.unlinkSync(req.file.path);
          res.status(400).json({ error: 'Invalid image signature' });
          return;
        }
        if (currentStoredFilename) {
          const oldPath = resolveSafeUploadPath(tmpDir, currentStoredFilename);
          if (oldPath && fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
        }
        currentStoredFilename = req.file.filename;
        res.status(200).json({ avatarUrl: `/uploads/${req.file.filename}` });
      });
    });

    app.delete('/api/me/avatar', requireUser, (_req, res) => {
      if (currentStoredFilename) {
        const oldPath = resolveSafeUploadPath(tmpDir, currentStoredFilename);
        if (oldPath && fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
        currentStoredFilename = null;
      }
      res.status(200).json({ user: { avatarUrl: null } });
    });

    // 1. Reject unauthenticated request
    await request(app).post('/api/me/avatar').expect(401);

    // 2. Reject SVG mimetype
    await request(app)
      .post('/api/me/avatar')
      .set('Authorization', 'Bearer valid-user-token')
      .attach('avatar', Buffer.from('<svg></svg>'), {
        filename: 'xss.svg',
        contentType: 'image/svg+xml',
      })
      .expect(400);

    // 3. Reject fake PNG with HTML magic bytes
    await request(app)
      .post('/api/me/avatar')
      .set('Authorization', 'Bearer valid-user-token')
      .attach('avatar', Buffer.from('<!DOCTYPE html><html>fake</html>'), {
        filename: 'forged.png',
        contentType: 'image/png',
      })
      .expect(400);

    // 4. Reject oversized file (>5 MB)
    const oversized = Buffer.alloc(5 * 1024 * 1024 + 64, 0x00);
    oversized[0] = 0x89;
    oversized[1] = 0x50;
    oversized[2] = 0x4e;
    oversized[3] = 0x47;
    await request(app)
      .post('/api/me/avatar')
      .set('Authorization', 'Bearer valid-user-token')
      .attach('avatar', oversized, { filename: 'huge.png', contentType: 'image/png' })
      .expect(413);

    // 5. Accept valid PNG and then replace it with valid WebP (old file cleaned up)
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
    const res1 = await request(app)
      .post('/api/me/avatar')
      .set('Authorization', 'Bearer valid-user-token')
      .attach('avatar', validPng, { filename: 'p1.png', contentType: 'image/png' })
      .expect(200);
    const firstFile = path.basename(res1.body.avatarUrl);
    expect(fs.existsSync(path.join(tmpDir, firstFile))).toBe(true);

    const validWebp = Buffer.concat([Buffer.from('RIFF'), Buffer.from([16, 0, 0, 0]), Buffer.from('WEBP'), Buffer.from('VP8 ')]);
    const res2 = await request(app)
      .post('/api/me/avatar')
      .set('Authorization', 'Bearer valid-user-token')
      .attach('avatar', validWebp, { filename: 'p2.webp', contentType: 'image/webp' })
      .expect(200);
    const secondFile = path.basename(res2.body.avatarUrl);
    expect(fs.existsSync(path.join(tmpDir, firstFile))).toBe(false);
    expect(fs.existsSync(path.join(tmpDir, secondFile))).toBe(true);

    // 6. Delete avatar removes local file
    await request(app)
      .delete('/api/me/avatar')
      .set('Authorization', 'Bearer valid-user-token')
      .expect(200);
    expect(fs.existsSync(path.join(tmpDir, secondFile))).toBe(false);
  });
});

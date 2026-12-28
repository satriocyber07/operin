import { Hono } from 'hono';

// Minimal Cloudflare Workers binding types (zero extra deps needed)
interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
  exec(query: string): Promise<unknown>;
}

interface R2ObjectBody {
  body: ReadableStream;
  size: number;
  httpMetadata?: { contentType?: string };
}

interface R2Bucket {
  put(
    key: string,
    value: ReadableStream | ArrayBuffer | ArrayBufferView | string | Blob,
    options?: { httpMetadata?: { contentType?: string } }
  ): Promise<unknown>;
  get(key: string): Promise<R2ObjectBody | null>;
  delete(keys: string | string[]): Promise<void>;
}

export interface Env {
  DB: D1Database;
  BUCKET: R2Bucket;
}

interface TransferRow {
  code: string;
  type: 'file' | 'text';
  text_content: string | null;
  expiry_label: string;
  max_downloads: number | null;
  download_count: number;
  expires_at: number;
  created_at: number;
}

interface TransferFileRow {
  id: string;
  transfer_code: string;
  r2_key: string;
  filename: string;
  size_bytes: number;
  content_type: string;
}

const MAX_TOTAL_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB direct Worker limit

const EXPIRY_PRESETS: Record<string, { ms: number; maxDownloads: number | null }> = {
  '1× Unduh': { ms: 24 * 60 * 60 * 1000, maxDownloads: 1 },
  '1 Jam': { ms: 60 * 60 * 1000, maxDownloads: null },
  '24 Jam': { ms: 24 * 60 * 60 * 1000, maxDownloads: null },
  '3 Hari': { ms: 3 * 24 * 60 * 60 * 1000, maxDownloads: null },
};

let schemaReady = false;

async function ensureSchema(db: D1Database) {
  if (schemaReady) return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS transfers (
        code TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        text_content TEXT,
        expiry_label TEXT NOT NULL,
        max_downloads INTEGER,
        download_count INTEGER NOT NULL DEFAULT 0,
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      )`
    )
    .run();
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS transfer_files (
        id TEXT PRIMARY KEY,
        transfer_code TEXT NOT NULL,
        r2_key TEXT NOT NULL,
        filename TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        content_type TEXT NOT NULL
      )`
    )
    .run();
  schemaReady = true;
}

function generateCode(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(100000 + (arr[0] % 900000));
}

async function createUniqueCode(db: D1Database): Promise<string> {
  for (let i = 0; i < 10; i++) {
    const code = generateCode();
    const existing = await db.prepare('SELECT code FROM transfers WHERE code = ?').bind(code).first();
    if (!existing) return code;
  }
  throw new Error('Gagal membuat kode unik. Coba lagi.');
}

async function purgeTransfer(env: Env, code: string) {
  const { results } = await env.DB.prepare(
    'SELECT r2_key FROM transfer_files WHERE transfer_code = ?'
  )
    .bind(code)
    .all<{ r2_key: string }>();

  if (results.length > 0) {
    await env.BUCKET.delete(results.map((r) => r.r2_key));
  }
  await env.DB.prepare('DELETE FROM transfer_files WHERE transfer_code = ?').bind(code).run();
  await env.DB.prepare('DELETE FROM transfers WHERE code = ?').bind(code).run();
}

const app = new Hono<{ Bindings: Env }>();

// Health check
app.get('/api/health', (c) => {
  return c.json({ ok: true, service: 'operin', timestamp: new Date().toISOString() });
});

// Create transfer (File upload via multipart/form-data OR Text via application/json)
app.post('/api/transfers', async (c) => {
  await ensureSchema(c.env.DB);
  const contentType = c.req.header('content-type') || '';
  const now = Date.now();

  // Case 1: Text transfer
  if (contentType.includes('application/json')) {
    const body = await c.req.json<{ text?: string; expiry?: string }>();
    const text = (body.text || '').trim();
    if (!text) {
      return c.json({ error: 'Teks tidak boleh kosong.' }, 400);
    }
    if (text.length > 100_000) {
      return c.json({ error: 'Teks terlalu panjang (maksimal 100.000 karakter).' }, 400);
    }

    const expiryLabel = body.expiry && EXPIRY_PRESETS[body.expiry] ? body.expiry : '1 Jam';
    const preset = EXPIRY_PRESETS[expiryLabel];
    const code = await createUniqueCode(c.env.DB);
    const expiresAt = now + preset.ms;

    await c.env.DB.prepare(
      `INSERT INTO transfers (code, type, text_content, expiry_label, max_downloads, download_count, expires_at, created_at)
       VALUES (?, 'text', ?, ?, ?, 0, ?, ?)`
    )
      .bind(code, text, expiryLabel, preset.maxDownloads, expiresAt, now)
      .run();

    return c.json({
      code,
      type: 'text',
      textContent: text,
      expiryLabel,
      expiresAt,
      files: [],
    });
  }

  // Case 2: File upload (multipart/form-data)
  if (contentType.includes('multipart/form-data')) {
    const form = await c.req.formData();
    const expiryRaw = String(form.get('expiry') || '1 Jam');
    const expiryLabel = EXPIRY_PRESETS[expiryRaw] ? expiryRaw : '1 Jam';
    const preset = EXPIRY_PRESETS[expiryLabel];
    const existingCode = form.get('code') ? String(form.get('code')).replace(/\D/g, '') : null;

    const uploadedEntries = form.getAll('files');
    const fileObjs = uploadedEntries.filter((f): f is File => f instanceof File && f.size > 0);
    if (fileObjs.length === 0) {
      return c.json({ error: 'Pilih minimal 1 file untuk dioper.' }, 400);
    }

    const batchBytes = fileObjs.reduce((sum, f) => sum + f.size, 0);
    if (batchBytes > MAX_TOTAL_UPLOAD_BYTES) {
      return c.json({ error: 'Ukuran total maksimal 100 MB per operan.' }, 413);
    }

    let code = existingCode;
    let expiresAt = now + preset.ms;

    if (code) {
      const existing = await c.env.DB.prepare('SELECT * FROM transfers WHERE code = ?')
        .bind(code)
        .first<TransferRow>();
      if (!existing || existing.expires_at < now) {
        code = null;
      } else {
        const sizeRow = await c.env.DB.prepare(
          'SELECT COALESCE(SUM(size_bytes), 0) as total FROM transfer_files WHERE transfer_code = ?'
        )
          .bind(code)
          .first<{ total: number }>();
        if ((sizeRow?.total ?? 0) + batchBytes > MAX_TOTAL_UPLOAD_BYTES) {
          return c.json({ error: 'Total ukuran semua file maksimal 100 MB per operan.' }, 413);
        }
        expiresAt = existing.expires_at;
      }
    }

    if (!code) {
      code = await createUniqueCode(c.env.DB);
      await c.env.DB.prepare(
        `INSERT INTO transfers (code, type, text_content, expiry_label, max_downloads, download_count, expires_at, created_at)
         VALUES (?, 'file', NULL, ?, ?, 0, ?, ?)`
      )
        .bind(code, expiryLabel, preset.maxDownloads, expiresAt, now)
        .run();
    }

    for (const file of fileObjs) {
      const id = crypto.randomUUID();
      const r2Key = `transfers/${code}/${id}`;
      const mime = file.type || 'application/octet-stream';
      await c.env.BUCKET.put(r2Key, file.stream(), {
        httpMetadata: { contentType: mime },
      });

      await c.env.DB.prepare(
        `INSERT INTO transfer_files (id, transfer_code, r2_key, filename, size_bytes, content_type)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
        .bind(id, code, r2Key, file.name, file.size, mime)
        .run();
    }

    const { results: allFiles } = await c.env.DB.prepare(
      'SELECT id, filename, size_bytes, content_type FROM transfer_files WHERE transfer_code = ?'
    )
      .bind(code)
      .all<Omit<TransferFileRow, 'transfer_code' | 'r2_key'>>();

    return c.json({
      code,
      type: 'file',
      expiryLabel,
      expiresAt,
      files: allFiles.map((f) => ({
        id: f.id,
        name: f.filename,
        size: f.size_bytes,
        contentType: f.content_type,
      })),
    });
  }

  return c.json({ error: 'Format request tidak didukung.' }, 400);
});

// Update expiry on an active transfer
app.patch('/api/transfers/:code', async (c) => {
  await ensureSchema(c.env.DB);
  const code = c.req.param('code').replace(/\D/g, '');
  const body = await c.req.json<{ expiry?: string }>();
  const expiryLabel = body.expiry && EXPIRY_PRESETS[body.expiry] ? body.expiry : null;
  if (!expiryLabel) {
    return c.json({ error: 'Pilihan masa berlaku tidak valid.' }, 400);
  }

  const preset = EXPIRY_PRESETS[expiryLabel];
  const expiresAt = Date.now() + preset.ms;

  await c.env.DB.prepare(
    'UPDATE transfers SET expiry_label = ?, max_downloads = ?, expires_at = ? WHERE code = ?'
  )
    .bind(expiryLabel, preset.maxDownloads, expiresAt, code)
    .run();

  return c.json({ ok: true, expiryLabel, expiresAt });
});

// Delete a single file from a transfer
app.delete('/api/transfers/:code/files/:fileId', async (c) => {
  await ensureSchema(c.env.DB);
  const code = c.req.param('code').replace(/\D/g, '');
  const fileId = c.req.param('fileId');

  const row = await c.env.DB.prepare(
    'SELECT r2_key FROM transfer_files WHERE id = ? AND transfer_code = ?'
  )
    .bind(fileId, code)
    .first<{ r2_key: string }>();

  if (row) {
    await c.env.BUCKET.delete(row.r2_key);
    await c.env.DB.prepare('DELETE FROM transfer_files WHERE id = ?').bind(fileId).run();
  }

  const remaining = await c.env.DB.prepare(
    'SELECT COUNT(*) as cnt FROM transfer_files WHERE transfer_code = ?'
  )
    .bind(code)
    .first<{ cnt: number }>();

  if (!remaining || remaining.cnt === 0) {
    await c.env.DB.prepare('DELETE FROM transfers WHERE code = ?').bind(code).run();
  }

  return c.json({ ok: true, remaining: remaining?.cnt ?? 0 });
});

// Get transfer metadata by 6-digit code
app.get('/api/transfers/:code', async (c) => {
  await ensureSchema(c.env.DB);
  const code = c.req.param('code').replace(/\D/g, '');
  const transfer = await c.env.DB.prepare('SELECT * FROM transfers WHERE code = ?')
    .bind(code)
    .first<TransferRow>();

  if (!transfer) {
    return c.json({ expired: true, error: 'Kode tidak ditemukan atau sudah hangus.' }, 410);
  }

  const now = Date.now();
  const { results: files } = await c.env.DB.prepare(
    'SELECT id, filename, size_bytes, content_type FROM transfer_files WHERE transfer_code = ?'
  )
    .bind(code)
    .all<Omit<TransferFileRow, 'transfer_code' | 'r2_key'>>();

  const maxAllowedDownloads =
    transfer.max_downloads !== null
      ? transfer.max_downloads * Math.max(1, files.length)
      : null;

  if (
    transfer.expires_at < now ||
    (maxAllowedDownloads !== null && transfer.download_count >= maxAllowedDownloads)
  ) {
    await purgeTransfer(c.env, code);
    return c.json({ expired: true, error: 'Operan ini sudah hangus.' }, 410);
  }

  // For 1× Unduh text transfers, consume immediately after returning once
  if (transfer.type === 'text' && transfer.max_downloads !== null) {
    const nextCount = transfer.download_count + 1;
    if (nextCount >= transfer.max_downloads) {
      await purgeTransfer(c.env, code);
    } else {
      await c.env.DB.prepare('UPDATE transfers SET download_count = ? WHERE code = ?')
        .bind(nextCount, code)
        .run();
    }
  }

  return c.json({
    code: transfer.code,
    type: transfer.type,
    textContent: transfer.text_content,
    expiryLabel: transfer.expiry_label,
    expiresAt: transfer.expires_at,
    maxDownloads: transfer.max_downloads,
    downloadCount: transfer.download_count,
    files: files.map((f) => ({
      id: f.id,
      name: f.filename,
      size: f.size_bytes,
      contentType: f.content_type,
    })),
  });
});

// Stream file download directly from R2
app.get('/api/transfers/:code/files/:fileId', async (c) => {
  await ensureSchema(c.env.DB);
  const code = c.req.param('code').replace(/\D/g, '');
  const fileId = c.req.param('fileId');

  const transfer = await c.env.DB.prepare('SELECT * FROM transfers WHERE code = ?')
    .bind(code)
    .first<TransferRow>();

  if (!transfer || transfer.expires_at < Date.now()) {
    if (transfer) await purgeTransfer(c.env, code);
    return c.json({ expired: true, error: 'Operan ini sudah hangus.' }, 410);
  }

  const countRow = await c.env.DB.prepare(
    'SELECT COUNT(*) as cnt FROM transfer_files WHERE transfer_code = ?'
  )
    .bind(code)
    .first<{ cnt: number }>();

  const maxAllowedDownloads =
    transfer.max_downloads !== null
      ? transfer.max_downloads * Math.max(1, countRow?.cnt ?? 1)
      : null;

  if (maxAllowedDownloads !== null && transfer.download_count >= maxAllowedDownloads) {
    await purgeTransfer(c.env, code);
    return c.json({ expired: true, error: 'Operan ini sudah hangus.' }, 410);
  }

  const fileRow = await c.env.DB.prepare(
    'SELECT * FROM transfer_files WHERE id = ? AND transfer_code = ?'
  )
    .bind(fileId, code)
    .first<TransferFileRow>();

  if (!fileRow) {
    return c.json({ error: 'File tidak ditemukan.' }, 404);
  }

  const obj = await c.env.BUCKET.get(fileRow.r2_key);
  if (!obj) {
    return c.json({ expired: true, error: 'File sudah terhapus.' }, 410);
  }

  // Track download count
  await c.env.DB.prepare('UPDATE transfers SET download_count = download_count + 1 WHERE code = ?')
    .bind(code)
    .run();

  // RFC 5987 safe header: prevents HTTP 500 crash on emoji / non-ASCII filenames
  const asciiFallback = fileRow.filename.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');
  const encodedUtf8 = encodeURIComponent(fileRow.filename);
  const headers = new Headers();
  headers.set('Content-Type', fileRow.content_type || 'application/octet-stream');
  headers.set('Content-Length', String(fileRow.size_bytes));
  headers.set(
    'Content-Disposition',
    `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8}`
  );
  headers.set('Cache-Control', 'no-store');

  return new Response(obj.body, { headers });
});

export default {
  fetch: app.fetch,
  async scheduled(_controller: unknown, env: Env) {
    await ensureSchema(env.DB);
    const { results } = await env.DB.prepare(
      'SELECT code FROM transfers WHERE expires_at < ?'
    )
      .bind(Date.now())
      .all<{ code: string }>();

    for (const row of results) {
      await purgeTransfer(env, row.code);
    }
  },
};

CREATE TABLE IF NOT EXISTS transfers (
  code TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('file', 'text')),
  text_content TEXT,
  expiry_label TEXT NOT NULL,
  max_downloads INTEGER,
  download_count INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS transfer_files (
  id TEXT PRIMARY KEY,
  transfer_code TEXT NOT NULL,
  r2_key TEXT NOT NULL,
  filename TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  content_type TEXT NOT NULL,
  FOREIGN KEY (transfer_code) REFERENCES transfers(code) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_transfers_expires_at ON transfers(expires_at);
CREATE INDEX IF NOT EXISTS idx_transfer_files_code ON transfer_files(transfer_code);

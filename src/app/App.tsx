import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  MessageSquareText,
  Moon,
  QrCode,
  Send,
  Sun,
} from 'lucide-react';
import { LogoBall, SiOper, SiTangkap } from './components/SiOper';

type ScreenView =
  | 'home'
  | 'enter-code'
  | 'compose-text'
  | 'uploading'
  | 'ready'
  | 'connecting-code'
  | 'downloading'
  | 'caught'
  | 'receive-file'
  | 'receive-text'
  | 'expired';

interface FileItem {
  id: string;
  name: string;
  size: number;
  ext: string;
  contentType?: string;
}

interface TransferPayload {
  code: string;
  type: 'file' | 'text';
  textContent?: string | null;
  expiryLabel: string;
  expiresAt: number;
  files: { id: string; name: string; size: number; contentType?: string }[];
}

const EXPIRY_OPTIONS = ['1× Unduh', '1 Jam', '24 Jam', '3 Hari'] as const;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatRemaining(expiresAt: number): string {
  const diffMs = expiresAt - Date.now();
  if (diffMs <= 0) return 'Segera hangus';
  const mins = Math.ceil(diffMs / 60000);
  if (mins < 60) return `Berlaku ${mins} menit lagi`;
  const hours = Math.ceil(mins / 60);
  if (hours < 24) return `Berlaku ${hours} jam lagi`;
  const days = Math.ceil(hours / 24);
  return `Berlaku ${days} hari lagi`;
}

function getExt(name: string): string {
  const parts = name.split('.');
  return parts.length > 1 ? parts.pop()!.slice(0, 4).toUpperCase() : 'FILE';
}

function extColor(ext: string): { bg: string; fg: string } {
  if (['PDF', 'DOC', 'DOCX'].includes(ext)) return { bg: '#FF5C28', fg: '#FFFFFF' };
  if (['ZIP', 'RAR', '7Z'].includes(ext)) return { bg: '#FFB800', fg: '#141619' };
  if (['PNG', 'JPG', 'JPEG', 'WEBP', 'MP4'].includes(ext)) return { bg: '#16A34A', fg: '#FFFFFF' };
  return { bg: '#141619', fg: '#FAF9F5' };
}

export default function App() {
  const reduceMotion = useReducedMotion();

  // Dynamic base URL (automatically follows localhost, *.workers.dev, or future custom domain)
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const host = typeof window !== 'undefined' ? window.location.host : '';

  // Theme (Light / Dark)
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('operin-theme');
    if (saved === 'dark' || saved === 'light') return saved;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('operin-theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0C120F' : '#F6FAF6');
  }, [theme]);

  const [view, setView] = useState<ScreenView>('home');
  const [isDragging, setIsDragging] = useState(false);
  const dragCounter = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Active sent transfer state
  const [shareCode, setShareCode] = useState('');
  const [shareType, setShareType] = useState<'file' | 'text'>('file');
  const [files, setFiles] = useState<FileItem[]>([]);
  const [expiry, setExpiry] = useState<(typeof EXPIRY_OPTIONS)[number]>('1 Jam');
  const [uploadingCount, setUploadingCount] = useState(0);

  // Active received transfer state
  const [receivedTransfer, setReceivedTransfer] = useState<TransferPayload | null>(null);
  const [downloadingName, setDownloadingName] = useState('');
  const [downloadedBytes, setDownloadedBytes] = useState(0);

  // Progress & speed telemetry
  const [progress, setProgress] = useState(0);
  const [speedMbps, setSpeedMbps] = useState(0);
  const [copiedPulse, setCopiedPulse] = useState(false);

  // Compose text state
  const [textNote, setTextNote] = useState('');
  const [submittingText, setSubmittingText] = useState(false);

  // Receive 6-digit code slots
  const [codeDigits, setCodeDigits] = useState<string[]>(['', '', '', '', '', '']);
  const codeRefs = useRef<(HTMLInputElement | null)[]>([]);
  const [pendingCode, setPendingCode] = useState('');

  // Dynamic tab title per screen & progress
  useEffect(() => {
    const titles: Record<ScreenView, string> = {
      home: 'operin. — Kirim & Terima File Secepat Kilat Tanpa Login',
      'enter-code': 'Terima File · operin.',
      'compose-text': 'Oper Teks & Link · operin.',
      uploading: `Mengunggah ${progress}% · operin.`,
      ready: shareCode ? `Kode ${shareCode.slice(0, 3)}-${shareCode.slice(3)} · operin.` : 'Siap Dioper · operin.',
      'connecting-code': 'Menjemput Operan... · operin.',
      downloading: `Mengunduh ${progress}% · operin.`,
      caught: 'Berhasil Ditangkap! · operin.',
      'receive-file': 'Unduh File · operin.',
      'receive-text': 'Operan Teks · operin.',
      expired: 'Operan Hangus · operin.',
    };
    document.title = titles[view];
  }, [view, progress, shareCode]);

  // Toast
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  // Real API lookup by 6-digit code
  const lookupCode = useCallback(async (rawCode: string) => {
    const clean = rawCode.replace(/\D/g, '').slice(0, 6);
    if (clean.length < 6) {
      showToast('Masukkan lengkap 6 digit kode dari pengirim.');
      return;
    }
    setPendingCode(clean);
    setView('connecting-code');

    const startedAt = Date.now();
    try {
      const res = await fetch(`/api/transfers/${clean}`);
      const elapsed = Date.now() - startedAt;
      // Keep minimum 420ms so Si Oper transition feels intentional, never flickery
      if (elapsed < 420) {
        await new Promise((r) => setTimeout(r, 420 - elapsed));
      }

      if (!res.ok) {
        setReceivedTransfer(null);
        setView('expired');
        return;
      }

      const data = (await res.json()) as TransferPayload;
      setReceivedTransfer(data);
      setView(data.type === 'text' ? 'receive-text' : 'receive-file');
    } catch {
      showToast('Gagal terhubung ke server. Coba lagi.');
      setView('enter-code');
    }
  }, [showToast]);

  // Auto-open deep link /k/:code on initial load
  useEffect(() => {
    const match = window.location.pathname.match(/^\/k\/(\d{6})\/?$/);
    if (match) {
      const code = match[1];
      setCodeDigits(code.split(''));
      lookupCode(code);
    }
  }, [lookupCode]);

  // Real file upload via XMLHttpRequest (gives real-time upload progress & speed!)
  const uploadFiles = useCallback(
    (fileList: FileList) => {
      const picked = Array.from(fileList);
      if (picked.length === 0) return;

      const totalPickedBytes = picked.reduce((sum, f) => sum + f.size, 0);
      if (totalPickedBytes > 100 * 1024 * 1024) {
        showToast('Ukuran total maksimal 100 MB per operan.');
        return;
      }

      setUploadingCount(picked.length);
      setProgress(0);
      setSpeedMbps(0);
      setView('uploading');

      const form = new FormData();
      form.append('expiry', expiry);
      if (shareCode && shareType === 'file') {
        form.append('code', shareCode);
      }
      for (const file of picked) {
        form.append('files', file);
      }

      const xhr = new XMLHttpRequest();
      const startTime = performance.now();

      xhr.upload.onprogress = (ev) => {
        if (!ev.lengthComputable) return;
        const pct = Math.min(99, Math.round((ev.loaded / ev.total) * 100));
        setProgress(pct);
        const secs = Math.max((performance.now() - startTime) / 1000, 0.1);
        const mbps = ev.loaded / (1024 * 1024) / secs;
        setSpeedMbps(Number(mbps.toFixed(1)));
      };

      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText) as TransferPayload & { error?: string };
          if (xhr.status >= 200 && xhr.status < 300 && data.code) {
            setProgress(100);
            setShareCode(data.code);
            setShareType('file');
            setFiles(
              data.files.map((f) => ({
                id: f.id,
                name: f.name,
                size: f.size,
                ext: getExt(f.name),
                contentType: f.contentType,
              }))
            );
            window.setTimeout(() => setView('ready'), 240);
          } else {
            showToast(data.error || 'Gagal mengunggah file.');
            setView(files.length > 0 ? 'ready' : 'home');
          }
        } catch {
          showToast('Respons server tidak valid.');
          setView(files.length > 0 ? 'ready' : 'home');
        }
      };

      xhr.onerror = () => {
        showToast('Koneksi gagal saat mengunggah. Coba lagi.');
        setView(files.length > 0 ? 'ready' : 'home');
      };

      xhr.open('POST', '/api/transfers');
      xhr.send(form);
    },
    [expiry, files.length, shareCode, shareType, showToast]
  );

  // Real text transfer creation
  const submitTextTransfer = async () => {
    const trimmed = textNote.trim();
    if (!trimmed) {
      showToast('Tulis atau tempel teks terlebih dahulu.');
      return;
    }
    setSubmittingText(true);
    try {
      const res = await fetch('/api/transfers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: trimmed, expiry }),
      });
      const data = (await res.json()) as TransferPayload & { error?: string };
      if (!res.ok || !data.code) {
        showToast(data.error || 'Gagal membuat kode teks.');
        return;
      }
      setShareCode(data.code);
      setShareType('text');
      setFiles([]);
      setView('ready');
    } catch {
      showToast('Gagal terhubung ke server.');
    } finally {
      setSubmittingText(false);
    }
  };

  // Real update expiry on active transfer
  const handleChangeExpiry = async (opt: (typeof EXPIRY_OPTIONS)[number]) => {
    setExpiry(opt);
    if (!shareCode) return;
    try {
      await fetch(`/api/transfers/${shareCode}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expiry: opt }),
      });
      showToast(`Masa berlaku diubah ke ${opt}.`);
    } catch {
      showToast('Gagal mengubah masa berlaku.');
    }
  };

  // Real delete file from active transfer
  const handleRemoveFile = async (fileId: string) => {
    const next = files.filter((x) => x.id !== fileId);
    setFiles(next);
    if (shareCode) {
      try {
        await fetch(`/api/transfers/${shareCode}/files/${fileId}`, { method: 'DELETE' });
      } catch {
        // ignore network hiccup
      }
    }
    if (next.length === 0) {
      setShareCode('');
      setView('home');
    }
  };

  // Real file download with real stream progress
  const downloadFiles = async (targetFiles: { id: string; name: string; size: number }[]) => {
    if (!receivedTransfer || targetFiles.length === 0) return;

    const totalDownloadSize = targetFiles.reduce((s, f) => s + f.size, 0);
    setDownloadedBytes(totalDownloadSize);
    setProgress(0);
    setSpeedMbps(0);
    setView('downloading');

    let loadedAcrossAll = 0;
    const startedAt = performance.now();

    try {
      for (const file of targetFiles) {
        setDownloadingName(file.name);
        const res = await fetch(`/api/transfers/${receivedTransfer.code}/files/${file.id}`);
        if (!res.ok) {
          if (res.status === 410) {
            setView('expired');
            return;
          }
          throw new Error('Gagal mengunduh file.');
        }

        const reader = res.body?.getReader();
        const chunks: Uint8Array<ArrayBuffer>[] = [];

        if (reader) {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
              chunks.push(new Uint8Array(value));
              loadedAcrossAll += value.byteLength;
              const pct = totalDownloadSize > 0
                ? Math.min(100, Math.round((loadedAcrossAll / totalDownloadSize) * 100))
                : 100;
              setProgress(pct);
              const secs = Math.max((performance.now() - startedAt) / 1000, 0.1);
              setSpeedMbps(Number((loadedAcrossAll / (1024 * 1024) / secs).toFixed(1)));
            }
          }
        }

        const blob = new Blob(chunks);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = file.name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 3000);
      }

      setProgress(100);
      window.setTimeout(() => setView('caught'), 260);
    } catch {
      showToast('Gagal mengunduh file. Coba lagi.');
      setView('receive-file');
    }
  };

  // Global drag & drop listeners
  useEffect(() => {
    const onDragEnter = (e: DragEvent) => {
      e.preventDefault();
      dragCounter.current += 1;
      if (e.dataTransfer?.types?.includes('Files')) {
        setIsDragging(true);
      }
    };
    const onDragOver = (e: DragEvent) => e.preventDefault();
    const onDragLeave = (e: DragEvent) => {
      e.preventDefault();
      dragCounter.current -= 1;
      if (dragCounter.current <= 0) {
        dragCounter.current = 0;
        setIsDragging(false);
      }
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      dragCounter.current = 0;
      setIsDragging(false);
      if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
        uploadFiles(e.dataTransfer.files);
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [uploadFiles]);

  // Auto-focus first code digit when entering Terima view
  useEffect(() => {
    if (view === 'enter-code') {
      const id = window.setTimeout(() => codeRefs.current[0]?.focus(), 180);
      return () => window.clearTimeout(id);
    }
  }, [view]);

  const totalSize = files.reduce((acc, f) => acc + f.size, 0);
  const shareUrl = shareCode ? `${origin}/k/${shareCode}` : '';
  const shareDisplayUrl = shareCode ? `${host}/k/${shareCode}` : '';

  // Code input handlers
  const handleCodeChange = (idx: number, val: string) => {
    const clean = val.replace(/\D/g, '').slice(-1);
    const updated = [...codeDigits];
    updated[idx] = clean;
    setCodeDigits(updated);
    if (clean && idx < 5) {
      codeRefs.current[idx + 1]?.focus();
    }
  };

  const handleCodeKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !codeDigits[idx] && idx > 0) {
      codeRefs.current[idx - 1]?.focus();
    }
    if (e.key === 'Enter') {
      lookupCode(codeDigits.join(''));
    }
  };

  const handleCodePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const updated = ['', '', '', '', '', ''];
    for (let i = 0; i < pasted.length; i++) updated[i] = pasted[i];
    setCodeDigits(updated);
    codeRefs.current[Math.min(pasted.length, 5)]?.focus();
  };

  const resetHome = () => {
    setFiles([]);
    setShareCode('');
    setReceivedTransfer(null);
    setCodeDigits(['', '', '', '', '', '']);
    setView('home');
    if (window.location.pathname !== '/') {
      window.history.replaceState({}, '', '/');
    }
  };

  const copyText = async (txt: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(txt);
    } catch {
      // fallback
    }
    setCopiedPulse(true);
    window.setTimeout(() => setCopiedPulse(false), 650);
    showToast(msg);
  };

  const pageVariants = reduceMotion
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : {
        initial: { opacity: 0, y: 8, scale: 0.985 },
        animate: { opacity: 1, y: 0, scale: 1 },
        exit: { opacity: 0, y: -6, scale: 0.985 },
      };

  return (
    <div className="min-h-dvh flex flex-col justify-between relative overflow-x-hidden">
      {/* Hidden native file input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            uploadFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* TOP NAVBAR */}
      <header className="w-full max-w-[1120px] mx-auto px-4 sm:px-10 pt-4 sm:pt-8 flex items-center justify-between gap-3 shrink-0 relative z-30">
        <button
          onClick={resetHome}
          className="flex items-center gap-2.5 cursor-pointer focus:outline-none"
          aria-label="Kembali ke beranda operin"
        >
          <LogoBall size={32} />
          <span className="font-display font-extrabold text-[23px] sm:text-[27px] leading-none">
            <span>oper</span>
            <span className="text-[var(--pitch)]">in</span>
            <span className="text-[var(--yellow)]">.</span>
          </span>
        </button>

        <div className="flex items-center gap-2.5">
          {view !== 'home' && (
            <button
              onClick={resetHome}
              className="px-3.5 py-2 rounded-full bg-[var(--surface)] border-[1.5px] border-[var(--border)] text-xs sm:text-[13px] font-bold flex items-center gap-1.5 cursor-pointer hover:border-[var(--border-strong)] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Beranda</span>
            </button>
          )}

          <button
            onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            aria-label={theme === 'light' ? 'Aktifkan Dark Mode' : 'Aktifkan Light Mode'}
            className="w-10 h-10 rounded-full bg-[var(--surface)] border-[1.5px] border-[var(--border)] flex items-center justify-center cursor-pointer hover:border-[var(--border-strong)] transition-colors shrink-0"
          >
            {theme === 'light' ? (
              <Moon className="w-[18px] h-[18px] text-[var(--ink)]" />
            ) : (
              <Sun className="w-[18px] h-[18px] text-[var(--yellow)]" />
            )}
          </button>
        </div>
      </header>

      {/* MAIN CONTENT STAGE */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 sm:px-8 py-4 sm:py-6 relative z-10">
        <AnimatePresence mode="wait">
          {/* ===================================== */}
          {/* HOME: 2-CARD CHOICE (KIRIM / TERIMA)  */}
          {/* ===================================== */}
          {view === 'home' && (
            <motion.section
              key="home-2cards"
              {...pageVariants}
              transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
              className="w-full max-w-[780px] flex flex-col items-center"
            >
              <div className="text-center mb-5 sm:mb-10">
                <h1 className="font-display font-extrabold text-[26px] sm:text-[54px] leading-[1.08] tracking-tight">
                  Mau oper apa hari ini?
                </h1>
                <p className="mt-2 text-[13px] sm:text-[16px] text-[var(--ink-muted)] font-medium">
                  <span className="sm:hidden">Tanpa login · Aman · Otomatis terhapus</span>
                  <span className="hidden sm:inline">Tanpa login · Aman & pribadi · Otomatis terhapus</span>
                </p>
              </div>

              <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-6">
                {/* CARD 1: KIRIM FILE */}
                <motion.button
                  onClick={() => fileInputRef.current?.click()}
                  whileHover={reduceMotion ? undefined : { y: -3 }}
                  whileTap={reduceMotion ? undefined : { y: 2, scale: 0.99 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 22 }}
                  className="card-tactile group rounded-[22px] sm:rounded-[26px] p-4 sm:p-8 flex sm:flex-col items-center sm:justify-between gap-3.5 sm:gap-6 text-left sm:text-center cursor-pointer"
                >
                  <div className="shrink-0">
                    <div className="sm:hidden">
                      <SiOper state="idle" size={72} />
                    </div>
                    <div className="hidden sm:block">
                      <SiOper state="idle" size={136} />
                    </div>
                  </div>

                  <div className="flex-1 min-w-0 flex flex-col sm:items-center gap-1">
                    <h2 className="font-display font-extrabold text-[19px] sm:text-[28px] leading-tight">
                      Kirim File
                    </h2>
                    <p className="text-[12.5px] sm:text-[14.5px] text-[var(--ink-muted)] font-medium leading-snug">
                      <span className="sm:hidden">Unggah file, dapat kode & QR.</span>
                      <span className="hidden sm:inline">Pilih atau seret file untuk dapat kode 6 digit & QR.</span>
                    </p>
                    <span className="mt-2 sm:mt-4 inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-full bg-[var(--tangerine)] text-white text-xs sm:text-[13px] font-bold self-start sm:self-center whitespace-nowrap">
                      <span>Pilih File</span>
                      <ArrowRight className="w-3.5 h-3.5 stroke-[2.5] transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </motion.button>

                {/* CARD 2: TERIMA FILE */}
                <motion.button
                  onClick={() => setView('enter-code')}
                  whileHover={reduceMotion ? undefined : { y: -3 }}
                  whileTap={reduceMotion ? undefined : { y: 2, scale: 0.99 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 22 }}
                  className="card-tactile group rounded-[22px] sm:rounded-[26px] p-4 sm:p-8 flex sm:flex-col items-center sm:justify-between gap-3.5 sm:gap-6 text-left sm:text-center cursor-pointer"
                >
                  <div className="shrink-0 flex items-center justify-center sm:h-[136px]">
                    <div className="sm:hidden">
                      <SiTangkap size={72} />
                    </div>
                    <div className="hidden sm:block">
                      <SiTangkap size={136} />
                    </div>
                  </div>

                  <div className="flex-1 min-w-0 flex flex-col sm:items-center gap-1">
                    <h2 className="font-display font-extrabold text-[19px] sm:text-[28px] leading-tight">
                      Terima File
                    </h2>
                    <p className="text-[12.5px] sm:text-[14.5px] text-[var(--ink-muted)] font-medium leading-snug">
                      <span className="sm:hidden">Masukkan kode 6 digit atau QR.</span>
                      <span className="hidden sm:inline">Masukkan kode 6 digit atau pindai QR dari pengirim.</span>
                    </p>
                    <span className="mt-2 sm:mt-4 inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-full bg-[var(--yellow)] text-[#111814] text-xs sm:text-[13px] font-bold self-start sm:self-center whitespace-nowrap">
                      <span>Masukkan Kode</span>
                      <ArrowRight className="w-3.5 h-3.5 stroke-[2.5] transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </motion.button>
              </div>

              <button
                onClick={() => setView('compose-text')}
                className="mt-5 sm:mt-8 inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[var(--surface)] sm:bg-transparent border border-[var(--border)] sm:border-transparent text-[13px] font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer whitespace-nowrap"
              >
                <MessageSquareText className="w-4 h-4 shrink-0" />
                <span className="sm:hidden">Oper teks atau link</span>
                <span className="hidden sm:inline">Cuma mau oper teks atau link?</span>
                <span className="text-[var(--tangerine)] font-bold">
                  <span className="sm:hidden">→</span>
                  <span className="hidden sm:inline">Klik di sini →</span>
                </span>
              </button>
            </motion.section>
          )}

          {/* ===================================== */}
          {/* VIEW: TERIMA (MASUKKAN KODE 6 DIGIT)  */}
          {/* ===================================== */}
          {view === 'enter-code' && (
            <motion.section
              key="enter-code"
              {...pageVariants}
              transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
              className="w-full max-w-[520px] flex flex-col items-center text-center"
            >
              <motion.div
                initial={reduceMotion ? false : { scale: 0.92, y: 6 }}
                animate={{ scale: 1, y: 0 }}
                transition={{ type: 'spring', stiffness: 320, damping: 20 }}
              >
                <SiTangkap size={88} />
              </motion.div>

              <div className="mt-4 mb-6 sm:mb-8">
                <h1 className="font-display font-extrabold text-[32px] sm:text-[46px] leading-[1.05]">
                  Terima operan file.
                </h1>
                <p className="mt-2 text-[14px] sm:text-[15.5px] text-[var(--ink-muted)] font-medium leading-relaxed">
                  Masukkan kode 6 digit atau pindai QR dari pengirim.
                </p>
              </div>

              <div className="w-full p-5 sm:p-8 rounded-[26px] card-tactile flex flex-col gap-5 sm:gap-6">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[var(--tangerine)] tracking-wide">
                    Kode 6 Digit
                  </span>
                  <button
                    onClick={() =>
                      showToast('Arahkan kamera HP ke QR Code pengirim untuk langsung membuka link.')
                    }
                    className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>Scan QR</span>
                  </button>
                </div>

                <div className="w-full flex items-center gap-2">
                  {codeDigits.map((digit, idx) => (
                    <Fragment key={idx}>
                      {idx === 3 && (
                        <span className="font-mono-num font-bold text-lg text-[var(--ink-faint)] shrink-0 px-0.5">
                          -
                        </span>
                      )}
                      <input
                        ref={(el) => {
                          codeRefs.current[idx] = el;
                        }}
                        type="text"
                        inputMode="numeric"
                        maxLength={1}
                        value={digit}
                        onChange={(e) => handleCodeChange(idx, e.target.value)}
                        onKeyDown={(e) => handleCodeKeyDown(idx, e)}
                        onPaste={handleCodePaste}
                        placeholder="•"
                        aria-label={`Digit kode ke-${idx + 1}`}
                        className="flex-1 min-w-0 h-13 sm:h-14 text-center font-mono-num font-bold text-[20px] sm:text-[22px] rounded-2xl bg-[var(--canvas)] border-[1.5px] border-[var(--border)] focus:border-[var(--tangerine)] focus:outline-none transition-colors"
                      />
                    </Fragment>
                  ))}
                </div>

                <button
                  onClick={() => lookupCode(codeDigits.join(''))}
                  className="btn-tactile w-full py-3.5 sm:py-4 rounded-full bg-[var(--pitch)] text-white font-bold text-[15px] flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4 stroke-[2.5]" />
                  <span>Terima File</span>
                </button>
              </div>
            </motion.section>
          )}

          {/* ===================================== */}
          {/* VIEW: COMPOSE TEXT / LINK             */}
          {/* ===================================== */}
          {view === 'compose-text' && (
            <motion.section
              key="compose-text"
              {...pageVariants}
              transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
              className="w-full max-w-[640px] flex flex-col items-center"
            >
              <div className="text-center mb-5 sm:mb-6">
                <h1 className="font-display font-extrabold text-[28px] sm:text-[42px] leading-[1.06]">
                  Oper teks atau link.
                </h1>
                <p className="mt-2 text-[14px] sm:text-[15px] text-[var(--ink-muted)] font-medium">
                  Tempel di sini, jadi kode 6 digit & link singkat dalam sekejap.
                </p>
              </div>

              <div className="w-full p-5 sm:p-7 rounded-[24px] card-tactile flex flex-col gap-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--tangerine)]">
                    Catatan / Link Cepat
                  </span>
                  <span className="text-xs text-[var(--ink-muted)] font-medium font-mono-num">
                    {textNote.length} karakter · {expiry}
                  </span>
                </div>

                <textarea
                  value={textNote}
                  onChange={(e) => setTextNote(e.target.value)}
                  rows={5}
                  placeholder="Tempel link, catatan meeting, atau teks penting di sini..."
                  autoFocus
                  className="w-full p-4 rounded-2xl bg-[var(--canvas)] border-[1.5px] border-[var(--border)] focus:border-[var(--tangerine)] focus:outline-none text-[15px] font-medium resize-none"
                />

                <div className="flex items-center justify-end">
                  <button
                    disabled={submittingText}
                    onClick={submitTextTransfer}
                    className="btn-tactile w-full sm:w-auto px-6 py-3.5 rounded-full bg-[var(--tangerine)] text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{submittingText ? 'Menyimpan...' : 'Buat Kode & Link'}</span>
                  </button>
                </div>
              </div>
            </motion.section>
          )}

          {/* ===================================== */}
          {/* VIEW: REAL CLOUD UPLOAD PROGRESS      */}
          {/* ===================================== */}
          {view === 'uploading' && (
            <motion.section
              key="uploading-cloud"
              {...pageVariants}
              transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
              className="w-full max-w-[500px] flex flex-col items-center text-center gap-5"
            >
              <SiOper state="passing" size={172} />
              <div>
                <h1 className="font-display font-extrabold text-[30px] sm:text-[40px]">
                  Menyiapkan operanmu...
                </h1>
                <p className="mt-1.5 text-sm text-[var(--ink-muted)] font-medium font-mono-num">
                  Mengunggah {uploadingCount} file{speedMbps > 0 ? ` · ${speedMbps} MB/detik` : ''}
                </p>
              </div>
              <div className="w-full flex flex-col gap-2">
                <div className="w-full h-4 rounded-full bg-[var(--surface-subtle)] border-2 border-[var(--border-strong)] overflow-hidden">
                  <motion.div
                    className="h-full bg-[var(--tangerine)] rounded-full"
                    initial={{ width: '0%' }}
                    animate={{ width: `${progress}%` }}
                    transition={{ duration: 0.14, ease: 'linear' }}
                  />
                </div>
                <span className="font-mono-num text-sm font-bold text-[var(--tangerine)]">
                  {progress}%
                </span>
              </div>
            </motion.section>
          )}

          {/* ===================================== */}
          {/* VIEW: CONNECTING 6-DIGIT CODE         */}
          {/* ===================================== */}
          {view === 'connecting-code' && (
            <motion.section
              key="connecting-code"
              {...pageVariants}
              transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
              className="w-full max-w-[460px] flex flex-col items-center text-center gap-5"
            >
              <SiOper state="passing" size={172} />
              <span className="px-4 py-1.5 rounded-full bg-[var(--yellow-soft)] border-[1.5px] border-[var(--yellow)] font-mono-num text-xs font-bold text-[#B45309]">
                Kode {pendingCode.slice(0, 3)} - {pendingCode.slice(3)}
              </span>
              <div>
                <h1 className="font-display font-extrabold text-[28px] sm:text-[38px]">
                  Menjemput operanmu...
                </h1>
                <p className="mt-1.5 text-sm text-[var(--ink-muted)] font-medium">
                  Si Oper sedang mengambil paket dari kode tersebut.
                </p>
              </div>
            </motion.section>
          )}

          {/* ===================================== */}
          {/* VIEW: SIAP OPER — LINK, KODE & QR     */}
          {/* ===================================== */}
          {view === 'ready' && (
            <motion.section
              key="ready-link"
              {...pageVariants}
              transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
              className="w-full max-w-[980px] flex flex-col items-center py-2"
            >
              <div className="text-center mb-5 sm:mb-7">
                <h1 className="font-display font-extrabold text-[28px] sm:text-[44px] leading-tight">
                  {shareType === 'text' ? 'Teks siap dioper!' : 'File siap dioper!'}
                </h1>
                <p className="mt-1.5 text-sm sm:text-base text-[var(--ink-muted)] font-medium">
                  Bagikan kode, QR, atau link di bawah — penerima tidak perlu login.
                </p>
              </div>

              <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-7 items-start">
                {/* QR + 6-Digit Code Card */}
                <div className="lg:col-span-5 lg:order-2 p-6 sm:p-7 rounded-[26px] card-tactile flex flex-col items-center gap-4">
                  <motion.div
                    animate={
                      copiedPulse && !reduceMotion
                        ? { y: [0, -12, 0], scale: [1, 1.12, 1] }
                        : { y: 0, scale: 1 }
                    }
                    transition={{ type: 'spring', stiffness: 420, damping: 16 }}
                    className="-mt-2"
                  >
                    <SiOper state={copiedPulse ? 'caught' : 'idle'} size={74} />
                  </motion.div>

                  <span className="px-3.5 py-1 rounded-full bg-[var(--pitch-soft)] border-[1.5px] border-[var(--pitch)] text-[11px] font-bold text-[var(--pitch)] flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[var(--pitch)]" />
                    Link Aktif · {expiry}
                  </span>

                  <motion.div
                    initial={reduceMotion ? false : { scale: 0.92, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: 'spring', stiffness: 320, damping: 22 }}
                    className="p-3 rounded-2xl bg-white border-[1.5px] border-[#E2DFD7]"
                  >
                    <QRCodeSVG
                      value={shareUrl}
                      size={152}
                      bgColor="#FFFFFF"
                      fgColor="#141619"
                      level="M"
                    />
                  </motion.div>

                  <div className="text-center">
                    <span className="text-xs font-semibold text-[var(--ink-muted)]">
                      Kode 6 Digit
                    </span>
                    <p className="font-mono-num font-bold text-[34px] tracking-[0.12em] leading-tight mt-0.5">
                      {shareCode.slice(0, 3)} - {shareCode.slice(3)}
                    </p>
                  </div>

                  <div className="w-full p-2 pl-4 rounded-2xl bg-[var(--canvas)] border-[1.5px] border-[var(--border)] flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-semibold truncate">
                      {shareDisplayUrl}
                    </span>
                    <button
                      onClick={() =>
                        copyText(
                          shareUrl,
                          `Link disalin! Berlaku ${expiry.toLowerCase()}.`
                        )
                      }
                      className="btn-tactile-sm px-4 py-2 rounded-full bg-[var(--tangerine)] text-white font-bold text-xs flex items-center gap-1.5 shrink-0"
                    >
                      {copiedPulse ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedPulse ? 'Disalin!' : 'Salin Link'}</span>
                    </button>
                  </div>
                </div>

                {/* File List / Text Preview & Expiry */}
                <div className="lg:col-span-7 lg:order-1 p-6 sm:p-7 rounded-[26px] card-hairline flex flex-col gap-5">
                  {shareType === 'file' ? (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[var(--tangerine)] font-mono-num">
                          {files.length} file siap dioper · {formatBytes(totalSize)}
                        </span>
                        <button
                          onClick={() => fileInputRef.current?.click()}
                          className="px-3.5 py-1.5 rounded-full bg-[var(--canvas)] border-[1.5px] border-[var(--border-strong)] text-xs font-bold cursor-pointer"
                        >
                          + Tambah File
                        </button>
                      </div>

                      <div className="flex flex-col gap-2.5 max-h-[240px] overflow-y-auto">
                        {files.map((f) => {
                          const badge = extColor(f.ext);
                          return (
                            <div
                              key={f.id}
                              className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[var(--canvas)] border-[1.5px] border-[var(--border)]"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span
                                  style={{ backgroundColor: badge.bg, color: badge.fg }}
                                  className="px-2.5 py-1.5 rounded-xl border-[1.5px] border-[#141619] text-[10px] font-bold shrink-0"
                                >
                                  {f.ext}
                                </span>
                                <div className="min-w-0">
                                  <p className="font-bold text-sm truncate">{f.name}</p>
                                  <p className="font-mono-num text-xs text-[var(--ink-muted)]">
                                    {formatBytes(f.size)}
                                  </p>
                                </div>
                              </div>
                              <button
                                onClick={() => handleRemoveFile(f.id)}
                                className="text-xs font-semibold text-[var(--ink-faint)] hover:text-[var(--danger)] cursor-pointer shrink-0"
                              >
                                Hapus
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-col gap-2.5">
                      <span className="text-xs font-bold text-[var(--tangerine)]">
                        Isi Teks yang Dioper
                      </span>
                      <div className="p-4 rounded-2xl bg-[var(--canvas)] border-[1.5px] border-[var(--border)] whitespace-pre-wrap text-sm font-medium max-h-[200px] overflow-y-auto">
                        {textNote}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-col gap-2.5">
                    <span className="text-xs font-bold">Otomatis terhapus setelah</span>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {EXPIRY_OPTIONS.map((opt) => {
                        const act = expiry === opt;
                        return (
                          <button
                            key={opt}
                            onClick={() => handleChangeExpiry(opt)}
                            className={`py-2.5 px-2 rounded-xl text-xs font-bold border-[1.5px] cursor-pointer transition-colors whitespace-nowrap ${
                              act
                                ? 'bg-[var(--ink)] text-[var(--canvas)] border-[var(--ink)]'
                                : 'bg-[var(--canvas)] text-[var(--ink-muted)] border-[var(--border)]'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </motion.section>
          )}

          {/* ===================================== */}
          {/* VIEW: REAL CLOUD DOWNLOAD PROGRESS    */}
          {/* ===================================== */}
          {view === 'downloading' && (
            <motion.section
              key="downloading-cloud"
              {...pageVariants}
              transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
              className="w-full max-w-[540px] flex flex-col items-center gap-5 text-center"
            >
              <SiOper state="passing" size={168} />
              <div>
                <h1 className="font-display font-extrabold text-[32px] sm:text-[44px]">
                  Lagi ditangkap nih...
                </h1>
                <p className="mt-1 text-sm text-[var(--ink-muted)] font-medium font-mono-num">
                  Mengunduh file{speedMbps > 0 ? ` · ${speedMbps} MB/detik` : ''}
                </p>
              </div>
              <div className="w-full p-5 sm:p-6 rounded-[24px] card-tactile flex flex-col gap-3.5 text-left">
                <div className="flex items-center justify-between gap-3">
                  <p className="font-bold text-sm sm:text-base truncate">
                    {downloadingName || 'Menyiapkan unduhan...'}
                  </p>
                  <span className="font-mono-num font-bold text-2xl text-[var(--tangerine)]">
                    {progress}%
                  </span>
                </div>
                <div className="w-full h-4 rounded-full bg-[var(--surface-subtle)] border-2 border-[var(--border-strong)] overflow-hidden">
                  <motion.div
                    className="h-full bg-[var(--pitch)] rounded-full"
                    initial={{ width: '0%' }}
                    animate={{ width: `${progress}%` }}
                    transition={{ duration: 0.14, ease: 'linear' }}
                  />
                </div>
              </div>
            </motion.section>
          )}

          {/* ===================================== */}
          {/* VIEW: BERHASIL DITANGKAP (CAUGHT!)    */}
          {/* ===================================== */}
          {view === 'caught' && (
            <motion.section
              key="caught-success"
              {...pageVariants}
              transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
              className="w-full max-w-[540px] flex flex-col items-center text-center gap-5"
            >
              <SiOper state="caught" size={172} />
              <div>
                <h1 className="font-display font-extrabold text-[34px] sm:text-[48px]">
                  Berhasil ditangkap!
                </h1>
                <p className="mt-1.5 text-sm sm:text-base text-[var(--ink-muted)] font-medium">
                  Semua file ({formatBytes(downloadedBytes)}) sudah tersimpan aman di perangkatmu.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 mt-1 w-full sm:w-auto">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="btn-tactile flex-1 sm:flex-none px-7 py-3.5 rounded-full bg-[var(--tangerine)] text-white font-bold text-sm sm:text-base"
                >
                  Oper File Juga
                </button>
                <button
                  onClick={resetHome}
                  className="flex-1 sm:flex-none px-6 py-3.5 rounded-full bg-[var(--surface)] border-2 border-[var(--border-strong)] font-bold text-sm sm:text-base cursor-pointer"
                >
                  Kembali ke Beranda
                </button>
              </div>
            </motion.section>
          )}

          {/* ===================================== */}
          {/* VIEW: HALAMAN PENERIMA (UNDUH FILE)   */}
          {/* ===================================== */}
          {view === 'receive-file' && receivedTransfer && (
            <motion.section
              key="receive-file"
              {...pageVariants}
              transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
              className="w-full max-w-[560px] p-6 sm:p-9 rounded-[28px] card-tactile flex flex-col items-center gap-5 text-center my-2"
            >
              <SiTangkap size={70} />
              <div className="flex flex-col items-center gap-1.5">
                <span className="px-3.5 py-1 rounded-full bg-[var(--yellow-soft)] border-[1.5px] border-[var(--yellow)] font-mono-num text-[11px] font-bold text-[#B45309]">
                  Kode {receivedTransfer.code.slice(0, 3)} - {receivedTransfer.code.slice(3)} ·{' '}
                  {formatRemaining(receivedTransfer.expiresAt)}
                </span>
                <h1 className="font-display font-extrabold text-[26px] sm:text-[34px]">
                  Kamu dapat operan {receivedTransfer.files.length} file!
                </h1>
                <p className="text-sm text-[var(--ink-muted)] font-medium font-mono-num">
                  Total {formatBytes(receivedTransfer.files.reduce((s, f) => s + f.size, 0))} · Siap diunduh
                </p>
              </div>

              <div className="w-full flex flex-col gap-2.5 text-left max-h-[220px] overflow-y-auto">
                {receivedTransfer.files.map((f) => {
                  const ext = getExt(f.name);
                  const badge = extColor(ext);
                  return (
                    <div
                      key={f.id}
                      className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[var(--canvas)] border-[1.5px] border-[var(--border)]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          style={{ backgroundColor: badge.bg, color: badge.fg }}
                          className="px-2.5 py-1.5 rounded-xl border-[1.5px] border-[#141619] text-[10px] font-bold shrink-0"
                        >
                          {ext}
                        </span>
                        <div className="min-w-0">
                          <p className="font-bold text-sm truncate">{f.name}</p>
                          <p className="font-mono-num text-xs text-[var(--ink-muted)]">
                            {formatBytes(f.size)}
                          </p>
                        </div>
                      </div>
                      <button
                        onClick={() => downloadFiles([f])}
                        className="text-xs font-bold text-[var(--pitch)] cursor-pointer shrink-0"
                      >
                        Unduh ↓
                      </button>
                    </div>
                  );
                })}
              </div>

              <button
                onClick={() => downloadFiles(receivedTransfer.files)}
                className="btn-tactile w-full py-4 rounded-full bg-[var(--pitch)] text-white font-bold text-[15px] flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4 stroke-[2.5]" />
                <span>
                  Unduh Semua ({formatBytes(receivedTransfer.files.reduce((s, f) => s + f.size, 0))})
                </span>
              </button>
            </motion.section>
          )}

          {/* ===================================== */}
          {/* VIEW: PENERIMA TEKS & LINK            */}
          {/* ===================================== */}
          {view === 'receive-text' && receivedTransfer && (
            <motion.section
              key="receive-text"
              {...pageVariants}
              transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
              className="w-full max-w-[600px] p-6 sm:p-9 rounded-[28px] card-tactile flex flex-col items-center gap-5 my-2"
            >
              <SiOper state={copiedPulse ? 'caught' : 'idle'} size={84} />
              <span className="px-3.5 py-1 rounded-full bg-[var(--yellow-soft)] border-[1.5px] border-[var(--yellow)] font-mono-num text-[11px] font-bold text-[#B45309]">
                Kode {receivedTransfer.code.slice(0, 3)} - {receivedTransfer.code.slice(3)} ·{' '}
                {formatRemaining(receivedTransfer.expiresAt)}
              </span>
              <h1 className="font-display font-extrabold text-[26px] sm:text-[34px] text-center">
                Kamu dapat operan teks!
              </h1>

              <div className="w-full p-5 rounded-2xl bg-[var(--canvas)] border-[1.5px] border-[var(--border)] whitespace-pre-wrap text-[14.5px] sm:text-[15px] font-medium leading-relaxed max-h-[220px] overflow-y-auto">
                {receivedTransfer.textContent}
              </div>

              <div className="w-full flex flex-col sm:flex-row gap-3">
                <button
                  onClick={() =>
                    copyText(
                      receivedTransfer.textContent || '',
                      'Semua teks berhasil disalin!'
                    )
                  }
                  className="btn-tactile flex-1 py-3.5 rounded-full bg-[var(--tangerine)] text-white font-bold text-sm flex items-center justify-center gap-2"
                >
                  {copiedPulse ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedPulse ? 'Tersalin!' : 'Salin Semua Teks'}</span>
                </button>
                <button
                  onClick={resetHome}
                  className="btn-tactile flex-1 py-3.5 rounded-full bg-[var(--pitch)] text-white font-bold text-sm flex items-center justify-center gap-2"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Selesai & Kembali</span>
                </button>
              </div>
            </motion.section>
          )}

          {/* ===================================== */}
          {/* VIEW: LINK KEDALUWARSA / HANGUS       */}
          {/* ===================================== */}
          {view === 'expired' && (
            <motion.section
              key="expired-oops"
              {...pageVariants}
              transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
              className="w-full max-w-[540px] flex flex-col items-center text-center gap-5"
            >
              <SiOper state="expired" size={160} />
              <span className="px-3.5 py-1 rounded-full bg-[var(--danger-soft)] border-[1.5px] border-[var(--danger)] font-mono-num text-xs font-bold text-[var(--danger)]">
                Kode {pendingCode.slice(0, 3)} - {pendingCode.slice(3)} · Sudah Hangus
              </span>
              <div>
                <h1 className="font-display font-extrabold text-[30px] sm:text-[44px]">
                  Yah, operannya sudah hangus.
                </h1>
                <p className="mt-2 text-sm sm:text-base text-[var(--ink-muted)] font-medium">
                  Demi privasimu, file otomatis terhapus setelah masa berlaku habis atau selesai diunduh.
                </p>
              </div>
              <button
                onClick={() => {
                  setCodeDigits(['', '', '', '', '', '']);
                  setView('enter-code');
                }}
                className="btn-tactile px-7 py-3.5 rounded-full bg-[var(--tangerine)] text-white font-bold text-sm sm:text-base"
              >
                Masukkan Kode Lain
              </button>
            </motion.section>
          )}
        </AnimatePresence>
      </main>

      {/* FOOTER */}
      <footer className="w-full py-5 sm:py-6 px-5 text-center shrink-0 relative z-10 pb-safe">
        <p className="text-[11.5px] font-medium tracking-wide text-[var(--ink-faint)]">
          Karya Satrio Cahyo × Jasain
        </p>
      </footer>

      {/* FULLSCREEN DRAG CATCH OVERLAY */}
      <AnimatePresence>
        {isDragging && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 bg-[var(--pitch-soft)] backdrop-blur-xs p-5 sm:p-7 flex items-center justify-center"
          >
            <div className="w-full h-full rounded-[32px] border-[3px] border-dashed border-[var(--pitch)] flex flex-col items-center justify-center gap-5 text-center p-6">
              <SiOper state="catch" size={210} />
              <div>
                <h2 className="font-display font-extrabold text-[28px] sm:text-[42px]">
                  Lepas di sini, Si Oper siap tangkap!
                </h2>
                <p className="mt-1 text-sm sm:text-base font-semibold text-[var(--pitch)]">
                  Bisa langsung banyak file sekaligus (maks. 100 MB).
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* TOAST NOTIFICATION */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-2xl bg-[var(--ink)] text-[var(--canvas)] text-xs sm:text-sm font-semibold flex items-center gap-2.5 shadow-lg max-w-[92vw]"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-[#22C55E] shrink-0" />
            <span>{toast}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

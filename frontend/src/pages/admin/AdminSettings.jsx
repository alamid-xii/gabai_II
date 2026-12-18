import { useState, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import {
  Database,
  Download,
  HardDrive,
  Upload,
  ShieldAlert,
  ShieldCheck,
  RefreshCw,
  Trash2,
  FileArchive,
  FileCode2,
  CheckCircle2,
  Clock,
  Lock,
  Layers,
  Table2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { API } from "../../config/api";
import { confirmAction } from "../../utils/confirmAction";

const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem("token")}`,
});

function formatBytes(bytes) {
  const num = Number(bytes) || 0;
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  if (num < 1024 * 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(2)} MB`;
  return `${(num / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDateTime(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("en-PH", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function AdminSettings() {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [downloadingSql, setDownloadingSql] = useState(false);
  const [downloadingFull, setDownloadingFull] = useState(false);
  const [deletingFile, setDeletingFile] = useState(null);

  // Step-up Admin password confirmation modal for downloads & deletions
  // { type: 'sql' | 'full' | 'snapshot' | 'delete', filename?: string, title: string, description: string, confirmLabel: string, danger?: boolean }
  const [authModal, setAuthModal] = useState(null);
  const [modalPassword, setModalPassword] = useState("");
  const [modalSubmitting, setModalSubmitting] = useState(false);

  // Restore state
  const [restoreFile, setRestoreFile] = useState(null);
  const [adminPassword, setAdminPassword] = useState("");
  const [restoring, setRestoring] = useState(false);
  const fileInputRef = useRef(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API}/admin/backups/summary`, {
        headers: authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to load backup status");
      setSummary(data);
    } catch (err) {
      toast.error(err.message || "Failed to load backup summary");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  async function executeSqlDownload(password) {
    setDownloadingSql(true);
    try {
      const res = await fetch(`${API}/admin/backups/sql`, {
        method: "POST",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to generate SQL backup");
      }
      const disposition = res.headers.get("Content-Disposition") || "";
      const match = disposition.match(/filename="?([^"]+)"?/i);
      const filename = match?.[1] || `gabai_db_backup_${new Date().toISOString().slice(0, 10)}.sql`;

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);

      toast.success(`Database SQL backup downloaded (${filename})`);
      loadSummary();
    } finally {
      setDownloadingSql(false);
    }
  }

  async function executeFullDownload(password) {
    setDownloadingFull(true);
    try {
      const res = await fetch(`${API}/admin/backups/full`, {
        method: "POST",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to generate full system backup");
      }
      const disposition = res.headers.get("Content-Disposition") || "";
      const match = disposition.match(/filename="?([^"]+)"?/i);
      const filename = match?.[1] || `gabai_full_backup_${new Date().toISOString().slice(0, 10)}.zip`;

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);

      toast.success(`Full system backup package downloaded (${filename})`);
    } finally {
      setDownloadingFull(false);
    }
  }

  async function executeSnapshotDownload(filename, password) {
    const res = await fetch(`${API}/admin/backups/${encodeURIComponent(filename)}/download`, {
      method: "POST",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || "Failed to download snapshot");
    }
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
    toast.success(`Downloaded ${filename}`);
  }

  async function executeDeleteSnapshot(filename, password) {
    setDeletingFile(filename);
    try {
      const res = await fetch(`${API}/admin/backups/${encodeURIComponent(filename)}`, {
        method: "DELETE",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to delete snapshot");
      toast.success(data.message || `Deleted ${filename}`);
      loadSummary();
    } finally {
      setDeletingFile(null);
    }
  }

  function openAuthModal(config) {
    setModalPassword("");
    setAuthModal(config);
  }

  function handleDownloadSql() {
    openAuthModal({
      type: "sql",
      title: "Authorize SQL Database Backup",
      description: "This backup contains sensitive school and student records. Re-enter your administrator password to generate and download the .sql file.",
      confirmLabel: "Verify & Download SQL",
    });
  }

  function handleDownloadFull() {
    openAuthModal({
      type: "full",
      title: "Authorize Full System Backup (.zip)",
      description: "This migration package includes the complete database and all uploaded student documents, panoramas, and audio files. Re-enter your administrator password to continue.",
      confirmLabel: "Verify & Download ZIP",
    });
  }

  function handleDownloadSnapshot(filename) {
    openAuthModal({
      type: "snapshot",
      filename,
      title: "Authorize Snapshot Download",
      description: `Re-enter your administrator password to download "${filename}". This action is recorded in System Audit Logs.`,
      confirmLabel: "Verify & Download",
    });
  }

  function handleDeleteSnapshot(filename) {
    openAuthModal({
      type: "delete",
      filename,
      title: `Delete Snapshot "${filename}"?`,
      description: "This permanently removes the saved snapshot from the server. Re-enter your administrator password to confirm.",
      confirmLabel: "Verify & Delete",
      danger: true,
    });
  }

  async function handleConfirmAuthModal(e) {
    e.preventDefault();
    if (!authModal) return;
    if (!modalPassword.trim()) {
      toast.error("Please enter your administrator password.");
      return;
    }
    setModalSubmitting(true);
    try {
      if (authModal.type === "sql") await executeSqlDownload(modalPassword);
      else if (authModal.type === "full") await executeFullDownload(modalPassword);
      else if (authModal.type === "snapshot") await executeSnapshotDownload(authModal.filename, modalPassword);
      else if (authModal.type === "delete") await executeDeleteSnapshot(authModal.filename, modalPassword);
      setAuthModal(null);
      setModalPassword("");
    } catch (err) {
      toast.error(err.message || "Verification failed");
    } finally {
      setModalSubmitting(false);
    }
  }

  async function handleRestoreSubmit(e) {
    e.preventDefault();
    if (!restoreFile) {
      toast.error("Please select a .sql backup file first.");
      return;
    }
    if (!adminPassword.trim()) {
      toast.error("Please enter your administrator password to confirm.");
      return;
    }

    const ok = await confirmAction({
      title: "Restore Database from Backup?",
      message: `This will replace the current database contents with "${restoreFile.name}". A pre-restore safety snapshot of the current database will automatically be saved on the server first.`,
      confirmText: "Yes, Restore Database",
      variant: "danger",
    });
    if (!ok) return;

    setRestoring(true);
    try {
      const formData = new FormData();
      formData.append("backupFile", restoreFile);
      formData.append("password", adminPassword);

      const res = await fetch(`${API}/admin/backups/restore`, {
        method: "POST",
        headers: authHeaders(),
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Database restore failed");

      toast.success(data.message || "Database restored successfully!");
      setRestoreFile(null);
      setAdminPassword("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      loadSummary();
    } catch (err) {
      toast.error(err.message || "Restore failed");
    } finally {
      setRestoring(false);
    }
  }

  const backups = summary?.backups || [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#001840] flex items-center gap-2">
            <Database size={20} className="text-[#102A71]" />
            Database Backup &amp; Restore
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Create full database dumps, export complete server migration packages, or restore from a saved SQL backup.
          </p>
        </div>
        <button
          type="button"
          onClick={loadSummary}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-gray-700 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 transition-colors self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          Refresh Status
        </button>
      </div>

      {/* Live Database Overview Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-gray-200/80 p-4 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-semibold text-gray-500">
            <Database size={14} className="text-[#102A71]" /> Database
          </div>
          <p className="text-lg font-bold text-[#001840] mt-1.5 truncate">
            {loading ? "..." : summary?.dbName || "—"}
          </p>
          <p className="text-[11px] text-emerald-600 font-medium mt-0.5 flex items-center gap-1">
            <CheckCircle2 size={11} /> Connected (MySQL)
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-gray-200/80 p-4 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-semibold text-gray-500">
            <Table2 size={14} className="text-indigo-600" /> Active Tables
          </div>
          <p className="text-lg font-bold text-[#001840] mt-1.5 tabular-nums">
            {loading ? "..." : (summary?.tableCount ?? 0).toLocaleString()}
          </p>
          <p className="text-[11px] text-gray-400 mt-0.5">Included in SQL dump</p>
        </div>

        <div className="bg-white rounded-2xl border border-gray-200/80 p-4 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-semibold text-gray-500">
            <Layers size={14} className="text-emerald-600" /> Total Records
          </div>
          <p className="text-lg font-bold text-[#001840] mt-1.5 tabular-nums">
            {loading ? "..." : (summary?.totalRows ?? 0).toLocaleString()}
          </p>
          <p className="text-[11px] text-gray-400 mt-0.5">Across all tables</p>
        </div>

        <div className="bg-white rounded-2xl border border-gray-200/80 p-4 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-semibold text-gray-500">
            <HardDrive size={14} className="text-amber-600" /> Uploaded Media
          </div>
          <p className="text-lg font-bold text-[#001840] mt-1.5 tabular-nums">
            {loading ? "..." : formatBytes(summary?.uploadsSizeBytes || 0)}
          </p>
          <p className="text-[11px] text-gray-400 mt-0.5">Docs, panoramas &amp; audio</p>
        </div>
      </div>

      {/* Create & Download Backup Options */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Option 1: SQL Backup */}
        <div className="bg-white rounded-2xl border border-gray-200/80 p-5 shadow-xs flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-[#EEF2FF] text-[#102A71] flex items-center justify-center shrink-0">
                <FileCode2 size={20} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#001840]">Database SQL Backup (.sql)</h3>
                <p className="text-xs text-gray-500">Fast, lightweight snapshot for regular backups &amp; phpMyAdmin</p>
              </div>
            </div>
            <p className="text-xs text-gray-600 leading-relaxed">
              Exports every table schema and row into a standard MySQL <code className="px-1 py-0.5 bg-gray-100 rounded text-[11px]">.sql</code> file and saves a snapshot on the server. Importable into phpMyAdmin, MySQL CLI, or the Restore tool below.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadSql}
            disabled={downloadingSql}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#001840] text-white text-xs font-bold hover:bg-[#102A71] transition-colors disabled:opacity-50 cursor-pointer"
          >
            {downloadingSql ? <RefreshCw size={14} className="animate-spin" /> : <Download size={14} className="text-[#FFDC5F]" />}
            <span>{downloadingSql ? "Generating SQL Backup..." : "Create & Download SQL Backup"}</span>
          </button>
        </div>

        {/* Option 2: Full System Package (.zip) */}
        <div className="bg-white rounded-2xl border border-gray-200/80 p-5 shadow-xs flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 border border-amber-200/60 flex items-center justify-center shrink-0">
                <FileArchive size={20} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#001840]">Full System Migration Package (.zip)</h3>
                <p className="text-xs text-gray-500">Complete backup for moving to a new AWS / cloud server</p>
              </div>
            </div>
            <p className="text-xs text-gray-600 leading-relaxed">
              Bundles the complete <code className="px-1 py-0.5 bg-gray-100 rounded text-[11px]">database.sql</code> dump together with all uploaded student documents, 360° campus panoramas, and voiceover audio files in one downloadable archive.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadFull}
            disabled={downloadingFull}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#FFDC5F] text-[#001840] text-xs font-bold hover:bg-[#F5C400] transition-colors disabled:opacity-50 cursor-pointer"
          >
            {downloadingFull ? <RefreshCw size={14} className="animate-spin" /> : <FileArchive size={14} />}
            <span>{downloadingFull ? "Packaging Full Backup..." : "Download Full System Package (.zip)"}</span>
          </button>
        </div>
      </div>

      {/* Restore Database Section */}
      <div className="bg-white rounded-2xl border border-red-200/70 p-5 shadow-xs space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
            <Upload size={19} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#001840]">Restore Database from SQL Backup</h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Upload a previously generated <code className="px-1 py-0.5 bg-gray-100 rounded text-[11px]">.sql</code> backup file to restore all tables.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900">
          <ShieldAlert size={15} className="text-amber-600 shrink-0 mt-0.5" />
          <span>
            <strong>Safety protection enabled:</strong> Before restoring, the system automatically creates a <code className="px-1 py-0.5 bg-amber-100 rounded">pre_restore_safety_*.sql</code> snapshot of your current live database on the server.
          </span>
        </div>

        <form onSubmit={handleRestoreSubmit} className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">
              SQL Backup File (.sql)
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".sql"
              onChange={(e) => {
                const file = e.target.files?.[0] || null;
                if (!file) { setRestoreFile(null); return; }
                if (!file.name.toLowerCase().endsWith(".sql")) {
                  toast.error("Invalid file type. Only .sql backup files are allowed.");
                  e.target.value = "";
                  setRestoreFile(null);
                  return;
                }
                if (file.size > 50 * 1024 * 1024) {
                  toast.error("File exceeds the 50 MB limit for SQL restore.");
                  e.target.value = "";
                  setRestoreFile(null);
                  return;
                }
                setRestoreFile(file);
              }}
              className="w-full text-xs text-gray-700 border border-gray-200 rounded-xl px-3 py-2 bg-gray-50 file:mr-2.5 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#001840] file:text-white hover:file:bg-[#102A71] cursor-pointer"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">
              Confirm Admin Password
            </label>
            <div className="relative">
              <Lock size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="password"
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                placeholder="Enter your admin password"
                className="w-full pl-8 pr-3 py-2 border border-gray-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-red-200 focus:border-red-400"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={restoring || !restoreFile || !adminPassword.trim()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          >
            {restoring ? <RefreshCw size={14} className="animate-spin" /> : <Upload size={14} />}
            <span>{restoring ? "Restoring Database..." : "Restore Database"}</span>
          </button>
        </form>
      </div>

      {/* Saved Server Snapshots Table */}
      <div className="bg-white rounded-2xl border border-gray-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#001840]">Saved Server Snapshots</h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Recent SQL backups stored on the server (including automatic pre-restore safety snapshots).
            </p>
          </div>
          <span className="text-xs font-semibold text-[#102A71] bg-[#EEF2FF] px-2.5 py-1 rounded-full">
            {backups.length} snapshot{backups.length !== 1 ? "s" : ""}
          </span>
        </div>

        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-gray-400">
            <RefreshCw size={15} className="animate-spin" /> Loading snapshots...
          </div>
        ) : backups.length === 0 ? (
          <div className="py-12 text-center text-xs text-gray-400 space-y-1">
            <Database size={28} className="mx-auto opacity-30 mb-2" />
            <p className="font-medium text-gray-500">No server snapshots saved yet</p>
            <p>Click &ldquo;Create &amp; Download SQL Backup&rdquo; above to create your first snapshot.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-100 text-gray-500 uppercase text-[11px] font-semibold">
                <tr>
                  <th className="px-5 py-3">Filename</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Size</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {backups.map((b) => (
                  <tr key={b.filename} className="hover:bg-gray-50/70">
                    <td className="px-5 py-3 font-mono font-semibold text-[#001840]">
                      {b.filename}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        b.filename.startsWith("pre_restore_safety")
                          ? "bg-amber-50 text-amber-700 border border-amber-200"
                          : "bg-indigo-50 text-indigo-700 border border-indigo-200"
                      }`}>
                        {b.filename.startsWith("pre_restore_safety") ? "Safety Snapshot" : "SQL Backup"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-600 tabular-nums">
                      {formatBytes(b.sizeBytes)}
                    </td>
                    <td className="px-4 py-3 text-gray-500 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1">
                        <Clock size={11} /> {formatDateTime(b.createdAt)}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDownloadSnapshot(b.filename)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#EEF2FF] text-[#102A71] hover:bg-[#102A71] hover:text-white font-semibold transition-colors cursor-pointer"
                        >
                          <Download size={12} /> Download
                        </button>
                        <button
                          type="button"
                          disabled={deletingFile === b.filename}
                          onClick={() => handleDeleteSnapshot(b.filename)}
                          className="inline-flex items-center justify-center p-1.5 rounded-lg text-red-600 hover:bg-red-50 transition-colors disabled:opacity-40 cursor-pointer"
                          title="Delete snapshot"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Step-Up Admin Password Verification Modal */}
      {authModal && createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-xs"
            onClick={() => { if (!modalSubmitting) { setAuthModal(null); setModalPassword(""); } }}
          />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md z-10 border border-gray-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className={`px-5 py-4 flex items-center justify-between ${authModal.danger ? "bg-red-600 text-white" : "bg-[#001840] text-white"}`}>
              <div className="flex items-center gap-2.5 min-w-0">
                <ShieldCheck size={18} className={authModal.danger ? "text-white" : "text-[#FFDC5F]"} />
                <h3 className="text-sm font-bold truncate">{authModal.title}</h3>
              </div>
              <button
                type="button"
                disabled={modalSubmitting}
                onClick={() => { setAuthModal(null); setModalPassword(""); }}
                className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <form onSubmit={handleConfirmAuthModal} className="p-5 space-y-4">
              <p className="text-xs text-gray-600 leading-relaxed">{authModal.description}</p>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Administrator Password <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <Lock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="password"
                    autoFocus
                    required
                    value={modalPassword}
                    onChange={(e) => setModalPassword(e.target.value)}
                    placeholder="Enter your admin password"
                    className="w-full pl-9 pr-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#001840]/20 focus:border-[#001840]"
                  />
                </div>
                <p className="text-[11px] text-gray-400 mt-1">
                  All backup downloads and deletions are logged in System Audit Logs.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={modalSubmitting}
                  onClick={() => { setAuthModal(null); setModalPassword(""); }}
                  className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={modalSubmitting || !modalPassword.trim()}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white transition-colors disabled:opacity-50 cursor-pointer ${
                    authModal.danger ? "bg-red-600 hover:bg-red-700" : "bg-[#001840] hover:bg-[#102A71]"
                  }`}
                >
                  {modalSubmitting ? <RefreshCw size={13} className="animate-spin" /> : <Lock size={13} />}
                  <span>{modalSubmitting ? "Processing..." : authModal.confirmLabel}</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

export default AdminSettings;

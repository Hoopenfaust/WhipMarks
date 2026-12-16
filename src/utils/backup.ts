import { invoke } from '@tauri-apps/api/core'
import type { Table } from 'dexie'
import { db } from '../db/db'

const LS_KEY = 'gradedesk-backup'

// Tables that hold raw PDF / image bytes. They go in file backups but are too
// big for the automatic localStorage snapshot.
const BINARY_TABLES = new Set(['projectSheets', 'studentSubmissions'])

// Dexie Cloud keeps its own bookkeeping tables in the same database. They are
// managed by the sync addon and must never be backed up or overwritten.
const CLOUD_TABLES = new Set(['realms', 'members', 'roles'])

/** Every app data table, so new tables are backed up without touching this file. */
function dataTables(): Table[] {
  return db.tables.filter(t => !t.name.startsWith('$') && !CLOUD_TABLES.has(t.name))
}

// v1 (up to 1.12): one top-level key per table for 9 tables; projectSheets.data as a base64 string.
// v2: every table under `tables`; binary values tagged as { __b64: '…' }.
interface BackupPayloadV2 {
  v: 2
  ts: number
  tables: Record<string, unknown[]>
}

type LegacyPayload = { v?: number; ts: number } & Record<string, unknown>

// ── Binary encoding ──────────────────────────────────────────────────────────

const B64_TAG = '__b64'

function arrayBufferToBase64(buf: ArrayBuffer | ArrayBufferView): string {
  const bytes = buf instanceof ArrayBuffer
    ? new Uint8Array(buf)
    : new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
  let binary = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  return btoa(binary)
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes.buffer
}

/** Deep-copy a row, replacing ArrayBuffers / typed arrays with tagged base64. */
function encodeValue(value: unknown): unknown {
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) {
    return { [B64_TAG]: arrayBufferToBase64(value) }
  }
  if (Array.isArray(value)) return value.map(encodeValue)
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) out[k] = encodeValue(v)
    return out
  }
  return value
}

function decodeValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(decodeValue)
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>
    const keys = Object.keys(obj)
    if (keys.length === 1 && keys[0] === B64_TAG && typeof obj[B64_TAG] === 'string') {
      return base64ToArrayBuffer(obj[B64_TAG] as string)
    }
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(obj)) out[k] = decodeValue(v)
    return out
  }
  return value
}

// ── Building and reading payloads ────────────────────────────────────────────

async function buildPayload(includeBinary: boolean): Promise<BackupPayloadV2> {
  const tables = dataTables().filter(t => includeBinary || !BINARY_TABLES.has(t.name))
  const rows = await Promise.all(tables.map(t => t.toArray()))
  const out: Record<string, unknown[]> = {}
  tables.forEach((t, i) => { out[t.name] = rows[i].map(encodeValue) })
  return { v: 2, ts: Date.now(), tables: out }
}

/** Turn any backup version into { tableName: rows } with binary data decoded. */
function readPayload(raw: unknown, includeBinary: boolean): Record<string, unknown[]> {
  if (!raw || typeof raw !== 'object') throw new Error('Not a WhipMarks backup file')
  const p = raw as Partial<BackupPayloadV2> & LegacyPayload
  const known = new Set(dataTables().map(t => t.name))
  const result: Record<string, unknown[]> = {}

  if (p.v === 2 && p.tables && typeof p.tables === 'object') {
    for (const [name, rows] of Object.entries(p.tables)) {
      if (!known.has(name) || !Array.isArray(rows)) continue
      if (!includeBinary && BINARY_TABLES.has(name)) continue
      result[name] = rows.map(decodeValue)
    }
    return result
  }

  // Legacy v1 backup: table arrays at the top level.
  for (const name of known) {
    const rows = p[name]
    if (!Array.isArray(rows)) continue
    if (BINARY_TABLES.has(name)) {
      if (!includeBinary) continue
      result[name] = rows.map(r => {
        const row = r as Record<string, unknown>
        return typeof row.data === 'string' ? { ...row, data: base64ToArrayBuffer(row.data) } : row
      })
    } else {
      result[name] = rows
    }
  }
  if (!result.classes && !result.students) throw new Error('Not a WhipMarks backup file')
  return result
}

/**
 * Replace only the tables the backup contains. Tables it doesn't mention (for
 * example groups or submissions when restoring an older backup) are left alone,
 * so a restore never wipes data the file has no copy of.
 */
async function applyTables(data: Record<string, unknown[]>) {
  const names = Object.keys(data)
  if (!names.length) return
  const tables = names.map(n => db.table(n))
  await db.transaction('rw', tables, async () => {
    for (const t of tables) {
      await t.clear()
      const rows = data[t.name]
      if (rows.length) await t.bulkPut(rows)
    }
  })
}

// ── LocalStorage (auto, no binary files) ─────────────────────────────────────

export async function saveToLocalStorage() {
  let json: string
  try {
    json = JSON.stringify(await buildPayload(false))
  } catch {
    return
  }
  try {
    localStorage.setItem(LS_KEY, json)
  } catch {
    // Quota exceeded — keep the previous snapshot rather than none
  }
}

export function localStorageBackupDate(): Date | null {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (!raw) return null
    return new Date((JSON.parse(raw) as { ts: number }).ts)
  } catch { return null }
}

export async function restoreFromLocalStorage(): Promise<boolean> {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (!raw) return false
    const data = readPayload(JSON.parse(raw), false)
    if (!data.classes?.length && !data.students?.length) return false
    await applyTables(data)
    return true
  } catch { return false }
}

// ── File backup/restore (full, includes PDFs and images) ─────────────────────

function isTauri(): boolean {
  return typeof (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ !== 'undefined'
}

function datedName(prefix: string): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${prefix}-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`
}

/** Writes the file (desktop in the app, a download in the browser). Returns the saved path if known. */
async function writeBackupFile(filename: string, json: string): Promise<string | null> {
  // The desktop webview ignores download links, so write the file natively (to H:\Claude Backups\WhipMarks database, or the desktop if that is unavailable)
  if (isTauri()) return invoke<string>('save_backup', { filename, json })
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
  return null
}

export async function downloadBackup() {
  const json = JSON.stringify(await buildPayload(true))
  try {
    const path = await writeBackupFile(`${datedName('whipmarks')}.json`, json)
    if (path) alert(`Backup saved to ${path}`)
  } catch (err) {
    alert(`Couldn't save the backup: ${err}`)
  }
}

/**
 * Restore from a backup file. Before anything is replaced, the current data is
 * saved as a "whipmarks-before-restore" backup, and the restore is cancelled if
 * that safety copy can't be written.
 */
export async function restoreFromFile(file: File) {
  const data = readPayload(JSON.parse(await file.text()), true)
  try {
    await writeBackupFile(`${datedName('whipmarks-before-restore')}.json`, JSON.stringify(await buildPayload(true)))
  } catch (err) {
    throw new Error(`Restore cancelled: couldn't save a copy of your current data first (${err})`, { cause: err })
  }
  await applyTables(data)
}

import { useSyncExternalStore } from 'react'

/**
 * Offline layer for the Supabase REST API.
 *
 * Reads: every successful GET is saved on the device. With no signal (or a very slow one) the saved copy is used.
 * Writes: changes to workouts, workout lines and scheduled workouts are queued on the device when the network is
 * unavailable, shown straight away as if saved, and uploaded in order when the connection comes back.
 * Last change wins. Every queued write uses ids made on the device, so uploading twice cannot duplicate anything.
 */

type Row = Record<string, unknown>
export interface Op {
  id: string; ts: number; uid: string; table: string; method: string; path: string
  headers: Record<string, string>; body: string | null; state: 'pending' | 'failed'; error?: string
}
interface Cached { k: string; at: number; status: number; ct: string; cr: string; body: string }
export interface OutboxStatus { pending: number; failed: number; busy: boolean; error: string }

/** Tables whose writes can wait on the device. Everything else still needs a connection. */
const QUEUED = new Set(['workouts', 'workout_items', 'client_workouts'])
const DEFAULTS: Record<string, Row> = {
  workouts: { description: '', format: 'standard', duration_min: null, rounds: null },
  workout_items: { exercise_id: null, sort: 0, group_label: '', set_style: 'single', sets: null, reps: '', load: '', percent_1rm: null, rest_sec: null, tempo: '', notes: '', weight: '', cardio_time: '', cardio_distance_km: null, cardio_speed_kmh: null },
  client_workouts: { program_id: null, status: 'scheduled', log: {}, rating: null, client_note: '', completed_at: null },
}
const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'])
const READ_TIMEOUT = 6500
const WRITE_TIMEOUT = 9000
const MAX_CACHED = 500

// ---------- tiny IndexedDB wrapper (falls back to memory when storage is blocked) ----------
let dbp: Promise<IDBDatabase> | null = null
function db() {
  dbp ??= new Promise<IDBDatabase>((resolve, reject) => {
    try {
      const r = indexedDB.open('ptpn-offline', 1)
      r.onupgradeneeded = () => {
        const reads = r.result.createObjectStore('reads', { keyPath: 'k' })
        reads.createIndex('at', 'at')
        r.result.createObjectStore('outbox', { keyPath: 'id' })
      }
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => reject(r.error)
    } catch (e) { reject(e) }
  })
  return dbp
}
const memory = { reads: new Map<string, Cached>(), outbox: new Map<string, Op>() }
async function idb<T>(store: 'reads' | 'outbox', mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try {
    const d = await db()
    return await new Promise<T>((resolve, reject) => {
      const q = run(d.transaction(store, mode).objectStore(store))
      q.onsuccess = () => resolve(q.result)
      q.onerror = () => reject(q.error)
    })
  } catch { return undefined }
}
const getRead = async (k: string) => (await idb<Cached | undefined>('reads', 'readonly', s => s.get(k) as IDBRequest<Cached | undefined>)) ?? memory.reads.get(k)
let writes = 0
async function putRead(c: Cached) {
  memory.reads.set(c.k, c)
  if (memory.reads.size > 60) memory.reads.delete(memory.reads.keys().next().value as string)
  await idb('reads', 'readwrite', s => s.put(c))
  if (++writes % 40 === 0) void prune()
}
async function prune() {
  const total = await idb<number>('reads', 'readonly', s => s.count())
  if (!total || total <= MAX_CACHED) return
  let extra = total - MAX_CACHED
  try {
    const d = await db()
    const tx = d.transaction('reads', 'readwrite')
    tx.objectStore('reads').index('at').openCursor().onsuccess = e => {
      const cur = (e.target as IDBRequest<IDBCursorWithValue | null>).result
      if (cur && extra-- > 0) { cur.delete(); cur.continue() }
    }
  } catch { /* the saved copy is only a convenience */ }
}
export async function clearReadCache() {
  memory.reads.clear()
  await idb('reads', 'readwrite', s => s.clear())
}

// ---------- the queue of changes waiting to upload ----------
let outbox: Op[] = []
let loaded: Promise<void> | null = null
let busy = false
let lastTs = 0
let snapshot: OutboxStatus = { pending: 0, failed: 0, busy: false, error: '' }
const listeners = new Set<() => void>()
function emit() {
  const failed = outbox.filter(o => o.state === 'failed')
  const uid = currentUid()
  snapshot = { pending: outbox.filter(o => o.state === 'pending' && o.uid === uid).length, failed: failed.filter(o => o.uid === uid).length, busy, error: failed.find(o => o.uid === uid)?.error ?? '' }
  listeners.forEach(l => l())
}
function load() {
  loaded ??= idb<Op[]>('outbox', 'readonly', s => s.getAll()).then(rows => {
    const saved = rows ?? [...memory.outbox.values()]
    outbox = saved.sort((a, b) => a.ts - b.ts)
    lastTs = outbox.reduce((m, o) => Math.max(m, o.ts), 0)
    emit()
  })
  return loaded
}
async function saveOp(op: Op) { memory.outbox.set(op.id, op); await idb('outbox', 'readwrite', s => s.put(op)) }
async function dropOp(id: string) { memory.outbox.delete(id); outbox = outbox.filter(o => o.id !== id); await idb('outbox', 'readwrite', s => s.delete(id)) }

export const useOutbox = () => useSyncExternalStore(cb => { listeners.add(cb); return () => { listeners.delete(cb) } }, () => snapshot)

// ---------- who is signed in ----------
function currentUid(): string {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) ?? ''
      if (!/^sb-.*-auth-token$/.test(k)) continue
      const j = JSON.parse(localStorage.getItem(k) || 'null') as { user?: { id?: string }; currentSession?: { user?: { id?: string } } } | null
      const id = j?.user?.id ?? j?.currentSession?.user?.id
      if (id) return id
    }
  } catch { /* fall through */ }
  return 'anon'
}

// ---------- reading PostgREST filters, so a change made offline shows up in lists ----------
const unquote = (s: string) => s.replace(/^"(.*)"$/, '$1')
const numeric = (v: unknown) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v))))
function same(val: unknown, arg: string): boolean {
  if (val === null || val === undefined) return arg === 'null'
  if (numeric(val) && numeric(arg)) return Number(val) === Number(arg)
  return String(val) === arg
}
function compare(val: unknown, arg: string): number {
  if (numeric(val) && numeric(arg)) return Number(val) - Number(arg)
  return String(val ?? '') < arg ? -1 : String(val ?? '') > arg ? 1 : 0
}
function matches(row: Row, params: URLSearchParams): boolean {
  for (const [k, v] of params) {
    if (RESERVED.has(k) || k === 'or' || k === 'and' || k === 'not') continue
    const m = /^(not\.)?(eq|neq|gt|gte|lt|lte|in|is|like|ilike)\.(.*)$/s.exec(v)
    if (!m) continue
    const val = row[k]
    let hit = true
    switch (m[2]) {
      case 'eq': hit = same(val, m[3]); break
      case 'neq': hit = !same(val, m[3]); break
      case 'gt': hit = val != null && compare(val, m[3]) > 0; break
      case 'gte': hit = val != null && compare(val, m[3]) >= 0; break
      case 'lt': hit = val != null && compare(val, m[3]) < 0; break
      case 'lte': hit = val != null && compare(val, m[3]) <= 0; break
      case 'in': hit = m[3].replace(/^\(|\)$/g, '').split(',').map(unquote).some(x => same(val, x)); break
      case 'is': hit = m[3] === 'null' ? val == null : String(val) === m[3]; break
      default: hit = true
    }
    if (m[1] ? hit : !hit) return false
  }
  return true
}
const parse = (text: string | null): unknown => { try { return text ? JSON.parse(text) : null } catch { return null } }
const asRows = (v: unknown): Row[] => (Array.isArray(v) ? v : v && typeof v === 'object' ? [v] : []).filter(x => x && typeof x === 'object') as Row[]
const queryOf = (path: string) => new URLSearchParams(path.split('?')[1] ?? '')

/** Show changes still waiting to upload on top of what the server (or the saved copy) returned. */
function overlay(table: string, path: string, accept: string, text: string, uid: string): { status: number; text: string } | null {
  const pending = outbox.filter(o => o.uid === uid && o.table === table && o.state === 'pending')
  if (!pending.length) return null
  const params = queryOf(path)
  if ((params.get('select') ?? '').includes('(')) return null
  const base = parse(text)
  if (base === null && text.trim() !== '') return null
  let rows: Row[] = asRows(base)
  for (const op of pending) {
    const body = parse(op.body)
    if (op.method === 'POST') {
      for (const r of asRows(body)) {
        const at = rows.findIndex(x => r.id !== undefined && x.id === r.id)
        if (at >= 0) rows[at] = { ...rows[at], ...r }
        else rows.push({ ...DEFAULTS[table], ...r })
      }
    } else if (op.method === 'PATCH') {
      const q = queryOf(op.path)
      rows = rows.map(x => (matches(x, q) ? { ...x, ...(body as Row) } : x))
    } else if (op.method === 'DELETE') {
      const q = queryOf(op.path)
      rows = rows.filter(x => !matches(x, q))
    }
  }
  rows = rows.filter(x => matches(x, params))
  const order = params.get('order')
  if (order) {
    const keys = order.split(',').map(p => { const [col, dir] = p.split('.'); return { col, desc: dir === 'desc' } })
    rows.sort((a, b) => { for (const { col, desc } of keys) { const d = compare(a[col], String(b[col] ?? '')); if (d) return desc ? -d : d } return 0 })
  }
  const limit = Number(params.get('limit'))
  if (limit > 0) rows = rows.slice(0, limit)
  if (accept.includes('vnd.pgrst.object')) {
    return rows.length === 1
      ? { status: 200, text: JSON.stringify(rows[0]) }
      : { status: 406, text: JSON.stringify({ code: 'PGRST116', details: `The result contains ${rows.length} rows`, hint: null, message: 'JSON object requested, multiple (or no) rows returned' }) }
  }
  return { status: 200, text: JSON.stringify(rows) }
}

// ---------- the fetch that supabase-js uses ----------
async function timed(input: RequestInfo | URL, init: RequestInit | undefined, ms: number): Promise<Response> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), ms)
  const outer = init?.signal
  if (outer) { if (outer.aborted) ctl.abort(); else outer.addEventListener('abort', () => ctl.abort(), { once: true }) }
  try { return await fetch(input, { ...init, signal: ctl.signal }) } finally { clearTimeout(timer) }
}
const online = () => navigator.onLine !== false
function reply(c: { status: number; ct: string; cr: string; body: string }) {
  const headers: Record<string, string> = { 'content-type': c.ct || 'application/json', 'x-ptpn-offline': '1' }
  if (c.cr) headers['content-range'] = c.cr
  return new Response(c.status === 204 ? null : c.body, { status: c.status, headers })
}

async function read(input: RequestInfo | URL, init: RequestInit | undefined, path: string, table: string, method: string, headers: Headers, uid: string): Promise<Response> {
  await load()
  const accept = headers.get('accept') ?? ''
  const key = [uid, method, path, accept, headers.get('prefer') ?? '', headers.get('range') ?? ''].join('|')
  const cached = await getRead(key)
  const counting = method === 'HEAD' || /count=/.test(headers.get('prefer') ?? '')
  let res: Response | null = null
  if (online()) {
    try { res = cached ? await timed(input, init, READ_TIMEOUT) : await fetch(input, init) } catch { if (init?.signal?.aborted) throw new DOMException('Aborted', 'AbortError'); res = null }
  }
  if (res) {
    if (!res.ok) return res
    const text = await res.clone().text()
    if (text.length < 1_500_000) void putRead({ k: key, at: Date.now(), status: res.status, ct: res.headers.get('content-type') ?? '', cr: res.headers.get('content-range') ?? '', body: text })
    const o = QUEUED.has(table) && !counting ? overlay(table, path, accept, text, uid) : null
    return o ? reply({ status: o.status, ct: 'application/json', cr: '', body: o.text }) : res
  }
  if (cached) {
    const o = QUEUED.has(table) && !counting ? overlay(table, path, accept, cached.body, uid) : null
    return reply(o ? { status: o.status, ct: 'application/json', cr: '', body: o.text } : cached)
  }
  if (QUEUED.has(table) && !counting) {
    const o = overlay(table, path, accept, '[]', uid)
    if (o && o.status === 200) return reply({ status: 200, ct: 'application/json', cr: '', body: o.text })
  }
  throw new TypeError('Failed to fetch')
}

const pick = (h: Headers) => Object.fromEntries(['content-type', 'prefer', 'accept', 'accept-profile', 'content-profile'].flatMap(k => (h.get(k) ? [[k, h.get(k) as string]] : [])))
function filterIds(path: string): string[] {
  const v = queryOf(path).get('id') ?? ''
  if (v.startsWith('eq.')) return [v.slice(3)]
  if (v.startsWith('in.')) return v.slice(3).replace(/^\(|\)$/g, '').split(',').map(unquote)
  return []
}
function synthetic(op: Op, headers: Headers): Response {
  const wantRows = /return=representation/.test(headers.get('prefer') ?? '')
  const body = parse(op.body)
  const rows: Row[] = op.method === 'POST'
    ? asRows(body).map(r => ({ ...DEFAULTS[op.table], ...r }))
    : filterIds(op.path).map(id => ({ id, ...(op.method === 'PATCH' ? (body as Row) : {}) }))
  if (!wantRows) return new Response(null, { status: op.method === 'POST' ? 201 : 204 })
  const single = (headers.get('accept') ?? '').includes('vnd.pgrst.object')
  return new Response(JSON.stringify(single ? rows[0] ?? null : rows), { status: op.method === 'POST' ? 201 : 200, headers: { 'content-type': 'application/json', 'x-ptpn-offline': '1' } })
}

async function write(input: RequestInfo | URL, init: RequestInit | undefined, path: string, table: string, method: string, headers: Headers, uid: string): Promise<Response> {
  await load()
  const waiting = outbox.some(o => o.uid === uid && o.state === 'pending')
  if (online() && !waiting) {
    try { return await timed(input, init, WRITE_TIMEOUT) } catch { if (init?.signal?.aborted) throw new DOMException('Aborted', 'AbortError') }
  }
  const op: Op = { id: crypto.randomUUID(), ts: (lastTs = Math.max(Date.now(), lastTs + 1)), uid, table, method, path, headers: pick(headers), body: typeof init?.body === 'string' ? init.body : null, state: 'pending' }
  outbox.push(op)
  await saveOp(op)
  emit()
  if (online()) setTimeout(() => void flush(), 2500)
  return synthetic(op, headers)
}

export function createOfflineFetch(restBase: string): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!url.startsWith(restBase + '/')) return fetch(input, init)
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
    const path = url.slice(restBase.length)
    const table = path.slice(1).split('?')[0]
    const uid = currentUid()
    if (method === 'GET' || method === 'HEAD') return read(input, init, path, table, method, headers, uid)
    if (QUEUED.has(table) && (method === 'POST' || method === 'PATCH' || method === 'DELETE')) return write(input, init, path, table, method, headers, uid)
    return fetch(input, init)
  }) as typeof fetch
}

// ---------- uploading ----------
let sessionOf: (() => Promise<{ token: string; uid: string } | null>) | null = null
let apiKey = ''
let base = ''
export function configureSync(opts: { restBase: string; anonKey: string; session: () => Promise<{ token: string; uid: string } | null> }) {
  base = opts.restBase; apiKey = opts.anonKey; sessionOf = opts.session
}

export async function flush(): Promise<void> {
  await load()
  if (busy || !online() || !sessionOf) return
  const s = await sessionOf()
  if (!s) return
  const todo = outbox.filter(o => o.uid === s.uid && o.state === 'pending')
  if (!todo.length) return
  busy = true; emit()
  let uploaded = 0
  try {
    for (const op of todo) {
      let res: Response
      try {
        res = await timed(base + op.path, { method: op.method, headers: { ...op.headers, apikey: apiKey, authorization: 'Bearer ' + s.token }, body: op.body }, 20000)
      } catch { break } // still no connection: keep everything and try again later
      if (res.ok || (res.status === 409 && op.method === 'POST')) { await dropOp(op.id); uploaded++; continue }
      if (res.status >= 500 || res.status === 429 || res.status === 401) break
      let message = 'The server did not accept this change.'
      try { message = ((await res.json()) as { message?: string }).message || message } catch { /* keep the default */ }
      op.state = 'failed'; op.error = message
      await saveOp(op)
    }
  } finally {
    busy = false; emit()
  }
  if (uploaded) window.dispatchEvent(new Event('ptpn:synced'))
}

export async function retryFailed() {
  await load()
  const uid = currentUid()
  for (const op of outbox.filter(o => o.state === 'failed' && o.uid === uid)) { op.state = 'pending'; op.error = undefined; await saveOp(op) }
  emit(); await flush()
}
export async function discardFailed() {
  await load()
  const uid = currentUid()
  for (const op of outbox.filter(o => o.state === 'failed' && o.uid === uid)) await dropOp(op.id)
  emit()
}

let started = false
export function startSync() {
  if (started) return
  started = true
  void load().then(() => flush())
  window.addEventListener('online', () => { emit(); void flush() })
  window.addEventListener('offline', () => emit())
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void flush() })
  setInterval(() => { if (snapshot.pending) void flush() }, 20000)
}

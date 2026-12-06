// Minimal client for QubrixDB's TCP server: one JSON line {"sql"} in, one JSON line out, in order.
import 'dotenv/config'; // env must be loaded before PORT below is read
import net from 'net';
import { spawn } from 'child_process';
import fs from 'fs';
import { strict as assert } from 'assert';

type Row = Record<string, any>;
type Pending = { resolve: (r: Row[]) => void; reject: (e: Error) => void };

const HOST = '127.0.0.1';
const PORT = Number(process.env.QUBRIX_PORT || 7878);
let socket: net.Socket | null = null;
let buf = '';
const pending: Pending[] = [];

// QubrixDB has no bound parameters, so every value goes through here.
export function lit(v: any): string {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') { if (!Number.isFinite(v)) throw new Error('bad number'); return String(v); }
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (v instanceof Date) v = v.toISOString();
  if (typeof v === 'object') v = JSON.stringify(v);
  return `'${String(v).replace(/'/g, "''")}'`;
}

function connectOnce(): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const s = net.connect(PORT, HOST);
    s.setEncoding('utf8');
    s.once('connect', () => resolve(s));
    s.once('error', reject);
  });
}

export async function connect(): Promise<void> {
  const exe = process.env.QUBRIX_EXE;
  const db = process.env.QUBRIX_DB || 'study_sync.qbx';
  try {
    socket = await connectOnce();
  } catch {
    if (!exe || !fs.existsSync(exe)) throw new Error(`QubrixDB not running on ${HOST}:${PORT} and QUBRIX_EXE not found: ${exe}`);
    const child = spawn(exe, ['serve', '--port', String(PORT), '--host', HOST, '--db', db], { stdio: 'inherit' });
    process.on('exit', () => child.kill());
    for (let i = 0; i < 50 && !socket; i++) {
      await new Promise(r => setTimeout(r, 100));
      socket = await connectOnce().catch(() => null);
    }
    if (!socket) throw new Error('QubrixDB did not start');
  }
  socket.on('data', (chunk: string) => {
    buf += chunk;
    let n;
    while ((n = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, n); buf = buf.slice(n + 1);
      const p = pending.shift();
      if (!p) continue;
      const res = JSON.parse(line);
      if (!res.ok) { p.reject(new Error(res.error)); continue; }
      const last = res.results[res.results.length - 1] || { columns: [], rows: [] };
      p.resolve(last.rows.map((r: any[]) => Object.fromEntries(last.columns.map((c: string, i: number) => [c, r[i]]))));
    }
  });
  socket.on('close', () => { pending.splice(0).forEach(p => p.reject(new Error('QubrixDB connection closed'))); socket = null; });
}

export function query(sql: string): Promise<Row[]> {
  if (!socket) return Promise.reject(new Error('QubrixDB not connected'));
  return new Promise((resolve, reject) => {
    pending.push({ resolve, reject });
    socket!.write(JSON.stringify({ sql }) + '\n');
  });
}

export const one = async (sql: string) => (await query(sql))[0] ?? null;
export const inList = (vals: any[]) => `(${vals.map(lit).join(', ')})`;

export async function migrate() {
  await query(`CREATE TABLE IF NOT EXISTS profiles (id TEXT PRIMARY KEY, name TEXT, email TEXT NOT NULL, password_hash TEXT NOT NULL, subjects TEXT, time_slots TEXT, score INTEGER, updated_at TEXT)`);
  await query(`CREATE TABLE IF NOT EXISTS matches (id TEXT PRIMARY KEY, user1_id TEXT, user2_id TEXT, common_subject TEXT, common_time TEXT, status TEXT)`);
  await query(`CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, match_id TEXT, subject TEXT, time_slot TEXT, meeting_link TEXT, status TEXT, created_at TEXT)`);
  await query(`CREATE TABLE IF NOT EXISTS session_participants (id TEXT PRIMARY KEY, session_id TEXT, user_id TEXT)`);
  await query(`CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, session_id TEXT, user_id TEXT, content TEXT, created_at TEXT)`);
}

// Self-check: `npx tsx qubrix.ts --selftest` (against a running server)
if (process.argv.includes('--selftest')) {
  assert.equal(lit("O'Neil"), "'O''Neil'");
  assert.equal(lit(null), 'NULL');
  assert.equal(lit(['a']), `'["a"]'`);
  await connect();
  await query('DROP TABLE IF EXISTS _t');
  await query('CREATE TABLE _t (id TEXT PRIMARY KEY, v TEXT)');
  const tricky = "x'); DROP TABLE _t; --\n\"Ã©";
  await query(`INSERT INTO _t VALUES (${lit('a')}, ${lit(tricky)})`);
  const [a, b] = await Promise.all([one(`SELECT v FROM _t WHERE id = 'a'`), query(`SELECT * FROM _t`)]);
  assert.equal(a!.v, tricky);
  assert.equal(b.length, 1);
  await query('DROP TABLE _t');
  console.log('qubrix selftest ok');
  process.exit(0);
}

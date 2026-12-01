/**
 * Supabase (protocols / experiment_logs / timer_logs) -> Cloud Firestore 移行スクリプト
 *
 * 使い方:
 *   1. frontend/.env.local に VITE_FIREBASE_* を設定済みであること
 *   2. Supabase プロジェクトが一時停止中の場合は、Supabase ダッシュボードで Restore してから実行
 *   3. 実行:
 *        node scripts/migrate_supabase_to_firestore.mjs
 *
 *   ローカル JSON から投入する場合 (--from-dir <dir>):
 *        node scripts/migrate_supabase_to_firestore.mjs --from-dir ./backup_json
 *      (<dir> 内に protocols.json, experiment_logs.json, timer_logs.json を配置)
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const ROOT = path.resolve(import.meta.dirname, '..');
const requireFromFrontend = createRequire(path.join(ROOT, 'frontend', 'package.json'));
const { initializeApp } = requireFromFrontend('firebase/app');
const { getFirestore, doc, setDoc } = requireFromFrontend('firebase/firestore');

const SUPABASE_URL = process.env.SUPABASE_URL ?? 'https://zfuklmuilcejinkzfimq.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_KEY ?? 'sb_publishable_yB7PtClaSDoX7S074E1wLA_KoEpg5uN';

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).trim();
    const val = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvFile(path.join(ROOT, 'frontend', '.env.local'));
loadEnvFile(path.join(ROOT, '.env.local'));

const firebaseConfig = {
  apiKey: process.env.VITE_FIREBASE_API_KEY,
  authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: process.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.VITE_FIREBASE_APP_ID,
};

if (!firebaseConfig.apiKey || !firebaseConfig.projectId) {
  console.error('❌ frontend/.env.local に VITE_FIREBASE_API_KEY と VITE_FIREBASE_PROJECT_ID を設定してください。');
  process.exit(1);
}

const fromDirIdx = process.argv.indexOf('--from-dir');
const fromDir = fromDirIdx !== -1 ? process.argv[fromDirIdx + 1] : null;

async function fetchTable(table) {
  if (fromDir) {
    const jsonPath = path.join(fromDir, `${table}.json`);
    if (!fs.existsSync(jsonPath)) {
      console.log(`⚠️ ${jsonPath} が見つからないためスキップします`);
      return [];
    }
    return JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  }

  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?select=*`, {
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
    },
  });
  if (!res.ok) {
    throw new Error(`Supabase fetch failed for ${table}: HTTP ${res.status} ${await res.text()}`);
  }
  return res.json();
}

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

const tables = ['protocols', 'experiment_logs', 'timer_logs'];
for (const table of tables) {
  console.log(`\n📦 移行開始: ${table}`);
  const rows = await fetchTable(table);
  console.log(`   取得件数: ${rows.length} 件`);

  let count = 0;
  for (const row of rows) {
    const docId = String(row.id ?? `${Date.now()}_${count}`);
    const payload = { ...row };
    delete payload.id;
    // undefined を除去（Firestore は undefined を拒否する）
    for (const k of Object.keys(payload)) {
      if (payload[k] === undefined) delete payload[k];
    }
    await setDoc(doc(db, table, docId), payload, { merge: true });
    count++;
  }
  console.log(`✅ 完了: ${table} (${count} 件書き込み)`);
}

console.log('\n🎉 すべてのテーブル移行が完了しました！');
process.exit(0);

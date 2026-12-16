#!/usr/bin/env node
/**
 * Push a custom daily experiment plan JSON from PC to Firestore `daily_plans`.
 *
 * Usage:
 *   node tools/push_plan.mjs <plan.json> [<plan2.json> ...] [--dry-run]
 *   node tools/push_plan.mjs --list
 *
 * Reads Firebase Web config from `frontend/.env.local`.
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const ENV_PATH = resolve(REPO_ROOT, 'frontend', '.env.local');

function loadEnv(envPath) {
  if (!existsSync(envPath)) {
    throw new Error(`Missing ${envPath}. Create frontend/.env.local with VITE_FIREBASE_* values.`);
  }
  const env = {};
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
    env[key] = val;
  }
  return env;
}

function normalizePlan(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Plan JSON must be an object.');
  if (!raw.plan_id || typeof raw.plan_id !== 'string') throw new Error('Missing string field: plan_id');
  if (!raw.plan_date || !/^\d{4}-\d{2}-\d{2}$/.test(raw.plan_date)) {
    throw new Error('plan_date must match YYYY-MM-DD');
  }
  if (!raw.title || typeof raw.title !== 'string') throw new Error('Missing string field: title');

  const daysJson = typeof raw.days_json === 'string'
    ? raw.days_json
    : JSON.stringify(raw.days ?? []);
  const parsedDays = JSON.parse(daysJson);
  if (!Array.isArray(parsedDays) || parsedDays.length === 0) {
    throw new Error('Plan must include a non-empty `days` array.');
  }
  if (daysJson.length > 100000) {
    throw new Error(`days_json exceeds 100000 chars (${daysJson.length})`);
  }

  const prepNotesJson = typeof raw.prep_notes_json === 'string'
    ? raw.prep_notes_json
    : (raw.prep_notes ? JSON.stringify(raw.prep_notes) : null);
  if (prepNotesJson && prepNotesJson.length > 20000) {
    throw new Error(`prep_notes_json exceeds 20000 chars (${prepNotesJson.length})`);
  }

  const status = raw.status ?? 'active';
  if (!['active', 'completed', 'archived'].includes(status)) {
    throw new Error(`Invalid status: ${status}`);
  }

  const now = new Date().toISOString();
  return {
    plan_id: raw.plan_id,
    plan_date: raw.plan_date,
    title: raw.title,
    summary: raw.summary ?? null,
    donor: raw.donor ?? null,
    theme_color: raw.theme_color ?? '#00695c',
    theme_bg: raw.theme_bg ?? '#e0f2f1',
    theme_border: raw.theme_border ?? '#80cbc4',
    status,
    prep_title: raw.prep_title ?? null,
    prep_notes_json: prepNotesJson,
    days_json: daysJson,
    created_at: raw.created_at || now,
    updated_at: now,
  };
}

async function initFirestore() {
  const env = loadEnv(ENV_PATH);
  const firebaseConfig = {
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: env.VITE_FIREBASE_APP_ID,
  };
  if (!firebaseConfig.apiKey || !firebaseConfig.projectId) {
    throw new Error('VITE_FIREBASE_API_KEY and VITE_FIREBASE_PROJECT_ID must be set in frontend/.env.local');
  }

  const appModUrl = pathToFileURL(resolve(REPO_ROOT, 'frontend/node_modules/firebase/app/dist/index.mjs')).href;
  const fsModUrl = pathToFileURL(resolve(REPO_ROOT, 'frontend/node_modules/firebase/firestore/dist/index.mjs')).href;
  const { initializeApp } = await import(appModUrl);
  const firestore = await import(fsModUrl);

  const app = initializeApp(firebaseConfig);
  const db = firestore.getFirestore(app);
  return { db, firestore };
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const listOnly = args.includes('--list');
  const files = args.filter(a => !a.startsWith('--'));

  if (!listOnly && files.length === 0) {
    console.log('Usage:');
    console.log('  node tools/push_plan.mjs <plan.json> [<plan2.json> ...] [--dry-run]');
    console.log('  node tools/push_plan.mjs --list');
    process.exit(1);
  }

  if (dryRun) {
    for (const file of files) {
      const raw = JSON.parse(readFileSync(resolve(file), 'utf8'));
      const docData = normalizePlan(raw);
      const days = JSON.parse(docData.days_json);
      const stepCount = days.reduce((acc, d) => acc + (d.steps?.length ?? 0), 0);
      console.log(`[DRY-RUN OK] ${docData.plan_id} (${docData.plan_date}) "${docData.title}" — ${days.length} section(s), ${stepCount} step(s), days_json=${docData.days_json.length} chars`);
    }
    process.exit(0);
  }

  const { db, firestore } = await initFirestore();
  const { collection, doc, getDoc, getDocs, orderBy, query, setDoc } = firestore;

  if (listOnly) {
    const snap = await getDocs(query(collection(db, 'daily_plans'), orderBy('plan_date', 'desc')));
    if (snap.empty) {
      console.log('No plans found in Firestore daily_plans.');
    } else {
      for (const d of snap.docs) {
        const data = d.data();
        console.log(`${data.plan_date}  [${data.status}]  ${d.id}  —  ${data.title}`);
      }
    }
    process.exit(0);
  }

  for (const file of files) {
    const raw = JSON.parse(readFileSync(resolve(file), 'utf8'));
    const docData = normalizePlan(raw);
    const ref = doc(db, 'daily_plans', docData.plan_id);

    // Preserve immutable `created_at` when updating an existing plan
    const existing = await getDoc(ref);
    if (existing.exists() && existing.data().created_at) {
      docData.created_at = existing.data().created_at;
    }

    await setDoc(ref, docData);
    console.log(`[PUSHED] daily_plans/${docData.plan_id} (${docData.plan_date}) "${docData.title}"`);
  }
  process.exit(0);
}

main().catch(err => {
  console.error('Error:', err.message || err);
  process.exit(1);
});

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    addDoc,
    collection,
    doc,
    getDocs,
    limit,
    orderBy,
    query,
    updateDoc,
} from 'firebase/firestore';

import ProtocolTimerPage, {
    type ProtocolPrepNote,
    type ProtocolTimerConfig,
    type ProtocolTimerDay,
} from '../components/ProtocolTimerPage';
import { db, isFirebaseConfigured } from '../firebase';
import './Timer.css';

const DEFAULT_THEME_COLOR = '#00695c';
const DEFAULT_THEME_BG = '#e0f2f1';
const DEFAULT_THEME_BORDER = '#80cbc4';
const SELECTED_PLAN_KEY = 'dailyPlanSelectedId';
const LOCAL_PLANS_KEY = 'dailyPlanLocalImports';

export interface DailyPlanDoc {
    doc_id: string;
    plan_id: string;
    plan_date: string;
    title: string;
    summary?: string | null;
    donor?: string | null;
    theme_color?: string | null;
    theme_bg?: string | null;
    theme_border?: string | null;
    status: 'active' | 'completed' | 'archived';
    prep_title?: string | null;
    prep_notes_json?: string | null;
    days_json: string;
    created_at: string;
    updated_at: string;
    source?: 'firestore' | 'local';
}

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
    if (!raw) return fallback;
    try {
        return JSON.parse(raw) as T;
    } catch {
        return fallback;
    }
}

function loadLocalPlans(): DailyPlanDoc[] {
    try {
        const raw = localStorage.getItem(LOCAL_PLANS_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function saveLocalPlans(plans: DailyPlanDoc[]) {
    try {
        localStorage.setItem(LOCAL_PLANS_KEY, JSON.stringify(plans));
    } catch (e) {
        console.warn('Failed to save local plans', e);
    }
}

function planToTimerConfig(plan: DailyPlanDoc): ProtocolTimerConfig | null {
    const days = safeParseJson<ProtocolTimerDay[]>(plan.days_json, []);
    if (!Array.isArray(days) || days.length === 0 || !days[0]?.steps?.length) {
        return null;
    }
    const prepNotes = safeParseJson<ProtocolPrepNote[]>(plan.prep_notes_json, []);
    const themeColor = plan.theme_color || DEFAULT_THEME_COLOR;
    const themeBg = plan.theme_bg || DEFAULT_THEME_BG;
    const themeBorder = plan.theme_border || DEFAULT_THEME_BORDER;

    return {
        protocol_name: `計画:${plan.plan_id}`,
        page_title: plan.title,
        notification_title: `${plan.title} タイマー完了`,
        storage_key: `dailyPlanTimer_${plan.plan_id}`,
        recording_key: `dailyPlanRec_${plan.plan_id}`,
        theme_color: themeColor,
        theme_bg: themeBg,
        theme_border: themeBorder,
        prep_title: plan.prep_title || '📋 本日の計画メモ・準備物',
        prep_notes: prepNotes,
        days,
    };
}

export default function DailyPlan() {
    const [remotePlans, setRemotePlans] = useState<DailyPlanDoc[]>([]);
    const [localPlans, setLocalPlans] = useState<DailyPlanDoc[]>(loadLocalPlans);
    const [loading, setLoading] = useState<boolean>(isFirebaseConfigured);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [showArchived, setShowArchived] = useState<boolean>(false);
    const [selectedId, setSelectedId] = useState<string>(() => localStorage.getItem(SELECTED_PLAN_KEY) || '');

    const [showImport, setShowImport] = useState<boolean>(false);
    const [importText, setImportText] = useState<string>('');
    const [importMsg, setImportMsg] = useState<string | null>(null);

    const [benchMetric, setBenchMetric] = useState<string>('');
    const [benchNote, setBenchNote] = useState<string>('');
    const [savingNote, setSavingNote] = useState<boolean>(false);
    const [noteMsg, setNoteMsg] = useState<string | null>(null);
    const [updatingStatus, setUpdatingStatus] = useState<boolean>(false);

    const fetchPlans = useCallback(async () => {
        if (!isFirebaseConfigured) {
            setLoading(false);
            return;
        }
        setLoading(true);
        setErrorMsg(null);
        try {
            const snap = await getDocs(
                query(collection(db, 'daily_plans'), orderBy('plan_date', 'desc'), limit(30))
            );
            const docs: DailyPlanDoc[] = snap.docs.map(d => ({
                doc_id: d.id,
                ...(d.data() as Omit<DailyPlanDoc, 'doc_id' | 'source'>),
                source: 'firestore',
            }));
            setRemotePlans(docs);
        } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : String(e);
            console.error('Failed to load daily_plans', e);
            setErrorMsg(`計画の読み込みに失敗しました（Firestore ルール未デプロイまたはオフラインの可能性があります）: ${msg}`);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        let active = true;
        if (!isFirebaseConfigured) {
            return;
        }
        getDocs(query(collection(db, 'daily_plans'), orderBy('plan_date', 'desc'), limit(30)))
            .then(snap => {
                if (!active) return;
                const docs: DailyPlanDoc[] = snap.docs.map(d => ({
                    doc_id: d.id,
                    ...(d.data() as Omit<DailyPlanDoc, 'doc_id' | 'source'>),
                    source: 'firestore',
                }));
                setRemotePlans(docs);
                setErrorMsg(null);
            })
            .catch((e: unknown) => {
                if (!active) return;
                const msg = e instanceof Error ? e.message : String(e);
                console.error('Failed to load daily_plans', e);
                setErrorMsg(`計画の読み込みに失敗しました（Firestore ルール未デプロイまたはオフラインの可能性があります）: ${msg}`);
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, []);

    const allPlans = useMemo(() => {
        const map = new Map<string, DailyPlanDoc>();
        for (const p of localPlans) map.set(p.plan_id, p);
        for (const p of remotePlans) map.set(p.plan_id, p); // Firestore takes precedence
        return Array.from(map.values()).sort((a, b) =>
            (b.plan_date || '').localeCompare(a.plan_date || '') ||
            (b.updated_at || '').localeCompare(a.updated_at || '')
        );
    }, [remotePlans, localPlans]);

    const visiblePlans = useMemo(
        () => (showArchived ? allPlans : allPlans.filter(p => p.status !== 'archived')),
        [allPlans, showArchived]
    );

    const selectedPlan = useMemo(() => {
        if (visiblePlans.length === 0) return null;
        return visiblePlans.find(p => p.plan_id === selectedId) || visiblePlans[0];
    }, [visiblePlans, selectedId]);

    useEffect(() => {
        if (selectedPlan) {
            localStorage.setItem(SELECTED_PLAN_KEY, selectedPlan.plan_id);
        }
    }, [selectedPlan]);

    const timerConfig = useMemo(
        () => (selectedPlan ? planToTimerConfig(selectedPlan) : null),
        [selectedPlan]
    );

    const handleImportJson = () => {
        setImportMsg(null);
        try {
            const raw = JSON.parse(importText);
            const now = new Date().toISOString();
            const daysJson = typeof raw.days_json === 'string'
                ? raw.days_json
                : JSON.stringify(raw.days ?? []);
            const prepNotesJson = typeof raw.prep_notes_json === 'string'
                ? raw.prep_notes_json
                : (raw.prep_notes ? JSON.stringify(raw.prep_notes) : null);

            if (!raw.plan_id || !raw.title) {
                setImportMsg('エラー: plan_id と title が必要です');
                return;
            }
            const parsedDays = safeParseJson<ProtocolTimerDay[]>(daysJson, []);
            if (!Array.isArray(parsedDays) || parsedDays.length === 0) {
                setImportMsg('エラー: days（1 つ以上のセクション・手順）が必要です');
                return;
            }

            const planDoc: DailyPlanDoc = {
                doc_id: String(raw.plan_id),
                plan_id: String(raw.plan_id),
                plan_date: typeof raw.plan_date === 'string' ? raw.plan_date : now.slice(0, 10),
                title: String(raw.title),
                summary: raw.summary ?? null,
                donor: raw.donor ?? null,
                theme_color: raw.theme_color ?? DEFAULT_THEME_COLOR,
                theme_bg: raw.theme_bg ?? DEFAULT_THEME_BG,
                theme_border: raw.theme_border ?? DEFAULT_THEME_BORDER,
                status: raw.status === 'completed' || raw.status === 'archived' ? raw.status : 'active',
                prep_title: raw.prep_title ?? null,
                prep_notes_json: prepNotesJson,
                days_json: daysJson,
                created_at: raw.created_at || now,
                updated_at: now,
                source: 'local',
            };

            const next = [planDoc, ...localPlans.filter(p => p.plan_id !== planDoc.plan_id)];
            setLocalPlans(next);
            saveLocalPlans(next);
            setSelectedId(planDoc.plan_id);
            setImportText('');
            setShowImport(false);
            setImportMsg('ローカルに計画を読み込みました');
        } catch (e: unknown) {
            setImportMsg(`JSON パースエラー: ${e instanceof Error ? e.message : String(e)}`);
        }
    };

    const togglePlanStatus = async () => {
        if (!selectedPlan) return;
        const nextStatus: DailyPlanDoc['status'] = selectedPlan.status === 'completed' ? 'active' : 'completed';
        const now = new Date().toISOString();

        if (selectedPlan.source === 'local') {
            const next = localPlans.map(p =>
                p.plan_id === selectedPlan.plan_id ? { ...p, status: nextStatus, updated_at: now } : p
            );
            setLocalPlans(next);
            saveLocalPlans(next);
            return;
        }

        if (!isFirebaseConfigured) return;
        setUpdatingStatus(true);
        try {
            await updateDoc(doc(db, 'daily_plans', selectedPlan.doc_id), {
                status: nextStatus,
                updated_at: now,
            });
            setRemotePlans(prev =>
                prev.map(p => (p.doc_id === selectedPlan.doc_id ? { ...p, status: nextStatus, updated_at: now } : p))
            );
        } catch (e: unknown) {
            alert(`ステータス更新に失敗しました: ${e instanceof Error ? e.message : String(e)}`);
        } finally {
            setUpdatingStatus(false);
        }
    };

    const saveQuickNote = async () => {
        if (!selectedPlan) return;
        if (!benchMetric.trim() && !benchNote.trim()) {
            setNoteMsg('数値またはメモを入力してください');
            return;
        }
        if (!isFirebaseConfigured) {
            setNoteMsg('Firebase 未設定のため保存できません');
            return;
        }
        setSavingNote(true);
        setNoteMsg(null);
        const now = new Date().toISOString();
        const combined = [
            selectedPlan.donor ? `検体: ${selectedPlan.donor}` : null,
            benchMetric.trim() ? `実測: ${benchMetric.trim()}` : null,
            benchNote.trim() || null,
        ].filter(Boolean).join(' / ');

        try {
            await addDoc(collection(db, 'timer_logs'), {
                created_at: now,
                protocol_name: `計画:${selectedPlan.plan_id}`,
                day_number: 1,
                step_number: 0,
                step_name: 'ベンチ実測メモ',
                started_at: now,
                completed_at: now,
                notes: combined,
            });
            setBenchMetric('');
            setBenchNote('');
            setNoteMsg('実測メモを Firestore に記録しました');
        } catch (e) {
            console.error('Failed to save bench note', e);
            setNoteMsg('記録の保存に失敗しました');
        } finally {
            setSavingNote(false);
        }
    };

    const selectorCard = (
        <div
            style={{
                border: `1px solid ${selectedPlan?.theme_border || DEFAULT_THEME_BORDER}`,
                borderRadius: 8,
                padding: 10,
                marginBottom: 12,
                background: '#fff',
            }}
        >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                <span style={{ fontWeight: 'bold', fontSize: '0.88rem', color: selectedPlan?.theme_color || DEFAULT_THEME_COLOR }}>
                    📅 実験計画を選択（PC 連携）
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                    <button
                        type="button"
                        onClick={fetchPlans}
                        style={{
                            padding: '3px 8px',
                            fontSize: '0.76rem',
                            borderRadius: 6,
                            border: '1px solid #ccc',
                            background: '#fafafa',
                            cursor: 'pointer',
                        }}
                    >
                        🔄 更新
                    </button>
                    <button
                        type="button"
                        onClick={() => setShowImport(v => !v)}
                        style={{
                            padding: '3px 8px',
                            fontSize: '0.76rem',
                            borderRadius: 6,
                            border: '1px solid #ccc',
                            background: '#fafafa',
                            cursor: 'pointer',
                        }}
                    >
                        📥 JSON
                    </button>
                </div>
            </div>

            {visiblePlans.length > 0 && (
                <select
                    value={selectedPlan?.plan_id || ''}
                    onChange={e => { setSelectedId(e.target.value); setNoteMsg(null); }}
                    style={{
                        width: '100%',
                        padding: '7px 8px',
                        fontSize: '0.88rem',
                        borderRadius: 6,
                        border: '1px solid #bbb',
                        background: '#fff',
                        marginBottom: 8,
                    }}
                >
                    {visiblePlans.map(p => (
                        <option key={p.plan_id} value={p.plan_id}>
                            {p.plan_date}｜{p.title}{p.status === 'completed' ? ' [完了]' : ''}{p.source === 'local' ? ' (ローカル)' : ''}
                        </option>
                    ))}
                </select>
            )}

            {selectedPlan && (
                <div style={{ fontSize: '0.8rem', color: '#444', lineHeight: 1.5, marginBottom: 8 }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginBottom: 4 }}>
                        {selectedPlan.donor && (
                            <span style={{ background: '#e0f2f1', color: '#00695c', padding: '1px 7px', borderRadius: 4, fontWeight: 'bold' }}>
                                🧬 {selectedPlan.donor}
                            </span>
                        )}
                        <span
                            style={{
                                background: selectedPlan.status === 'completed' ? '#e8f5e9' : '#fff3e0',
                                color: selectedPlan.status === 'completed' ? '#2e7d32' : '#e65100',
                                padding: '1px 7px',
                                borderRadius: 4,
                                fontWeight: 'bold',
                            }}
                        >
                            {selectedPlan.status === 'completed' ? '✓ 完了' : '▶ 進行中'}
                        </span>
                        <button
                            type="button"
                            disabled={updatingStatus}
                            onClick={togglePlanStatus}
                            style={{
                                marginLeft: 'auto',
                                padding: '2px 8px',
                                fontSize: '0.74rem',
                                borderRadius: 6,
                                border: '1px solid #bbb',
                                background: '#fafafa',
                                cursor: 'pointer',
                            }}
                        >
                            {selectedPlan.status === 'completed' ? '↩ 進行中に戻す' : '✓ 完了にする'}
                        </button>
                    </div>
                    {selectedPlan.summary && <div>{selectedPlan.summary}</div>}
                </div>
            )}

            {allPlans.some(p => p.status === 'archived') && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.76rem', color: '#666', marginBottom: 6 }}>
                    <input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} />
                    アーカイブ済み計画も表示
                </label>
            )}

            {errorMsg && (
                <div style={{ background: '#ffebee', borderLeft: '3px solid #d32f2f', color: '#c62828', padding: '6px 8px', fontSize: '0.76rem', marginBottom: 8 }}>
                    {errorMsg}
                </div>
            )}

            {showImport && (
                <div style={{ background: '#f5f5f5', borderRadius: 6, padding: 8, marginBottom: 8 }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: 'bold', marginBottom: 4 }}>
                        計画 JSON を貼り付けて読み込み（オフライン／テスト用）
                    </div>
                    <textarea
                        rows={4}
                        value={importText}
                        onChange={e => setImportText(e.target.value)}
                        placeholder='{"plan_id": "261217_02fossa", "plan_date": "2026-12-17", "title": "...", "days": [...]}'
                        style={{ width: '100%', boxSizing: 'border-box', fontSize: '0.76rem', fontFamily: 'monospace', padding: 6, borderRadius: 4, border: '1px solid #bbb' }}
                    />
                    <button
                        type="button"
                        onClick={handleImportJson}
                        style={{
                            marginTop: 6,
                            width: '100%',
                            padding: '6px 10px',
                            background: DEFAULT_THEME_COLOR,
                            color: '#fff',
                            border: 'none',
                            borderRadius: 6,
                            fontWeight: 'bold',
                            fontSize: '0.82rem',
                            cursor: 'pointer',
                        }}
                    >
                        この計画を読み込む
                    </button>
                    {importMsg && <div style={{ fontSize: '0.76rem', marginTop: 4, color: '#333' }}>{importMsg}</div>}
                </div>
            )}

            {selectedPlan && (
                <div style={{ borderTop: '1px dashed #ddd', paddingTop: 8 }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: 'bold', color: '#444', marginBottom: 4 }}>
                        📝 ベンチ実測メモを即記録（コンフルエンス %・Luna 細胞数など）
                    </div>
                    <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                        <input
                            type="text"
                            value={benchMetric}
                            onChange={e => setBenchMetric(e.target.value)}
                            placeholder="実測値（例: P2 75%, 42e4）"
                            style={{ flex: '1 1 120px', padding: '5px 8px', fontSize: '0.82rem', border: '1px solid #bbb', borderRadius: 6 }}
                        />
                        <input
                            type="text"
                            value={benchNote}
                            onChange={e => setBenchNote(e.target.value)}
                            placeholder="メモ（分割枚数・所見）"
                            style={{ flex: '1 1 120px', padding: '5px 8px', fontSize: '0.82rem', border: '1px solid #bbb', borderRadius: 6 }}
                        />
                    </div>
                    <button
                        type="button"
                        disabled={savingNote}
                        onClick={saveQuickNote}
                        style={{
                            width: '100%',
                            padding: '6px 10px',
                            background: selectedPlan.theme_color || DEFAULT_THEME_COLOR,
                            color: '#fff',
                            border: 'none',
                            borderRadius: 6,
                            fontWeight: 'bold',
                            fontSize: '0.82rem',
                            cursor: savingNote ? 'default' : 'pointer',
                            opacity: savingNote ? 0.6 : 1,
                        }}
                    >
                        {savingNote ? '保存中…' : '実測メモを保存'}
                    </button>
                    {noteMsg && <div style={{ fontSize: '0.76rem', color: '#2e7d32', marginTop: 4 }}>✓ {noteMsg}</div>}
                </div>
            )}
        </div>
    );

    if (selectedPlan && timerConfig) {
        return (
            <ProtocolTimerPage
                key={selectedPlan.plan_id}
                config={timerConfig}
                extraPanel={selectorCard}
            />
        );
    }

    return (
        <div className="timer-page">
            <div className="container">
                <div className="top-bar">
                    <a href={`${import.meta.env.BASE_URL}home/#/`} className="home-link">🏠 ホーム</a>
                </div>
                <h2 style={{ color: DEFAULT_THEME_COLOR, borderBottomColor: DEFAULT_THEME_BORDER }}>
                    本日の実験計画（オーダーメイド）
                </h2>
                {selectorCard}
                {loading ? (
                    <div style={{ textAlign: 'center', padding: 24, color: '#666' }}>計画を読み込み中…</div>
                ) : (
                    <div style={{ background: '#f8f9fa', borderRadius: 8, padding: 14, fontSize: '0.84rem', color: '#444', lineHeight: 1.7 }}>
                        <div style={{ fontWeight: 'bold', marginBottom: 6 }}>登録されている実験計画がまだありません</div>
                        <div>PC 側で計画 JSON を作成し、以下のコマンドで Firestore へ送信すると自動で表示されます：</div>
                        <pre style={{ background: '#263238', color: '#eceff1', padding: 8, borderRadius: 6, overflowX: 'auto', fontSize: '0.75rem' }}>
node tools/push_plan.mjs &lt;plan.json&gt;
                        </pre>
                        <div>または上の「📥 JSON」ボタンから直接 JSON を貼り付けてテストできます。</div>
                    </div>
                )}
            </div>
        </div>
    );
}

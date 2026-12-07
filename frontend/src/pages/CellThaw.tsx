import { useEffect, useMemo, useState } from 'react';
import { addDoc, collection } from 'firebase/firestore';

import ProtocolTimerPage, { type ProtocolTimerConfig } from '../components/ProtocolTimerPage';
import { db, isFirebaseConfigured } from '../firebase';

const PROTOCOL_NAME = '細胞解凍';
const THEME_COLOR = '#0277bd';
const THEME_BG = '#e1f5fe';
const THEME_BORDER = '#b3e5fc';

// ヒト滑膜由来 MSC: φ60mm シャーレ 1 枚あたりの最低播種数（×10^4 cells）
const MIN_CELLS_PER_DISH_1E4 = 10;
// 1 枚あたりの再懸濁液量（mL）
const MEDIUM_PER_DISH_ML = 4;

const SEEDING_STORAGE_KEY = 'cellThawSeeding';

// 解凍記録用 Google フォーム「細胞解凍 記録」（tools/thaw-form/Code.js で作成）。
// 回答はスプレッドシート「細胞解凍 記録（回答）」に記録される。
// 空文字にするとフォーム送信をスキップし、Firestore の timer_logs にのみ保存する。
const THAW_FORM_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSc0efgkhFp4mGjVjzJKH2SIcm7Y-pIfNFb-L_hgQ-JfD3xsNw/formResponse';
const THAW_FORM_ENTRIES = {
    frozen_cells_1e4: 'entry.766165235',    // 凍結細胞数（×10^4 cells / 1 mL バイアル）
    dish_count: 'entry.651576148',          // 播種枚数（φ60mm）
    cells_per_dish_1e4: 'entry.2116310186', // 1 枚あたり細胞数（×10^4 cells）
    notes: 'entry.37162572'                 // メモ
};
const isThawFormConfigured = Boolean(THAW_FORM_URL) && Object.values(THAW_FORM_ENTRIES).every(Boolean);

function format3(value: number): string {
    return value.toPrecision(3);
}

function maxDishesFor(frozen1e4: number): number {
    return Math.max(1, Math.floor(frozen1e4 / MIN_CELLS_PER_DISH_1E4));
}

function loadSeeding(): { frozen: string; dishes: number | null } {
    try {
        const saved = localStorage.getItem(SEEDING_STORAGE_KEY);
        if (saved) {
            const parsed = JSON.parse(saved);
            return {
                frozen: typeof parsed.frozen === 'string' ? parsed.frozen : '',
                dishes: typeof parsed.dishes === 'number' ? parsed.dishes : null
            };
        }
    } catch (e) {
        console.warn('Failed to load seeding input', e);
    }
    return { frozen: '', dishes: null };
}

function buildConfig(dishes: number, cellsPerDish1e4: number | null): ProtocolTimerConfig {
    const resuspendMl = MEDIUM_PER_DISH_ML * dishes;
    const perDishText = cellsPerDish1e4 !== null ? `（1 枚あたり約 ${format3(cellsPerDish1e4)} ×10^4 個）` : '';
    const seedingText = dishes === 1
        ? `培養液 ${resuspendMl} mL を加えて懸濁し、φ60mm シャーレへまく。${perDishText}`
        : `培養液 ${resuspendMl} mL を加えて懸濁し、φ60mm シャーレ ${dishes} 枚に ${MEDIUM_PER_DISH_ML} mL ずつまく。${perDishText}`;

    return {
        protocol_name: PROTOCOL_NAME,
        page_title: '細胞解凍（立ち上げ）',
        notification_title: '細胞解凍 タイマー完了',
        storage_key: 'cellThawTimerState',
        recording_key: 'cellThawRecording',
        theme_color: THEME_COLOR,
        theme_bg: THEME_BG,
        theme_border: THEME_BORDER,
        prep_title: '📋 メディウム作成レシピ（α-MEM Total 200 mL）',
        prep_notes: [
            {
                label: 'メディウム組成（計 200 mL）',
                text: 'α-MEM 178 mL ＋ FBS 20 mL ＋ Streptomycin-Penicillin 2 mL',
                highlight: true
            },
            {
                label: '準備物',
                text: `ビーカー（熱くないお湯）、φ60mm シャーレ ${dishes} 個、50 mL チューブ 1 本（培養液 19 mL）、遠心機（4℃ 設定）`
            },
            {
                label: '培養液の使用量',
                text: `19 mL（チューブ）＋ 1 mL（バイアル）＋ ${resuspendMl} mL（再懸濁）＝ 計 ${20 + resuspendMl} mL`
            },
            {
                label: '融解時の注意',
                text: 'すべては溶かし切らないこと。コンタミ防止のためバイアルの口はお湯につけないこと。'
            }
        ],
        days: [
            {
                day: 1,
                title: '細胞解凍（手順 1〜8）',
                steps: [
                    {
                        num: 1,
                        name: 'お湯の準備',
                        time_seconds: 0,
                        description: 'ビーカーに熱くないお湯を準備する。'
                    },
                    {
                        num: 2,
                        name: '器具・遠心機・培養液の準備',
                        time_seconds: 0,
                        temp: '4℃',
                        reagent: '培養液 19 mL',
                        description: `φ60mm シャーレ ${dishes} 個、50 mL チューブ 1 本、遠心機を 4℃ に設定して準備する。50 mL チューブに培養液を 19 mL 入れる。`
                    },
                    {
                        num: 3,
                        name: '細胞の取り出し・融解',
                        time_seconds: 0,
                        temp: '-80℃ → お湯',
                        description: '細胞を -80℃ から取り出し、お湯で溶かす。（※すべては溶かさない。バイアルの口はお湯につけない）'
                    },
                    {
                        num: 4,
                        name: '培養液の添加・チューブ移送',
                        time_seconds: 0,
                        reagent: '培養液 1 mL → 50 mL チューブ (19 mL)',
                        description: 'バイアルに培養液 1 mL をピペットで加え、あふれないように混ぜる。50 mL チューブに移してメディウムと混ぜる。'
                    },
                    {
                        num: 5,
                        name: '遠心分離・上清廃棄',
                        time_seconds: 2 * 60,
                        temp: '4℃',
                        reagent: '1500 rpm / 2 min',
                        adjustable: true,
                        description: '1500 rpm、2分間、4℃ で遠心を行う。遠心後、上清を捨てる。'
                    },
                    {
                        num: 6,
                        name: dishes === 1 ? '再懸濁・シャーレへ播種' : `再懸濁・シャーレ ${dishes} 枚へ播種`,
                        time_seconds: 0,
                        reagent: dishes === 1 ? `培養液 ${resuspendMl} mL` : `培養液 ${resuspendMl} mL（${MEDIUM_PER_DISH_ML} mL × ${dishes} 枚）`,
                        description: seedingText
                    },
                    {
                        num: 7,
                        name: '細胞の均等分散',
                        time_seconds: 0,
                        description: dishes === 1
                            ? 'シャーレを地面（作業台）につけたまま縦横にゆする。'
                            : '各シャーレを地面（作業台）につけたまま縦横にゆする。'
                    },
                    {
                        num: 8,
                        name: 'インキュベート',
                        time_seconds: 0,
                        temp: '37℃',
                        description: '37℃ インキュベーターへ入れる。'
                    }
                ]
            },
            {
                day: 2,
                title: 'メディウム作成 (200 mL)',
                steps: [
                    {
                        num: 1,
                        name: 'α-MEM 準備',
                        time_seconds: 0,
                        reagent: 'α-MEM 178 mL',
                        description: 'α-MEM を 178 mL 準備する。'
                    },
                    {
                        num: 2,
                        name: 'FBS 添加',
                        time_seconds: 0,
                        reagent: 'FBS 20 mL',
                        description: 'FBS 20 mL を加える（終濃度 10%）。'
                    },
                    {
                        num: 3,
                        name: 'Streptomycin-Penicillin 添加',
                        time_seconds: 0,
                        reagent: 'Streptomycin-Penicillin 2 mL',
                        description: 'Streptomycin-Penicillin 2 mL を加える（終濃度 1%）。'
                    },
                    {
                        num: 4,
                        name: '混和・確認',
                        time_seconds: 0,
                        reagent: 'Total 200 mL',
                        description: '合計 200 mL を確認し、よく混和する。'
                    }
                ]
            }
        ]
    };
}

export default function CellThaw() {
    const [frozenInput, setFrozenInput] = useState(() => loadSeeding().frozen);
    const [selectedDishes, setSelectedDishes] = useState<number | null>(() => loadSeeding().dishes);
    const [notes, setNotes] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const [savedMsg, setSavedMsg] = useState<string | null>(null);

    const frozen1e4 = parseFloat(frozenInput);
    const hasFrozen = Number.isFinite(frozen1e4) && frozen1e4 > 0;
    const maxDishes = hasFrozen ? maxDishesFor(frozen1e4) : 1;
    const dishes = selectedDishes !== null && selectedDishes >= 1 && selectedDishes <= maxDishes
        ? selectedDishes
        : maxDishes;
    const cellsPerDish1e4 = hasFrozen ? frozen1e4 / dishes : null;
    const belowMinimum = hasFrozen && frozen1e4 < MIN_CELLS_PER_DISH_1E4;

    useEffect(() => {
        try {
            localStorage.setItem(SEEDING_STORAGE_KEY, JSON.stringify({ frozen: frozenInput, dishes: selectedDishes }));
        } catch (e) {
            console.warn('Failed to save seeding input', e);
        }
    }, [frozenInput, selectedDishes]);

    const config = useMemo(() => buildConfig(dishes, cellsPerDish1e4), [dishes, cellsPerDish1e4]);

    const saveRecord = async () => {
        if (!hasFrozen || cellsPerDish1e4 === null) {
            alert('凍結細胞数を入力してください');
            return;
        }
        if (!isFirebaseConfigured && !isThawFormConfigured) {
            alert('記録先（Firebase / Google フォーム）が設定されていません');
            return;
        }
        setIsSaving(true);
        const summary = `凍結細胞数 ${format3(frozen1e4)} ×10^4 cells/mL → φ60mm ${dishes} 枚 × ${format3(cellsPerDish1e4)} ×10^4 cells`;
        const errors: string[] = [];
        const done: string[] = [];

        if (isThawFormConfigured) {
            try {
                const params = new URLSearchParams();
                params.append(THAW_FORM_ENTRIES.frozen_cells_1e4, String(frozen1e4));
                params.append(THAW_FORM_ENTRIES.dish_count, String(dishes));
                params.append(THAW_FORM_ENTRIES.cells_per_dish_1e4, format3(cellsPerDish1e4));
                params.append(THAW_FORM_ENTRIES.notes, notes);
                await fetch(THAW_FORM_URL, { method: 'POST', body: params, mode: 'no-cors' });
                done.push('スプレッドシート');
            } catch (e) {
                console.error('Failed to submit thaw form', e);
                errors.push('スプレッドシート');
            }
        }

        if (isFirebaseConfigured) {
            try {
                const now = new Date().toISOString();
                await addDoc(collection(db, 'timer_logs'), {
                    created_at: now,
                    protocol_name: PROTOCOL_NAME,
                    day_number: 1,
                    step_number: 6,
                    step_name: '凍結細胞数・播種枚数',
                    started_at: now,
                    completed_at: now,
                    notes: notes ? `${summary} / ${notes}` : summary
                });
                done.push('記録一覧');
            } catch (e) {
                console.error('Failed to log thaw record to Firestore', e);
                errors.push('記録一覧');
            }
        }

        setIsSaving(false);
        const timeStr = new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
        if (done.length > 0) {
            setSavedMsg(`${done.join('・')}に保存しました (${timeStr})`);
        }
        if (errors.length > 0) {
            alert(`${errors.join('・')}への保存に失敗しました`);
        }
    };

    const dishOptions = hasFrozen
        ? Array.from({ length: maxDishes }, (_, i) => i + 1)
        : [];

    const panel = (
        <div style={{
            border: `1px solid ${THEME_BORDER}`,
            borderRadius: 8,
            marginBottom: 12,
            padding: '10px 12px',
            background: '#fff'
        }}>
            <div style={{ fontWeight: 'bold', color: THEME_COLOR, fontSize: '0.9rem', marginBottom: 8 }}>
                🧫 播種枚数の計算（ヒト滑膜由来 MSC）
            </div>
            <label style={{ display: 'block', fontSize: '0.82rem', color: '#444', marginBottom: 4 }}>
                凍結細胞数（1 mL バイアル）
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="1"
                    value={frozenInput}
                    onChange={e => { setFrozenInput(e.target.value); setSavedMsg(null); }}
                    placeholder="例: 47"
                    style={{ width: 96, padding: '6px 8px', fontSize: '1rem', border: '1px solid #bbb', borderRadius: 6 }}
                />
                <span style={{ fontSize: '0.9rem' }}>×10<sup>4</sup> cells</span>
            </div>
            <div style={{ fontSize: '0.76rem', color: '#666', marginBottom: 8 }}>
                目安: φ60mm シャーレ 1 枚あたり {MIN_CELLS_PER_DISH_1E4} ×10<sup>4</sup> 個（10 万個）以上
            </div>

            {hasFrozen && (
                <>
                    <div style={{ fontSize: '0.82rem', color: '#444', marginBottom: 4 }}>
                        播種枚数を選ぶ（10 万個/枚 以上になる枚数まで表示）
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 8 }}>
                        {dishOptions.map(n => {
                            const per = frozen1e4 / n;
                            const active = n === dishes;
                            return (
                                <button
                                    key={n}
                                    type="button"
                                    onClick={() => { setSelectedDishes(n); setSavedMsg(null); }}
                                    style={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        padding: '6px 10px',
                                        borderRadius: 6,
                                        border: `1px solid ${active ? THEME_COLOR : '#ddd'}`,
                                        background: active ? THEME_BG : '#fafafa',
                                        color: active ? THEME_COLOR : '#333',
                                        fontWeight: active ? 'bold' : 'normal',
                                        fontSize: '0.88rem',
                                        cursor: 'pointer',
                                        textAlign: 'left'
                                    }}
                                >
                                    <span>{active ? '● ' : '○ '}{n} 枚</span>
                                    <span>{format3(per)} ×10<sup>4</sup> 個/枚</span>
                                </button>
                            );
                        })}
                    </div>
                    {belowMinimum && (
                        <div style={{ background: '#fff3e0', borderLeft: '3px solid #f57c00', color: '#e65100', padding: '6px 8px', fontSize: '0.8rem', marginBottom: 8 }}>
                            ⚠️ 凍結細胞数が 10 万個未満のため、1 枚にすべてまいても目安に届きません。
                        </div>
                    )}
                    <div style={{ fontSize: '0.84rem', color: '#333', marginBottom: 8 }}>
                        ペレットを培養液 <strong>{MEDIUM_PER_DISH_ML * dishes} mL</strong> で懸濁し、
                        <strong>{dishes} 枚</strong>{dishes === 1 ? 'にまく' : `に ${MEDIUM_PER_DISH_ML} mL ずつ`}（1 枚あたり <strong>{format3(cellsPerDish1e4!)} ×10<sup>4</sup> 個</strong>）
                    </div>
                    <input
                        type="text"
                        value={notes}
                        onChange={e => setNotes(e.target.value)}
                        placeholder="メモ（ロット・継代数など）"
                        style={{ width: '100%', boxSizing: 'border-box', padding: '6px 8px', fontSize: '0.88rem', border: '1px solid #bbb', borderRadius: 6, marginBottom: 8 }}
                    />
                    <button
                        type="button"
                        onClick={saveRecord}
                        disabled={isSaving}
                        style={{
                            width: '100%',
                            background: THEME_COLOR,
                            color: '#fff',
                            border: 'none',
                            borderRadius: 6,
                            padding: '8px 12px',
                            fontSize: '0.9rem',
                            fontWeight: 'bold',
                            cursor: isSaving ? 'default' : 'pointer',
                            opacity: isSaving ? 0.6 : 1
                        }}
                    >
                        {isSaving ? '保存中…' : '📝 細胞数を記録'}
                    </button>
                    {savedMsg && (
                        <div style={{ fontSize: '0.78rem', color: '#2e7d32', marginTop: 6 }}>✓ {savedMsg}</div>
                    )}
                    {!isThawFormConfigured && (
                        <div style={{ fontSize: '0.74rem', color: '#888', marginTop: 6 }}>
                            ※ 解凍用 Google フォームは未設定のため、記録一覧（Firestore）にのみ保存されます
                        </div>
                    )}
                </>
            )}
        </div>
    );

    return <ProtocolTimerPage config={config} extraPanel={panel} />;
}

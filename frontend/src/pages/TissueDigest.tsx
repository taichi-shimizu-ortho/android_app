import { useEffect, useMemo, useState } from 'react';
import { addDoc, collection } from 'firebase/firestore';

import ProtocolTimerPage, { type ProtocolTimerConfig } from '../components/ProtocolTimerPage';
import { db, isFirebaseConfigured } from '../firebase';

const PROTOCOL_NAME = '組織コラゲナーゼ処理';
const THEME_COLOR = '#d84315';
const THEME_BG = '#fbe9e7';
const THEME_BORDER = '#ffab91';
const CALC_STORAGE_KEY = 'tissueDigestCalc_v1';

// 2026-12-25 改変プロトコル（消化後 70µm ストレーナー濾過 + φ60mm 全量播種）
const RESUSPEND_PER_SAMPLE_ML = 1.0;
const ADD_MEDIUM_PER_DISH_ML = 4.0;

function formatMl(value: number): string {
    return Number(value.toFixed(2)).toString();
}

function getDay3DateLabel(): string {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return d.toLocaleDateString('ja-JP', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        weekday: 'short',
    });
}

interface SavedDigestCalc {
    sampleCount: number;
    dishesPerSample: number;
    collagenaseMlPerSample: number;
    donorId: string;
    sampleMemo: string;
}

function loadSaved(): SavedDigestCalc {
    try {
        const raw = localStorage.getItem(CALC_STORAGE_KEY);
        if (raw) {
            const p = JSON.parse(raw);
            return {
                sampleCount: typeof p.sampleCount === 'number' && p.sampleCount >= 1 && p.sampleCount <= 8 ? Math.floor(p.sampleCount) : 2,
                dishesPerSample: typeof p.dishesPerSample === 'number' && p.dishesPerSample >= 1 && p.dishesPerSample <= 6 ? Math.floor(p.dishesPerSample) : 2,
                collagenaseMlPerSample: typeof p.collagenaseMlPerSample === 'number' && p.collagenaseMlPerSample >= 1 && p.collagenaseMlPerSample <= 20 ? p.collagenaseMlPerSample : 3,
                donorId: typeof p.donorId === 'string' ? p.donorId : '',
                sampleMemo: typeof p.sampleMemo === 'string' ? p.sampleMemo : '',
            };
        }
    } catch (e) {
        console.warn('Failed to load tissue digest calculator input', e);
    }
    return {
        sampleCount: 2,
        dishesPerSample: 2,
        collagenaseMlPerSample: 3,
        donorId: '',
        sampleMemo: '',
    };
}

function buildConfig(params: {
    sampleCount: number;
    dishesPerSample: number;
    collagenaseMlPerSample: number;
    day3DateLabel: string;
}): ProtocolTimerConfig {
    const { sampleCount, dishesPerSample, collagenaseMlPerSample, day3DateLabel } = params;
    const totalDishes = sampleCount * dishesPerSample;
    const totalCollagenaseMl = sampleCount * collagenaseMlPerSample;
    const suspPerDishUl = Math.round((RESUSPEND_PER_SAMPLE_ML * 1000) / dishesPerSample);
    const finalDishVolMl = Number((ADD_MEDIUM_PER_DISH_ML + suspPerDishUl / 1000).toFixed(2));
    const totalResuspendMl = sampleCount * RESUSPEND_PER_SAMPLE_ML;
    const totalAddMediumMl = totalDishes * ADD_MEDIUM_PER_DISH_ML;
    const totalMediumMl = totalResuspendMl + totalAddMediumMl;

    return {
        protocol_name: PROTOCOL_NAME,
        page_title: '組織コラゲナーゼ処理・初代培養（P0）',
        notification_title: '組織コラゲナーゼ処理 タイマー完了',
        storage_key: 'tissueDigestTimerState_v1',
        recording_key: 'tissueDigestRecording',
        theme_color: THEME_COLOR,
        theme_bg: THEME_BG,
        theme_border: THEME_BORDER,
        prep_title: '📋 準備メモ・改変ポイント（消化後濾過・P0 全量播種）',
        prep_notes: [
            {
                label: '重要改変（SOP P1 整合）',
                text: 'セルストレーナー（70 µm）は必ず「酵素消化の後」に通すこと（旧院内メモの「消化前濾過」から改変済）。未消化組織片を確実に除去しつつ消化効率を確保する。',
                highlight: true,
            },
            {
                label: 'BSL-2・匿名化管理',
                text: 'ヒト由来組織は BSL-2 として白衣・手袋着用で取り扱う。患者個人を特定できる情報は記録せず、匿名化ドナーID で管理する。',
            },
            {
                label: '今回の準備物',
                text: `滅菌ハサミ・ピンセット、PBS（洗浄用）、コラゲナーゼ溶液（0.2% Collagenase type V / 3 mg/mL 等）計 ${formatMl(totalCollagenaseMl)} mL（${formatMl(collagenaseMlPerSample)} mL × ${sampleCount} 検体）、50 mL チューブ ${sampleCount * 2} 本（消化用 ${sampleCount}＋濾過用 ${sampleCount}）、70 µm セルストレーナー ${sampleCount} 個、φ60mm シャーレ計 ${totalDishes} 枚（各 ${dishesPerSample} 枚）、完全培地 計 ${formatMl(totalMediumMl)} mL（再懸濁 ${formatMl(totalResuspendMl)} mL ＋ 播種追加 ${formatMl(totalAddMediumMl)} mL）。`,
            },
            {
                label: '初回培地交換の予定',
                text: `Day 3（目安：${day3DateLabel}）に初回培地交換を実施。以降 2〜3 日に 1 回交換（φ60mm は 4 mL 程度）、Day 7〜14・70〜80% コンフルエント到達で P1 へ継代。`,
            },
        ],
        days: [
            {
                day: 1,
                title: 'Day 0：消化・P0 播種',
                steps: [
                    {
                        num: 1,
                        name: '組織受領・秤量・PBS 洗浄・細切',
                        time_seconds: 0,
                        reagent: `PBS 3回洗浄 / 組織 ${sampleCount} 検体`,
                        protocol_tag: '前処理',
                        description: `採取組織（例：Paralabrum・Cotyloid fossa 等 ${sampleCount} 検体）の重量を記録（推奨）。PBS で 3 回洗浄して血液成分を除去し、滅菌ハサミで 2〜3 mm 角程度に細かく細切する。`,
                    },
                    {
                        num: 2,
                        name: 'コラゲナーゼ消化（37℃・2時間）',
                        time_seconds: 120 * 60,
                        temp: '37℃（振盪推奨）',
                        reagent: `コラゲナーゼ ${formatMl(collagenaseMlPerSample)} mL × ${sampleCount} 検体（計 ${formatMl(totalCollagenaseMl)} mL）`,
                        adjustable: true,
                        protocol_tag: '酵素消化',
                        description: `細切した組織を 50 mL チューブへ移し、コラゲナーゼ溶液を検体ごとに ${formatMl(collagenaseMlPerSample)} mL ずつ加えて懸濁する。37℃（振盪下推奨）で 2 時間消化する（※リベラーゼ使用時は 3 時間に調整）。`,
                    },
                    {
                        num: 3,
                        name: '消化後セルストレーナー濾過（70 µm）',
                        time_seconds: 0,
                        reagent: `70 µm セルストレーナー × ${sampleCount} 個 / 新しい 50 mL チューブ`,
                        protocol_tag: '濾過',
                        description: '【SOP 整合・改変手順】酵素消化「後」の懸濁液を 70 µm セルストレーナーへ通して新しい 50 mL チューブへ濾過し、未消化の組織片・デブリを除去する。',
                    },
                    {
                        num: 4,
                        name: '遠心分離・上清吸引',
                        time_seconds: 5 * 60,
                        reagent: '300 × g / 5 min',
                        adjustable: true,
                        protocol_tag: '遠心',
                        description: '濾過液を 300 × g で 5 分間遠心し、細胞ペレットを崩さないよう上清（酵素液）を吸引除去する。',
                    },
                    {
                        num: 5,
                        name: `再懸濁・P0 全量播種（計 ${totalDishes} 枚）`,
                        time_seconds: 0,
                        reagent: `再懸濁 ${formatMl(RESUSPEND_PER_SAMPLE_ML)} mL/検体 → φ60mm ${dishesPerSample} 枚/検体（${suspPerDishUl} µL ＋ 培地 4.0 mL）`,
                        protocol_tag: 'P0 播種',
                        description: `各検体のペレットを完全培地 ${formatMl(RESUSPEND_PER_SAMPLE_ML)} mL に再懸濁する（カウント省略・全量播種）。φ60mm シャーレ ${dishesPerSample} 枚/検体（計 ${totalDishes} 枚）へ細胞懸濁液を ${suspPerDishUl} µL ずつ分注し、各シャーレに完全培地 ${formatMl(ADD_MEDIUM_PER_DISH_ML)} mL を追加する（最終液量 ${formatMl(finalDishVolMl)} mL / dish）。`,
                    },
                    {
                        num: 6,
                        name: '均等分散・P0 培養開始',
                        time_seconds: 0,
                        temp: '37℃ / 5% CO₂',
                        reagent: `φ60mm × ${totalDishes} 枚（各 ${formatMl(finalDishVolMl)} mL）`,
                        protocol_tag: '培養開始',
                        description: `全シャーレに匿名化ドナーID・部位・P0・日付を記入し、作業台につけたまま縦横に軽くゆすって細胞を均等分散させる。37℃・5% CO₂ インキュベーターへ入れて初代培養を開始する（初回培地交換予定：${day3DateLabel}）。`,
                    },
                ],
            },
            {
                day: 2,
                title: 'Day 3〜14：培養管理',
                steps: [
                    {
                        num: 1,
                        name: `Day 3：初回培地交換（目安 ${day3DateLabel}）`,
                        time_seconds: 0,
                        temp: '37℃ 加温培地',
                        reagent: `完全培地 4 mL / dish（計 ${totalDishes * 4} mL）`,
                        protocol_tag: 'Day 3',
                        description: '非接着細胞・血球成分を除去するため、播種 3 日目に初回培地交換を行う。位相差顕微鏡で紡錘形の接着 MSC コロニー形成を確認する。',
                    },
                    {
                        num: 2,
                        name: '定期培地交換（2〜3 日ごと）',
                        time_seconds: 0,
                        temp: '37℃ 加温培地',
                        reagent: `完全培地 4 mL / dish（計 ${totalDishes * 4} mL）`,
                        protocol_tag: '維持培養',
                        description: '以降、2〜3 日に 1 回の頻度で完全培地（φ60mm で 4 mL 程度）を交換しながら増殖を観察する。',
                    },
                    {
                        num: 3,
                        name: 'P1 へ継代（Day 7〜14 目安）',
                        time_seconds: 0,
                        protocol_tag: '継代移行',
                        description: '位相差顕微鏡下で 70〜80% コンフルエントに到達したら、P1 へ継代する。',
                        app_link: '/msc/',
                        app_link_label: '継代プロトコル (Protocol) を開く',
                    },
                ],
            },
        ],
    };
}

export default function TissueDigest() {
    const initial = useMemo(() => loadSaved(), []);
    const [sampleCount, setSampleCount] = useState<number>(initial.sampleCount);
    const [dishesPerSample, setDishesPerSample] = useState<number>(initial.dishesPerSample);
    const [collagenaseMlPerSample, setCollagenaseMlPerSample] = useState<number>(initial.collagenaseMlPerSample);
    const [donorId, setDonorId] = useState<string>(initial.donorId);
    const [sampleMemo, setSampleMemo] = useState<string>(initial.sampleMemo);
    const [isSaving, setIsSaving] = useState<boolean>(false);
    const [savedMsg, setSavedMsg] = useState<string | null>(null);

    const day3DateLabel = useMemo(() => getDay3DateLabel(), []);

    useEffect(() => {
        try {
            localStorage.setItem(CALC_STORAGE_KEY, JSON.stringify({
                sampleCount,
                dishesPerSample,
                collagenaseMlPerSample,
                donorId,
                sampleMemo,
            }));
        } catch (e) {
            console.warn('Failed to save tissue digest calculator input', e);
        }
    }, [sampleCount, dishesPerSample, collagenaseMlPerSample, donorId, sampleMemo]);

    const totalDishes = sampleCount * dishesPerSample;
    const totalCollagenaseMl = sampleCount * collagenaseMlPerSample;
    const suspPerDishUl = Math.round((RESUSPEND_PER_SAMPLE_ML * 1000) / dishesPerSample);
    const finalDishVolMl = Number((ADD_MEDIUM_PER_DISH_ML + suspPerDishUl / 1000).toFixed(2));
    const totalMediumMl = sampleCount * RESUSPEND_PER_SAMPLE_ML + totalDishes * ADD_MEDIUM_PER_DISH_ML;

    const config = useMemo(
        () => buildConfig({
            sampleCount,
            dishesPerSample,
            collagenaseMlPerSample,
            day3DateLabel,
        }),
        [sampleCount, dishesPerSample, collagenaseMlPerSample, day3DateLabel]
    );

    const saveRecord = async () => {
        if (!isFirebaseConfigured) {
            alert('Firebase が設定されていないため記録できません');
            return;
        }
        setIsSaving(true);
        setSavedMsg(null);
        const now = new Date().toISOString();
        const parts = [
            donorId.trim() ? `ドナーID: ${donorId.trim()}` : null,
            `${sampleCount}検体 × コラゲナーゼ ${formatMl(collagenaseMlPerSample)}mL (37℃ 2h → 消化後70µm濾過 → 300g 5分)`,
            `P0全量播種: φ60mm 計${totalDishes}枚 (各${dishesPerSample}枚・懸濁液${suspPerDishUl}µL＋培地4mL＝${formatMl(finalDishVolMl)}mL)`,
            `初回培地交換予定: ${day3DateLabel}`,
            sampleMemo.trim() ? `部位/重量/メモ: ${sampleMemo.trim()}` : null,
        ].filter(Boolean);

        try {
            await addDoc(collection(db, 'timer_logs'), {
                created_at: now,
                protocol_name: PROTOCOL_NAME,
                day_number: 1,
                step_number: 5,
                step_name: `組織消化・P0 播種（${sampleCount}検体 / ${totalDishes}枚）`,
                started_at: now,
                completed_at: now,
                notes: parts.join(' / '),
            });
            const timeStr = new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
            setSavedMsg(`記録一覧に保存しました (${timeStr})`);
        } catch (e) {
            console.error('Failed to log tissue digest record to Firestore', e);
            alert('記録一覧への保存に失敗しました');
        } finally {
            setIsSaving(false);
        }
    };

    const panel = (
        <div style={{
            border: `1px solid ${THEME_BORDER}`,
            borderRadius: 8,
            marginBottom: 12,
            padding: '10px 12px',
            background: '#fff',
        }}>
            <div style={{ fontWeight: 'bold', color: THEME_COLOR, fontSize: '0.9rem', marginBottom: 8 }}>
                🧫 検体数・コラゲナーゼ・P0 播種割り付け
            </div>

            <div style={{ display: 'flex', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 125px' }}>
                    <label style={{ display: 'block', fontSize: '0.78rem', color: '#444', marginBottom: 4 }}>
                        採取検体数（部位数）
                    </label>
                    <div style={{ display: 'flex', gap: 4 }}>
                        {[1, 2, 3, 4].map(n => (
                            <button
                                key={n}
                                type="button"
                                onClick={() => { setSampleCount(n); setSavedMsg(null); }}
                                style={{
                                    flex: 1,
                                    padding: '5px 2px',
                                    borderRadius: 6,
                                    border: `1px solid ${sampleCount === n ? THEME_COLOR : '#ccc'}`,
                                    background: sampleCount === n ? THEME_BG : '#fafafa',
                                    color: sampleCount === n ? THEME_COLOR : '#333',
                                    fontWeight: sampleCount === n ? 'bold' : 'normal',
                                    fontSize: '0.82rem',
                                    cursor: 'pointer',
                                }}
                            >
                                {n}
                            </button>
                        ))}
                    </div>
                </div>

                <div style={{ flex: '1 1 135px' }}>
                    <label style={{ display: 'block', fontSize: '0.78rem', color: '#444', marginBottom: 4 }}>
                        1 検体あたり播種枚数（φ60mm）
                    </label>
                    <div style={{ display: 'flex', gap: 4 }}>
                        {[1, 2, 3, 4].map(n => (
                            <button
                                key={n}
                                type="button"
                                onClick={() => { setDishesPerSample(n); setSavedMsg(null); }}
                                style={{
                                    flex: 1,
                                    padding: '5px 2px',
                                    borderRadius: 6,
                                    border: `1px solid ${dishesPerSample === n ? THEME_COLOR : '#ccc'}`,
                                    background: dishesPerSample === n ? THEME_BG : '#fafafa',
                                    color: dishesPerSample === n ? THEME_COLOR : '#333',
                                    fontWeight: dishesPerSample === n ? 'bold' : 'normal',
                                    fontSize: '0.82rem',
                                    cursor: 'pointer',
                                }}
                            >
                                {n}枚
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            <div style={{ marginBottom: 8 }}>
                <label style={{ display: 'block', fontSize: '0.78rem', color: '#444', marginBottom: 4 }}>
                    コラゲナーゼ液量（1 検体あたり・50 mL チューブ）
                </label>
                <div style={{ display: 'flex', gap: 4 }}>
                    {[3, 5, 10].map(ml => (
                        <button
                            key={ml}
                            type="button"
                            onClick={() => { setCollagenaseMlPerSample(ml); setSavedMsg(null); }}
                            style={{
                                flex: 1,
                                padding: '5px 6px',
                                borderRadius: 6,
                                border: `1px solid ${collagenaseMlPerSample === ml ? THEME_COLOR : '#ccc'}`,
                                background: collagenaseMlPerSample === ml ? THEME_BG : '#fafafa',
                                color: collagenaseMlPerSample === ml ? THEME_COLOR : '#333',
                                fontWeight: collagenaseMlPerSample === ml ? 'bold' : 'normal',
                                fontSize: '0.82rem',
                                cursor: 'pointer',
                            }}
                        >
                            {ml} mL{ml === 3 ? '（標準）' : ''}
                        </button>
                    ))}
                </div>
            </div>

            <div style={{
                background: '#f8f9fa',
                borderRadius: 6,
                padding: '8px 10px',
                fontSize: '0.8rem',
                color: '#333',
                lineHeight: 1.65,
                marginBottom: 8,
            }}>
                <div style={{ color: THEME_COLOR, fontWeight: 'bold' }}>
                    ① 消化：コラゲナーゼ 計 <strong>{formatMl(totalCollagenaseMl)} mL</strong>（{formatMl(collagenaseMlPerSample)} mL × {sampleCount} 検体・37℃ 2時間）
                </div>
                <div>
                    ② 濾過・遠心：<strong>消化後</strong>に 70 µm ストレーナー {sampleCount} 個で濾過 → 300 g・5分
                </div>
                <div style={{ color: THEME_COLOR, fontWeight: 'bold' }}>
                    ③ P0 全量播種：1.0 mL 再懸濁 → φ60mm 計 <strong>{totalDishes} 枚</strong>（各 <strong>{suspPerDishUl} µL</strong> ＋ 培地 4.0 mL ＝ <strong>{formatMl(finalDishVolMl)} mL/dish</strong>）
                </div>
                <div>
                    ④ 必要完全培地総量：<strong>{formatMl(totalMediumMl)} mL</strong> ／ 初回培地交換（Day 3）：<strong>{day3DateLabel}</strong>
                </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
                <input
                    type="text"
                    value={donorId}
                    onChange={e => setDonorId(e.target.value)}
                    placeholder="匿名化ドナーID（例: Donor 03 ※個人情報不可）"
                    style={{ width: '100%', boxSizing: 'border-box', padding: '6px 8px', fontSize: '0.84rem', border: '1px solid #bbb', borderRadius: 6 }}
                />
                <input
                    type="text"
                    value={sampleMemo}
                    onChange={e => setSampleMemo(e.target.value)}
                    placeholder="採取部位・組織重量・ロット（例: Para 0.6g, Fossa 0.4g）"
                    style={{ width: '100%', boxSizing: 'border-box', padding: '6px 8px', fontSize: '0.84rem', border: '1px solid #bbb', borderRadius: 6 }}
                />
            </div>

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
                    fontSize: '0.88rem',
                    fontWeight: 'bold',
                    cursor: isSaving ? 'default' : 'pointer',
                    opacity: isSaving ? 0.6 : 1,
                }}
            >
                {isSaving ? '保存中…' : '📝 消化・P0 播種を記録'}
            </button>
            {savedMsg && (
                <div style={{ fontSize: '0.78rem', color: '#2e7d32', marginTop: 6 }}>✓ {savedMsg}</div>
            )}
        </div>
    );

    return <ProtocolTimerPage config={config} extraPanel={panel} />;
}

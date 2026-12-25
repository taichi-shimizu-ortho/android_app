import { useEffect, useMemo, useState } from 'react';
import { addDoc, collection } from 'firebase/firestore';

import ProtocolTimerPage, { type ProtocolTimerConfig } from '../components/ProtocolTimerPage';
import { db, isFirebaseConfigured } from '../firebase';

const PROTOCOL_NAME = '軟骨ペレット';
const THEME_COLOR = '#3949ab';
const THEME_BG = '#e8eaf6';
const THEME_BORDER = '#c5cae9';

// Murata et al., AJSM 2018 (DOI: 10.1177/0363546518794664):
// P3 滑膜由来 MSC 250,000 cells (= 25 × 10^4 cells) / ペレット (15 mL ポリプロピレンチューブ)
const CELLS_PER_PELLET_1E4 = 25;
const DEFAULT_PELLETS = 4;
const MEDIUM_OPTIONS_ML = [0.5, 1.0] as const;
const CALC_STORAGE_KEY = 'chondroPelletCalc';

function format3(value: number): string {
    return value.toPrecision(3);
}

function formatMl(value: number): string {
    return Number(value.toFixed(2)).toString();
}

interface SavedCalc {
    pellets: number;
    totalCells: string;
    mediumPerPelletMl: number;
}

function loadCalc(): SavedCalc {
    try {
        const saved = localStorage.getItem(CALC_STORAGE_KEY);
        if (saved) {
            const parsed = JSON.parse(saved);
            const pellets = typeof parsed.pellets === 'number' && parsed.pellets >= 1 && parsed.pellets <= 96
                ? Math.floor(parsed.pellets)
                : DEFAULT_PELLETS;
            const totalCells = typeof parsed.totalCells === 'string' ? parsed.totalCells : '';
            const mediumPerPelletMl = parsed.mediumPerPelletMl === 1.0 ? 1.0 : 0.5;
            return { pellets, totalCells, mediumPerPelletMl };
        }
    } catch (e) {
        console.warn('Failed to load chondro pellet calculator input', e);
    }
    return { pellets: DEFAULT_PELLETS, totalCells: '', mediumPerPelletMl: 0.5 };
}

function buildConfig(
    pellets: number,
    mediumPerPelletMl: number,
    totalResuspendMl: number | null
): ProtocolTimerConfig {
    const requiredCells1e4 = pellets * CELLS_PER_PELLET_1E4;
    const totalMediumMl = pellets * mediumPerPelletMl;
    const targetConc1e4 = CELLS_PER_PELLET_1E4 / mediumPerPelletMl; // ×10^4 cells/mL
    const resuspendMlText = totalResuspendMl !== null
        ? `${format3(totalResuspendMl)} mL（回収細胞全量を懸濁）`
        : `${formatMl(totalMediumMl)} mL`;
    const resuspendStepDesc = totalResuspendMl !== null
        ? `回収した細胞ペレット全量を軟骨分化培地 ${format3(totalResuspendMl)} mL で均一に懸濁する（目標濃度: ${format3(targetConc1e4)} × 10^4 cells/mL）。このうち ${formatMl(mediumPerPelletMl)} mL ずつ ${pellets} 本に分注する。`
        : `必要細胞数（${format3(requiredCells1e4)} × 10^4 個）を軟骨分化培地 ${formatMl(totalMediumMl)} mL で均一に懸濁する（目標濃度: ${format3(targetConc1e4)} × 10^4 cells/mL）。`;

    return {
        protocol_name: PROTOCOL_NAME,
        page_title: '軟骨ペレット作成（Chondrogenesis）',
        notification_title: '軟骨ペレット タイマー完了',
        storage_key: 'chondroPelletTimerState',
        recording_key: 'chondroPelletRecording',
        theme_color: THEME_COLOR,
        theme_bg: THEME_BG,
        theme_border: THEME_BORDER,
        prep_title: '📋 論文条件・準備メモ（Murata et al., AJSM 2018）',
        prep_notes: [
            {
                label: '準拠プロトコル',
                text: 'Murata et al., Am J Sports Med 2018 (DOI: 10.1177/0363546518794664) — In Vitro Chondrogenesis With Pellet Culture Assay（滑膜由来 MSC）。',
                highlight: true
            },
            {
                label: '基本条件',
                text: `Passage 3（P3）細胞 25 × 10^4 個（250,000 cells）/ 本を 15 mL ポリプロピレンチューブ（BD）に入れ、450 g・10 分間遠心してペレット形成。2〜3 日ごとに培地交換しながら 21 日間培養（37℃, 5% CO2）。`
            },
            {
                label: '今回の準備物',
                text: `15 mL ポリプロピレンチューブ ${pellets} 本、P3 細胞 計 ${format3(requiredCells1e4)} × 10^4 個、軟骨分化培地 1回あたり ${formatMl(totalMediumMl)} mL（${formatMl(mediumPerPelletMl)} mL × ${pellets} 本 ＋ 予備分）、遠心機（450 g 設定）。`
            },
            {
                label: 'ITS+ Premix についての補足',
                text: '論文には「50 mg/mL ITS+ Premix (Becton Dickinson)」と記載されていますが、市販 BD/Corning ITS+ Premix は 100× ストック（終濃度 1× = 1% v/v 添加）として供給されます。ご使用製品の添付文書もあわせてご確認ください。'
            }
        ],
        days: [
            {
                day: 1,
                title: 'Day 0：ペレット作製',
                steps: [
                    {
                        num: 1,
                        name: '試薬・チューブの準備',
                        time_seconds: 0,
                        temp: '37℃ 加温',
                        reagent: `軟骨分化培地 ${formatMl(totalMediumMl)} mL＋予備 / 15 mL チューブ ${pellets} 本`,
                        description: `15 mL ポリプロピレンチューブ（BD 等）を ${pellets} 本準備してラベルを貼る。軟骨分化培地を調製し、37℃ に温めておく。`
                    },
                    {
                        num: 2,
                        name: 'P3 細胞の回収・細胞数カウント',
                        time_seconds: 0,
                        reagent: `P3 細胞 計 ${format3(requiredCells1e4)} × 10^4 個`,
                        description: `Passage 3（P3）の滑膜由来 MSC を剥離・回収し、生細胞数をカウントする。必要総細胞数：${format3(requiredCells1e4)} × 10^4 個（25 × 10^4 個 × ${pellets} 本）。`
                    },
                    {
                        num: 3,
                        name: '遠心分離・増殖培地の除去',
                        time_seconds: 5 * 60,
                        temp: '室温',
                        reagent: '300 g / 5 min',
                        adjustable: true,
                        description: '回収した細胞懸濁液を 300 g で 5 分間遠心し、上清（FBS 含有 α-MEM）を完全に吸引除去する。軟骨分化培地は無血清のため、増殖培地を持ち込まないよう注意する。'
                    },
                    {
                        num: 4,
                        name: '軟骨分化培地へ再懸濁',
                        time_seconds: 0,
                        reagent: `軟骨分化培地 ${resuspendMlText}`,
                        description: resuspendStepDesc
                    },
                    {
                        num: 5,
                        name: `15 mL チューブ ${pellets} 本へ分注`,
                        time_seconds: 0,
                        reagent: `${formatMl(mediumPerPelletMl)} mL / 本（25 × 10^4 個）`,
                        description: `15 mL ポリプロピレンチューブ ${pellets} 本に、細胞懸濁液を ${formatMl(mediumPerPelletMl)} mL（250,000 cells）ずつ分注する。分注中は細胞が沈殿しないよう適宜穏やかに混和する。`
                    },
                    {
                        num: 6,
                        name: '遠心分離（ペレット形成）',
                        time_seconds: 10 * 60,
                        temp: '室温',
                        reagent: '450 g / 10 min',
                        adjustable: true,
                        description: '450 g で 10 分間遠心し、チューブ底に細胞ペレットを形成する（論文準拠）。遠心後はペレットを崩さないよう静かに取り出す。'
                    },
                    {
                        num: 7,
                        name: 'インキュベート開始（Day 0）',
                        time_seconds: 0,
                        temp: '37℃ / 5% CO₂',
                        description: '通気を確保するため 15 mL チューブのキャップを少し緩め（半回転〜1回転ほど）、チューブラックに立てたまま 37℃・5% CO₂ インキュベーターで静置培養を開始する。'
                    }
                ]
            },
            {
                day: 2,
                title: 'Day 2〜21：培地交換',
                steps: [
                    {
                        num: 1,
                        name: '新鮮な軟骨分化培地の調製・加温',
                        time_seconds: 0,
                        temp: '37℃ 加温',
                        reagent: `軟骨分化培地 ${formatMl(totalMediumMl)} mL＋予備`,
                        description: '2〜3 日ごとに培地交換を行う（計 21 日間）。BMP-2、TGF-β3、Ascorbate-2-phosphate は失活しやすいため用時添加を推奨。'
                    },
                    {
                        num: 2,
                        name: 'チューブ取り出し・ペレット確認',
                        time_seconds: 0,
                        description: 'インキュベーターからチューブを静かに取り出し、底に沈んだ白色の球状ペレットを目視確認する。'
                    },
                    {
                        num: 3,
                        name: '旧培地の静かな吸引・除去',
                        time_seconds: 0,
                        reagent: 'マイクロピペット推奨',
                        description: 'ペレットを吸い込まないようチューブをわずかに傾け、壁面に沿ってピペットで旧培地を静かに除去する（アスピレーターはペレット吸引の危険があるため避ける）。'
                    },
                    {
                        num: 4,
                        name: '新鮮な軟骨分化培地の添加',
                        time_seconds: 0,
                        reagent: `${formatMl(mediumPerPelletMl)} mL / 本（計 ${formatMl(totalMediumMl)} mL）`,
                        description: `ペレットに直接当てないようチューブ壁面に沿って、新鮮な軟骨分化培地を ${formatMl(mediumPerPelletMl)} mL ずつ静かに加える。`
                    },
                    {
                        num: 5,
                        name: 'ペレット剥離確認・培養継続',
                        time_seconds: 0,
                        temp: '37℃ / 5% CO₂',
                        description: 'ペレットが底に貼り付いていれば軽く指でタッピングして浮かせ、キャップを少し緩めて 37℃・5% CO₂ へ戻す。Day 21 まで 2〜3 日ごとに繰り返す。'
                    }
                ]
            },
            {
                day: 3,
                title: '軟骨分化培地レシピ',
                steps: [
                    {
                        num: 1,
                        name: '基本培地：High-glucose DMEM',
                        time_seconds: 0,
                        reagent: 'High-glucose DMEM (Invitrogen 等)',
                        description: '無血清（FBS 不含）の High-glucose DMEM をベースに使用する。'
                    },
                    {
                        num: 2,
                        name: 'BMP-2 添加',
                        time_seconds: 0,
                        reagent: '終濃度 500 ng/mL',
                        description: '例：100 μg/mL ストックの場合、培地 10 mL あたり 50 μL（1:200 希釈）。用時添加を推奨。'
                    },
                    {
                        num: 3,
                        name: 'TGF-β3 添加',
                        time_seconds: 0,
                        reagent: '終濃度 10 ng/mL (R&D Systems)',
                        description: '例：10 μg/mL ストックの場合、培地 10 mL あたり 10 μL（1:1000 希釈）。用時添加を推奨。'
                    },
                    {
                        num: 4,
                        name: 'Dexamethasone 添加',
                        time_seconds: 0,
                        reagent: '終濃度 10⁻⁷ M (100 nM, Sigma-Aldrich)',
                        description: '例：10 μM 中間ストックの場合、培地 10 mL あたり 100 μL（1:100 希釈）。'
                    },
                    {
                        num: 5,
                        name: 'Ascorbate-2-phosphate 添加',
                        time_seconds: 0,
                        reagent: '終濃度 50 μg/mL',
                        description: '例：50 mg/mL ストックの場合、培地 10 mL あたり 10 μL（1:1000 希釈）。遮光・用時添加を推奨。'
                    },
                    {
                        num: 6,
                        name: 'Proline 添加',
                        time_seconds: 0,
                        reagent: '終濃度 40 μg/mL',
                        description: 'L-Proline。例：40 mg/mL ストックの場合、培地 10 mL あたり 10 μL（1:1000 希釈）。'
                    },
                    {
                        num: 7,
                        name: 'Pyruvate 添加',
                        time_seconds: 0,
                        reagent: '終濃度 100 μg/mL',
                        description: 'Sodium pyruvate。市販 100 mM（約 11 mg/mL）液の場合、終濃度 100 μg/mL ≒ 0.91 mM（培地 10 mL あたり約 91 μL）。使用試薬の表示濃度を確認すること。'
                    },
                    {
                        num: 8,
                        name: 'ITS+ Premix 添加・混和',
                        time_seconds: 0,
                        reagent: '50 mg/mL (BD) ※100× 製品 1% 添加',
                        description: '論文記載：50 mg/mL ITS+ Premix (Becton Dickinson)。市販 100× ストックは培地 10 mL あたり 100 μL（1% v/v = 1×）添加するのが標準。よく混和する。'
                    }
                ]
            },
            {
                day: 4,
                title: 'Day 21：回収・組織評価',
                steps: [
                    {
                        num: 1,
                        name: 'ペレット回収・サイズ/湿重量計測',
                        time_seconds: 0,
                        optional: true,
                        description: '21 日間の分化培養完了後、ペレットを回収し、必要に応じて直径測定・湿重量計測・マクロ撮影を行う。'
                    },
                    {
                        num: 2,
                        name: 'PBS 洗浄・固定',
                        time_seconds: 0,
                        reagent: 'PBS / 4% PFA',
                        description: 'PBS で軽く洗浄した後、4% パラホルムアルデヒド（PFA）で固定する。'
                    },
                    {
                        num: 3,
                        name: '脱水・パラフィン包埋',
                        time_seconds: 0,
                        reagent: 'アルコール系列 → キシレン → パラフィン',
                        description: '段階的エタノール脱水・透徹後、パラフィン包埋する。ペレットは小さいため紛失に注意する。'
                    },
                    {
                        num: 4,
                        name: '4 μm 薄切切片作製',
                        time_seconds: 0,
                        reagent: 'ミクロトーム (4 μm)',
                        description: 'ミクロトームを用いて厚さ 4 μm のパラフィン切片を作製する（論文準拠）。'
                    },
                    {
                        num: 5,
                        name: '染色・顕微鏡評価',
                        time_seconds: 0,
                        reagent: 'H&E / トルイジンブルー / サフラニンO',
                        description: 'H&E、トルイジンブルー（Toluidine blue）、サフラニンO（Safranin O）染色を行い、軟骨分化・基質産生を鏡検で評価する。'
                    }
                ]
            }
        ]
    };
}

export default function ChondroPellet() {
    const initial = useMemo(() => loadCalc(), []);
    const [pellets, setPellets] = useState<number>(initial.pellets);
    const [totalCellsInput, setTotalCellsInput] = useState<string>(initial.totalCells);
    const [mediumPerPelletMl, setMediumPerPelletMl] = useState<number>(initial.mediumPerPelletMl);
    const [notes, setNotes] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const [savedMsg, setSavedMsg] = useState<string | null>(null);

    const totalCells1e4 = parseFloat(totalCellsInput);
    const hasTotalCells = Number.isFinite(totalCells1e4) && totalCells1e4 > 0;
    const maxPellets = hasTotalCells ? Math.floor(totalCells1e4 / CELLS_PER_PELLET_1E4) : null;
    const requiredCells1e4 = pellets * CELLS_PER_PELLET_1E4;
    const insufficientCells = hasTotalCells && totalCells1e4 < requiredCells1e4;
    const totalMediumMl = pellets * mediumPerPelletMl;
    const totalResuspendMl = hasTotalCells && !insufficientCells
        ? (totalCells1e4 / CELLS_PER_PELLET_1E4) * mediumPerPelletMl
        : null;
    // 21日間・2〜3日ごと（初回＋交換8回 = 計9回目安）の総培地量
    const total21DaysMl = totalMediumMl * 9;

    useEffect(() => {
        try {
            localStorage.setItem(CALC_STORAGE_KEY, JSON.stringify({
                pellets,
                totalCells: totalCellsInput,
                mediumPerPelletMl
            }));
        } catch (e) {
            console.warn('Failed to save chondro pellet calculator input', e);
        }
    }, [pellets, totalCellsInput, mediumPerPelletMl]);

    const config = useMemo(
        () => buildConfig(pellets, mediumPerPelletMl, totalResuspendMl),
        [pellets, mediumPerPelletMl, totalResuspendMl]
    );

    const updatePellets = (next: number) => {
        const clamped = Math.max(1, Math.min(96, Math.floor(next)));
        setPellets(clamped);
        setSavedMsg(null);
    };

    const saveRecord = async () => {
        if (!isFirebaseConfigured) {
            alert('Firebase が設定されていないため記録できません');
            return;
        }
        setIsSaving(true);
        const cellsPart = hasTotalCells
            ? `回収細胞数 ${format3(totalCells1e4)} ×10^4 cells → `
            : '';
        const summary = `${cellsPart}ペレット ${pellets} 本（25 ×10^4 cells/本、計 ${format3(requiredCells1e4)} ×10^4 cells、培地 ${formatMl(mediumPerPelletMl)} mL/本）`;

        try {
            const now = new Date().toISOString();
            await addDoc(collection(db, 'timer_logs'), {
                created_at: now,
                protocol_name: PROTOCOL_NAME,
                day_number: 1,
                step_number: 6,
                step_name: '軟骨ペレット作製記録',
                started_at: now,
                completed_at: now,
                notes: notes ? `${summary} / ${notes}` : summary
            });
            const timeStr = new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
            setSavedMsg(`記録一覧に保存しました (${timeStr})`);
        } catch (e) {
            console.error('Failed to log chondro pellet record to Firestore', e);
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
            background: '#fff'
        }}>
            <div style={{ fontWeight: 'bold', color: THEME_COLOR, fontSize: '0.9rem', marginBottom: 8 }}>
                🦴 ペレット本数・細胞数・培地量の計算
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 8 }}>
                <div style={{ flex: '1 1 140px' }}>
                    <label style={{ display: 'block', fontSize: '0.8rem', color: '#444', marginBottom: 4 }}>
                        作製ペレット本数
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <button
                            type="button"
                            onClick={() => updatePellets(pellets - 1)}
                            disabled={pellets <= 1}
                            style={{ width: 32, height: 34, borderRadius: 6, border: '1px solid #bbb', background: '#f5f5f5', fontSize: '1rem', fontWeight: 'bold', cursor: 'pointer' }}
                        >
                            −
                        </button>
                        <input
                            type="number"
                            inputMode="numeric"
                            min="1"
                            max="96"
                            value={pellets}
                            onChange={e => {
                                const v = parseInt(e.target.value, 10);
                                if (Number.isFinite(v) && v >= 1) updatePellets(v);
                            }}
                            style={{ width: 56, padding: '6px 6px', fontSize: '1rem', textAlign: 'center', border: '1px solid #bbb', borderRadius: 6 }}
                        />
                        <button
                            type="button"
                            onClick={() => updatePellets(pellets + 1)}
                            style={{ width: 32, height: 34, borderRadius: 6, border: '1px solid #bbb', background: '#f5f5f5', fontSize: '1rem', fontWeight: 'bold', cursor: 'pointer' }}
                        >
                            ＋
                        </button>
                        <span style={{ fontSize: '0.88rem' }}>本</span>
                    </div>
                </div>

                <div style={{ flex: '1 1 130px' }}>
                    <label style={{ display: 'block', fontSize: '0.8rem', color: '#444', marginBottom: 4 }}>
                        1 本あたり培地量
                    </label>
                    <div style={{ display: 'flex', gap: 6 }}>
                        {MEDIUM_OPTIONS_ML.map(ml => {
                            const active = mediumPerPelletMl === ml;
                            return (
                                <button
                                    key={ml}
                                    type="button"
                                    onClick={() => { setMediumPerPelletMl(ml); setSavedMsg(null); }}
                                    style={{
                                        flex: 1,
                                        padding: '6px 8px',
                                        borderRadius: 6,
                                        border: `1px solid ${active ? THEME_COLOR : '#ccc'}`,
                                        background: active ? THEME_BG : '#fafafa',
                                        color: active ? THEME_COLOR : '#333',
                                        fontWeight: active ? 'bold' : 'normal',
                                        fontSize: '0.86rem',
                                        cursor: 'pointer'
                                    }}
                                >
                                    {formatMl(ml)} mL
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>

            <div style={{ marginBottom: 8 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#444', marginBottom: 4 }}>
                    回収した P3 総細胞数（任意・最大本数と懸濁液量を自動計算）
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="1"
                        value={totalCellsInput}
                        onChange={e => { setTotalCellsInput(e.target.value); setSavedMsg(null); }}
                        placeholder="例: 120"
                        style={{ width: 96, padding: '6px 8px', fontSize: '1rem', border: '1px solid #bbb', borderRadius: 6 }}
                    />
                    <span style={{ fontSize: '0.88rem' }}>×10<sup>4</sup> cells</span>
                    {maxPellets !== null && maxPellets >= 1 && maxPellets !== pellets && (
                        <button
                            type="button"
                            onClick={() => updatePellets(maxPellets)}
                            style={{
                                padding: '5px 8px',
                                fontSize: '0.78rem',
                                borderRadius: 6,
                                border: `1px solid ${THEME_COLOR}`,
                                background: THEME_BG,
                                color: THEME_COLOR,
                                fontWeight: 'bold',
                                cursor: 'pointer'
                            }}
                        >
                            最大 {maxPellets} 本をセット
                        </button>
                    )}
                </div>
            </div>

            {insufficientCells && (
                <div style={{ background: '#fff3e0', borderLeft: '3px solid #f57c00', color: '#e65100', padding: '6px 8px', fontSize: '0.8rem', marginBottom: 8 }}>
                    ⚠️ {pellets} 本作製には {format3(requiredCells1e4)} ×10<sup>4</sup> 個必要です（現在 {format3(totalCells1e4)} ×10<sup>4</sup> 個 → 最大 {maxPellets} 本）。
                </div>
            )}

            <div style={{
                background: '#f8f9fa',
                borderRadius: 6,
                padding: '8px 10px',
                fontSize: '0.82rem',
                color: '#333',
                lineHeight: 1.65,
                marginBottom: 8
            }}>
                <div>
                    必要細胞数：<strong>{format3(requiredCells1e4)} ×10<sup>4</sup> 個</strong>（25 ×10<sup>4</sup> 個 × {pellets} 本）
                </div>
                <div>
                    1回あたり軟骨分化培地：<strong>{formatMl(totalMediumMl)} mL</strong>（{formatMl(mediumPerPelletMl)} mL × {pellets} 本）
                    <span style={{ color: '#666' }}> ／ 21日間目安：約 {formatMl(total21DaysMl)} mL</span>
                </div>
                {totalResuspendMl !== null && (
                    <div style={{ color: THEME_COLOR, fontWeight: 'bold', marginTop: 2 }}>
                        → 回収細胞全量を <strong>{format3(totalResuspendMl)} mL</strong> で懸濁し、{formatMl(mediumPerPelletMl)} mL ずつ {pellets} 本に分注
                    </div>
                )}
            </div>

            <input
                type="text"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="メモ（ドナー・採取部位・ロットなど）"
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
                {isSaving ? '保存中…' : '📝 ペレット作製を記録'}
            </button>
            {savedMsg && (
                <div style={{ fontSize: '0.78rem', color: '#2e7d32', marginTop: 6 }}>✓ {savedMsg}</div>
            )}
        </div>
    );

    return <ProtocolTimerPage config={config} extraPanel={panel} />;
}

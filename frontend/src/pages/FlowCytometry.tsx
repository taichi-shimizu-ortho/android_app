import { useEffect, useMemo, useState } from 'react';
import { addDoc, collection } from 'firebase/firestore';

import ProtocolTimerPage, { type ProtocolTimerConfig } from '../components/ProtocolTimerPage';
import { db, isFirebaseConfigured } from '../firebase';

const PROTOCOL_NAME = 'FACS単色';
const THEME_COLOR = '#6a1b9a';
const THEME_BG = '#f3e5f5';
const THEME_BORDER = '#ce93d8';
const CALC_STORAGE_KEY = 'facsSingleColorCalc';
const SAFETY_MARGIN = 0.2;

type PanelMode = 'core' | 'full';
type DensityMode = 15 | 10; // ×10^4 cells per tube (1.5e5 or 1.0e5)

interface FacsTube {
    tube: number;
    tier: 'control' | 'core' | 'ext';
    name: string;
    fluor: 'NONE' | 'BV605' | 'PE' | 'APC';
    channel: string;
    cat: string;
    vol: string;
}

const FACS_TUBES: FacsTube[] = [
    { tube: 1, tier: 'control', name: 'Unstained（無染色）', fluor: 'NONE', channel: 'FSC/SSC + BV605基準', cat: '—', vol: '—' },
    { tube: 2, tier: 'control', name: 'Isotype PE IgG1 κ', fluor: 'PE', channel: 'PE (585/42)', cat: 'BL 50-168-832', vol: '一次抗体に合わせる' },
    { tube: 3, tier: 'control', name: 'Isotype PE IgG2b κ', fluor: 'PE', channel: 'PE (585/42)', cat: 'BL 50-168-902', vol: 'CD44 に合わせる' },
    { tube: 4, tier: 'control', name: 'Isotype APC IgG2a κ', fluor: 'APC', channel: 'APC (660/10)', cat: 'BL 50-168-869', vol: 'HLA-DR に合わせる' },
    { tube: 5, tier: 'core', name: 'CD73-BV605 (陽性)', fluor: 'BV605', channel: 'Violet610 (610/20)', cat: 'BL 344023', vol: '5 µL（遮光徹底）' },
    { tube: 6, tier: 'core', name: 'CD90-PE (陽性)', fluor: 'PE', channel: 'PE (585/42)', cat: 'BD 561970', vol: 'BD COA 確認' },
    { tube: 7, tier: 'core', name: 'CD105-PE (陽性)', fluor: 'PE', channel: 'PE (585/42)', cat: 'BD 560839', vol: 'BD COA 確認' },
    { tube: 8, tier: 'core', name: 'CD44-PE (陽性)', fluor: 'PE', channel: 'PE (585/42)', cat: 'BD 561858', vol: 'BD COA 確認' },
    { tube: 9, tier: 'core', name: 'CD34-PE (陰性)', fluor: 'PE', channel: 'PE (585/42)', cat: 'BD 560941', vol: 'BD COA 確認' },
    { tube: 10, tier: 'core', name: 'CD45-PE (陰性)', fluor: 'PE', channel: 'PE (585/42)', cat: 'BD 560975', vol: 'BD COA 確認' },
    { tube: 11, tier: 'core', name: 'HLA-DR-APC (陰性)', fluor: 'APC', channel: 'APC (660/10)', cat: 'BL 50-166-431', vol: '5 µL' },
    { tube: 12, tier: 'ext', name: 'CD147-PE (拡張・陽性)', fluor: 'PE', channel: 'PE (585/42)', cat: 'Inv MA5-17931', vol: '5 µg/10⁶ 換算' },
    { tube: 13, tier: 'ext', name: 'CD116-PE (拡張・未確定)', fluor: 'PE', channel: 'PE (585/42)', cat: 'Inv 12-1169-42', vol: '5 µL (0.5 µg)' },
    { tube: 14, tier: 'ext', name: 'CD117-PE (拡張・陰性)', fluor: 'PE', channel: 'PE (585/42)', cat: 'Inv 12-1178-42', vol: '5 µL (0.25 µg)' },
    { tube: 15, tier: 'ext', name: 'CD271-PE (拡張・陰性)', fluor: 'PE', channel: 'PE (585/42)', cat: 'Inv 12-9400-41', vol: '5 µL (0.25 µg)' },
    { tube: 16, tier: 'ext', name: 'VEGFR2-PE (拡張・陰性)', fluor: 'PE', channel: 'PE (585/42)', cat: 'R&D FAB357P-025', vol: 'データシート確認' },
];

const FLUOR_COLORS: Record<FacsTube['fluor'], { bg: string; fg: string }> = {
    NONE: { bg: '#eceff1', fg: '#455a64' },
    BV605: { bg: '#ede7f6', fg: '#4a148c' },
    PE: { bg: '#fce4ec', fg: '#ad1457' },
    APC: { bg: '#e0f2f1', fg: '#00695c' },
};

function format3(value: number): string {
    if (!Number.isFinite(value) || value === 0) return '0';
    return value.toPrecision(3);
}

interface SavedFacsCalc {
    panel: PanelMode;
    density1e4: DensityMode;
    harvested1e4: string;
    donor: string;
}

function loadSaved(): SavedFacsCalc {
    try {
        const raw = localStorage.getItem(CALC_STORAGE_KEY);
        if (raw) {
            const p = JSON.parse(raw);
            return {
                panel: p.panel === 'full' ? 'full' : 'core',
                density1e4: p.density1e4 === 10 ? 10 : 15,
                harvested1e4: typeof p.harvested1e4 === 'string' ? p.harvested1e4 : '',
                donor: typeof p.donor === 'string' ? p.donor : '02fossa P3',
            };
        }
    } catch (e) {
        console.warn('Failed to load FACS calc state', e);
    }
    return { panel: 'core', density1e4: 15, harvested1e4: '', donor: '02fossa P3' };
}

function buildConfig(params: {
    tubeCount: number;
    panelLabel: string;
    density1e4: DensityMode;
    workingCells1e4: number;
    fcxResuspendUl: number;
    fcxVolUl: number;
    addBufferUl: number;
    finalVolUl: number;
    estWashBufferMl: number;
}): ProtocolTimerConfig {
    const {
        tubeCount,
        panelLabel,
        density1e4,
        workingCells1e4,
        fcxResuspendUl,
        fcxVolUl,
        addBufferUl,
        finalVolUl,
        estWashBufferMl,
    } = params;
    const concText = `${(density1e4 / 10).toFixed(1)}×10⁶ cells/mL`;

    return {
        protocol_name: PROTOCOL_NAME,
        page_title: 'FACS 単色染色（CytoFLEX S）',
        notification_title: 'FACS 単色染色 タイマー完了',
        storage_key: 'facsSingleColorTimerState',
        recording_key: 'facsSingleColorRecording',
        theme_color: THEME_COLOR,
        theme_bg: THEME_BG,
        theme_border: THEME_BORDER,
        prep_title: '📋 単色パネル v0.3 準備メモ（コンペンセーション不要）',
        prep_notes: [
            {
                label: '測定方針（v0.3 単色）',
                text: '1 チューブ 1 マーカーの単色染色。蛍光補正（Compensation）OFF・補正ビーズ不要。CD73-BV605（Violet610 610/20）、PE 各種（561 nm → 585/42）、HLA-DR-APC（638 nm → 660/10）。',
                highlight: true,
            },
            {
                label: 'BV605 タンデム色素の注意',
                text: 'CD73-BV605 は光・室温・固定で劣化するため、アルミホイル完全遮光・4°C 管理・未固定で当日 2 時間以内に測定する。BV421 アイソタイプは波長不一致のため不使用（Tube 1 無染色を基準にする）。',
            },
            {
                label: '今回の構成と必要量',
                text: `${panelLabel}（計 ${tubeCount} 本）、${density1e4}×10⁴ cells / 100 µL。予冷 FACS buffer（PBS + 2% FBS）目安：約 ${estWashBufferMl} mL。5 mL FACS チューブ ${tubeCount} 本＋予備、70 µm ストレーナー、アルミホイル、氷バケツ。`,
            },
        ],
        days: [
            {
                day: 1,
                title: `単色染色・測定（${tubeCount} 本）`,
                steps: [
                    {
                        num: 1,
                        name: '事前準備・検鏡・ラベリング',
                        time_seconds: 0,
                        temp: '4°C 予冷',
                        reagent: `FACS buffer 約 ${estWashBufferMl} mL / チューブ ${tubeCount} 本`,
                        protocol_tag: '準備',
                        description: `ディッシュが 70–80% コンフルエントであることを確認・撮影。5 mL FACS チューブに 1〜${tubeCount} 番をラベルして氷上に並べる。`,
                    },
                    {
                        num: 2,
                        name: 'PBS(-) 洗浄×2・Trypsin-EDTA 剥離',
                        time_seconds: 3 * 60,
                        temp: '37°C',
                        reagent: 'Trypsin-EDTA (φ60mm: 0.5–0.8 mL/枚)',
                        adjustable: true,
                        protocol_tag: '回収',
                        description: 'PBS(-) で 2 回洗浄後、Trypsin-EDTA を添加し 37°C で 2–5 分。丸くなり次第すぐ次へ（過剰消化は CD44/CD105 低下の原因）。',
                    },
                    {
                        num: 3,
                        name: '培地中和・ストレーナー濾過・遠心回収',
                        time_seconds: 5 * 60,
                        temp: '4°C',
                        reagent: '完全培地 / 300×g・5分',
                        protocol_tag: '回収',
                        description: '完全培地で中和し 15/50 mL チューブへ回収（塊があれば 70 µm ストレーナー濾過）。300×g（1500 rpm）・5 分・4°C で遠心し上清除去。',
                    },
                    {
                        num: 4,
                        name: 'Luna カウント・条件確定',
                        time_seconds: 0,
                        temp: '氷上',
                        reagent: '予冷 FACS buffer 1–2 mL',
                        protocol_tag: 'カウント',
                        description: 'ペレットを予冷 FACS buffer で再懸濁し Luna（AO/PI）で生細胞数・生存率（目安 ≥90%）を測定。上の計算機へ実測値を入力して液量を確定する。',
                    },
                    {
                        num: 5,
                        name: 'バルク Fc ブロッキング（TruStain FcX）',
                        time_seconds: 7 * 60,
                        temp: '室温',
                        reagent: `Buffer ${Math.round(fcxResuspendUl)} µL ＋ FcX ${fcxVolUl.toFixed(1)} µL`,
                        adjustable: true,
                        protocol_tag: 'ブロッキング',
                        description: `使用細胞 ${format3(workingCells1e4)}×10⁴ 個のペレットを予冷 FACS buffer ${Math.round(fcxResuspendUl)} µL に懸濁し、Human TruStain FcX ${fcxVolUl.toFixed(1)} µL（5 µL / 10⁶ cells）を添加。室温 5–10 分静置（洗浄不要）。`,
                    },
                    {
                        num: 6,
                        name: '希釈・各 FACS チューブへ 100 µL 分注',
                        time_seconds: 0,
                        temp: '氷上',
                        reagent: `追加 Buffer ${Math.round(addBufferUl)} µL → 計 ${Math.round(finalVolUl)} µL`,
                        protocol_tag: '分注',
                        description: `予冷 FACS buffer ${Math.round(addBufferUl)} µL を加えて ${concText} に調整し、Tube 1〜${tubeCount} に 100 µL（${density1e4}×10⁴ cells）ずつ分注する。`,
                    },
                    {
                        num: 7,
                        name: '単色抗体添加・4°C 完全遮光インキュベーション',
                        time_seconds: 30 * 60,
                        temp: '4°C・遮光',
                        reagent: '各チューブ 1 抗体のみ（Tube 1 無染色）',
                        protocol_tag: '染色',
                        description: 'Tube 2–4 にアイソタイプ、Tube 5 以降に各単色抗体を規定量添加。軽くタッピング混和し、アルミホイルで完全遮光して 4°C（氷上）で 30 分。',
                    },
                    {
                        num: 8,
                        name: '洗浄 1 回目（FACS buffer 2 mL → 遠心）',
                        time_seconds: 5 * 60,
                        temp: '4°C',
                        reagent: '予冷 FACS buffer 2 mL/本 / 300×g・5分',
                        protocol_tag: '洗浄',
                        description: '各チューブに予冷 FACS buffer 2 mL を加え、300×g・5 分・4°C で遠心して上清を除去する。',
                    },
                    {
                        num: 9,
                        name: '洗浄 2 回目（FACS buffer 2 mL → 遠心）',
                        time_seconds: 5 * 60,
                        temp: '4°C',
                        reagent: '予冷 FACS buffer 2 mL/本 / 300×g・5分',
                        protocol_tag: '洗浄',
                        description: '再度 FACS buffer 2 mL を加えて 300×g・5 分・4°C で遠心し、上清を除去する。',
                    },
                    {
                        num: 10,
                        name: '最終再懸濁・CytoFLEX S 測定（補正 OFF）',
                        time_seconds: 0,
                        temp: '氷上・遮光',
                        reagent: '予冷 FACS buffer 300–400 µL/本',
                        protocol_tag: '測定',
                        description: '未固定のまま 300–400 µL で再懸濁し 1512 室へ移動。Tube 1 で FSC/SSC & Singlets と Violet610/PE/APC ゲイン設定（コンペンセーション OFF）。各チューブ Singlets 10,000–20,000 events 取得し .fcs / .xit を保存。',
                    },
                ],
            },
        ],
    };
}

export default function FlowCytometry() {
    const initial = useMemo(() => loadSaved(), []);
    const [panel, setPanel] = useState<PanelMode>(initial.panel);
    const [density1e4, setDensity1e4] = useState<DensityMode>(initial.density1e4);
    const [harvestedInput, setHarvestedInput] = useState<string>(initial.harvested1e4);
    const [donor, setDonor] = useState<string>(initial.donor);
    const [notes, setNotes] = useState<string>('');
    const [showTubes, setShowTubes] = useState<boolean>(false);
    const [isSaving, setIsSaving] = useState<boolean>(false);
    const [savedMsg, setSavedMsg] = useState<string | null>(null);

    useEffect(() => {
        try {
            localStorage.setItem(CALC_STORAGE_KEY, JSON.stringify({
                panel,
                density1e4,
                harvested1e4: harvestedInput,
                donor,
            }));
        } catch (e) {
            console.warn('Failed to persist FACS calc state', e);
        }
    }, [panel, density1e4, harvestedInput, donor]);

    const activeTubes = useMemo(
        () => (panel === 'full' ? FACS_TUBES : FACS_TUBES.filter(t => t.tier !== 'ext')),
        [panel]
    );
    const tubeCount = activeTubes.length;
    const netCells1e4 = tubeCount * density1e4;
    const reqWithMargin1e4 = netCells1e4 * (1 + SAFETY_MARGIN);

    const parsedHarvested = Number.parseFloat(harvestedInput);
    const harvested1e4 = Number.isFinite(parsedHarvested) && parsedHarvested > 0 ? parsedHarvested : null;
    const insufficient = harvested1e4 !== null && harvested1e4 < reqWithMargin1e4;

    const workingCells1e4 = harvested1e4 !== null ? Math.min(harvested1e4, reqWithMargin1e4) : reqWithMargin1e4;
    const workingMillions = workingCells1e4 / 100; // 100 × 10^4 = 10^6
    const fcxResuspendUl = workingMillions * 100;
    const fcxVolUl = workingMillions * 5;
    // target conc = density1e4 * 10 (×10^4/mL) -> finalVolUl = (workingCells1e4 / (density1e4*10)) * 1000 = (workingCells1e4 / density1e4) * 100
    const finalVolUl = (workingCells1e4 / density1e4) * 100;
    const addBufferUl = Math.max(0, finalVolUl - fcxResuspendUl - fcxVolUl);
    const estWashBufferMl = Math.ceil((tubeCount * 4.5 + 10) / 10) * 10;

    const autoSuggestion = useMemo(() => {
        if (harvested1e4 === null) return null;
        if (harvested1e4 >= 16 * 15 * 1.2) return { panel: 'full' as PanelMode, density1e4: 15 as DensityMode, label: 'フル 16 本 (1.5×10⁵) をセット' };
        if (harvested1e4 >= 11 * 15 * 1.2) return { panel: 'core' as PanelMode, density1e4: 15 as DensityMode, label: 'コア 11 本 (1.5×10⁵) をセット' };
        if (harvested1e4 >= 11 * 10 * 1.2) return { panel: 'core' as PanelMode, density1e4: 10 as DensityMode, label: 'コア 11 本 (1.0×10⁵) をセット' };
        return null;
    }, [harvested1e4]);

    const config = useMemo(
        () => buildConfig({
            tubeCount,
            panelLabel: panel === 'full' ? 'フル単色 (ISCT+CD44+Murata拡張)' : 'コア単色 (ISCT+CD44)',
            density1e4,
            workingCells1e4,
            fcxResuspendUl,
            fcxVolUl,
            addBufferUl,
            finalVolUl,
            estWashBufferMl,
        }),
        [tubeCount, panel, density1e4, workingCells1e4, fcxResuspendUl, fcxVolUl, addBufferUl, finalVolUl, estWashBufferMl]
    );

    const saveRecord = async () => {
        if (!isFirebaseConfigured) {
            setSavedMsg('Firebase 未設定のためローカル計算のみ');
            return;
        }
        setIsSaving(true);
        setSavedMsg(null);
        const now = new Date().toISOString();
        const parts = [
            donor.trim() ? `検体: ${donor.trim()}` : null,
            `パネル: ${panel === 'full' ? 'フル16本' : 'コア11本'}`,
            `密度: ${density1e4}×10^4/tube`,
            harvested1e4 !== null ? `回収総数: ${format3(harvested1e4)}×10^4` : null,
            `FcX: ${fcxVolUl.toFixed(1)}µL (Buffer ${Math.round(fcxResuspendUl)}µL→+${Math.round(addBufferUl)}µL)`,
            notes.trim() || null,
        ].filter(Boolean);
        try {
            await addDoc(collection(db, 'timer_logs'), {
                created_at: now,
                protocol_name: PROTOCOL_NAME,
                day_number: 1,
                step_number: 4,
                step_name: `単色FACS条件確定（${tubeCount}本）`,
                started_at: now,
                completed_at: now,
                notes: parts.join(' / '),
            });
            setSavedMsg('FACS 染色条件を Firestore に記録しました');
        } catch (e) {
            console.error('Failed to save FACS log', e);
            setSavedMsg('記録の保存に失敗しました');
        } finally {
            setIsSaving(false);
        }
    };

    const extraPanel = (
        <div
            style={{
                border: `1px solid ${THEME_BORDER}`,
                borderRadius: 8,
                padding: 12,
                marginBottom: 12,
                background: '#fff',
            }}
        >
            <div style={{ fontWeight: 'bold', color: THEME_COLOR, fontSize: '0.92rem', marginBottom: 8 }}>
                🧪 単色 FACS 計算機（バルク FcX・希釈液量）
            </div>

            <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                {(['core', 'full'] as const).map(mode => {
                    const active = panel === mode;
                    return (
                        <button
                            key={mode}
                            type="button"
                            onClick={() => { setPanel(mode); setSavedMsg(null); }}
                            style={{
                                flex: 1,
                                padding: '6px 8px',
                                borderRadius: 6,
                                border: `1px solid ${active ? THEME_COLOR : '#ccc'}`,
                                background: active ? THEME_BG : '#fafafa',
                                color: active ? THEME_COLOR : '#333',
                                fontWeight: active ? 'bold' : 'normal',
                                fontSize: '0.84rem',
                                cursor: 'pointer',
                            }}
                        >
                            {mode === 'core' ? 'コア 11 本 (ISCT+CD44)' : 'フル 16 本 (+Murata)'}
                        </button>
                    );
                })}
            </div>

            <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                {([15, 10] as const).map(d => {
                    const active = density1e4 === d;
                    return (
                        <button
                            key={d}
                            type="button"
                            onClick={() => { setDensity1e4(d); setSavedMsg(null); }}
                            style={{
                                flex: 1,
                                padding: '5px 8px',
                                borderRadius: 6,
                                border: `1px solid ${active ? THEME_COLOR : '#ccc'}`,
                                background: active ? THEME_BG : '#fafafa',
                                color: active ? THEME_COLOR : '#333',
                                fontWeight: active ? 'bold' : 'normal',
                                fontSize: '0.82rem',
                                cursor: 'pointer',
                            }}
                        >
                            {d === 15 ? '1.5×10⁵ / tube (標準)' : '1.0×10⁵ / tube (少なめ時)'}
                        </button>
                    );
                })}
            </div>

            <div style={{ marginBottom: 8 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#444', marginBottom: 4 }}>
                    Luna 実測の回収総細胞数（任意）
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="1"
                        value={harvestedInput}
                        onChange={e => { setHarvestedInput(e.target.value); setSavedMsg(null); }}
                        placeholder="例: 220"
                        style={{ width: 92, padding: '6px 8px', fontSize: '1rem', border: '1px solid #bbb', borderRadius: 6 }}
                    />
                    <span style={{ fontSize: '0.86rem' }}>×10<sup>4</sup> cells</span>
                    {autoSuggestion && (autoSuggestion.panel !== panel || autoSuggestion.density1e4 !== density1e4) && (
                        <button
                            type="button"
                            onClick={() => {
                                setPanel(autoSuggestion.panel);
                                setDensity1e4(autoSuggestion.density1e4);
                                setSavedMsg(null);
                            }}
                            style={{
                                padding: '5px 8px',
                                fontSize: '0.76rem',
                                borderRadius: 6,
                                border: `1px solid ${THEME_COLOR}`,
                                background: THEME_BG,
                                color: THEME_COLOR,
                                fontWeight: 'bold',
                                cursor: 'pointer',
                            }}
                        >
                            最適：{autoSuggestion.label}
                        </button>
                    )}
                </div>
            </div>

            {insufficient && (
                <div style={{ background: '#fff3e0', borderLeft: '3px solid #f57c00', color: '#e65100', padding: '6px 8px', fontSize: '0.8rem', marginBottom: 8 }}>
                    ⚠️ 20% 余裕込で {format3(reqWithMargin1e4)}×10<sup>4</sup> 個必要です（実測 {format3(harvested1e4!)}×10<sup>4</sup> 個）。コア 11 本や 1.0×10⁵/tube への切替を検討してください。
                </div>
            )}

            <div style={{ background: '#f8f9fa', borderRadius: 6, padding: '8px 10px', fontSize: '0.82rem', color: '#333', lineHeight: 1.65, marginBottom: 8 }}>
                <div>
                    必要細胞数：<strong>{format3(netCells1e4)}×10<sup>4</sup></strong>（20% 余裕込：<strong>{format3(reqWithMargin1e4)}×10<sup>4</sup></strong>）
                </div>
                <div>
                    ① バルク FcX（{format3(workingCells1e4)}×10<sup>4</sup> 個）：Buffer <strong>{Math.round(fcxResuspendUl)} µL</strong> ＋ FcX <strong>{fcxVolUl.toFixed(1)} µL</strong>（室温 5–10 分・洗浄不要）
                </div>
                <div style={{ color: THEME_COLOR, fontWeight: 'bold' }}>
                    ② 希釈・分注：追加 Buffer <strong>{Math.round(addBufferUl)} µL</strong>（計 {Math.round(finalVolUl)} µL）→ 各チューブ <strong>100 µL</strong> ずつ
                </div>
            </div>

            <button
                type="button"
                onClick={() => setShowTubes(v => !v)}
                style={{
                    width: '100%',
                    background: '#fafafa',
                    border: `1px solid ${THEME_BORDER}`,
                    borderRadius: 6,
                    padding: '6px 10px',
                    fontSize: '0.82rem',
                    fontWeight: 'bold',
                    color: THEME_COLOR,
                    cursor: 'pointer',
                    marginBottom: 8,
                    display: 'flex',
                    justifyContent: 'space-between',
                }}
            >
                <span>🧫 チューブ一覧（1〜{tubeCount} 番・チャンネル＆Cat.No.）</span>
                <span>{showTubes ? '▲' : '▼'}</span>
            </button>

            {showTubes && (
                <div style={{ maxHeight: 280, overflowY: 'auto', border: '1px solid #e0e0e0', borderRadius: 6, marginBottom: 8 }}>
                    {activeTubes.map(t => {
                        const fc = FLUOR_COLORS[t.fluor];
                        return (
                            <div
                                key={t.tube}
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 6,
                                    padding: '6px 8px',
                                    borderBottom: '1px solid #eee',
                                    fontSize: '0.78rem',
                                }}
                            >
                                <span style={{ width: 22, fontWeight: 'bold', color: THEME_COLOR }}>#{t.tube}</span>
                                <div style={{ flex: 1 }}>
                                    <div style={{ fontWeight: 'bold', color: '#222' }}>{t.name}</div>
                                    <div style={{ color: '#666', fontSize: '0.72rem' }}>
                                        {t.channel} ／ {t.cat} ／ {t.vol}
                                    </div>
                                </div>
                                <span style={{ background: fc.bg, color: fc.fg, padding: '2px 6px', borderRadius: 4, fontWeight: 'bold', fontSize: '0.7rem' }}>
                                    {t.fluor === 'NONE' ? '無染色' : t.fluor}
                                </span>
                            </div>
                        );
                    })}
                </div>
            )}

            <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                <input
                    type="text"
                    value={donor}
                    onChange={e => setDonor(e.target.value)}
                    placeholder="検体（例: 02fossa P3）"
                    style={{ flex: '1 1 110px', padding: '6px 8px', fontSize: '0.84rem', border: '1px solid #bbb', borderRadius: 6 }}
                />
                <input
                    type="text"
                    value={notes}
                    onChange={e => setNotes(e.target.value)}
                    placeholder="メモ（生存率・ロット等）"
                    style={{ flex: '1 1 130px', padding: '6px 8px', fontSize: '0.84rem', border: '1px solid #bbb', borderRadius: 6 }}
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
                {isSaving ? '保存中…' : '📝 FACS 染色条件を記録'}
            </button>
            {savedMsg && (
                <div style={{ fontSize: '0.78rem', color: '#2e7d32', marginTop: 6 }}>✓ {savedMsg}</div>
            )}
        </div>
    );

    return <ProtocolTimerPage config={config} extraPanel={extraPanel} />;
}

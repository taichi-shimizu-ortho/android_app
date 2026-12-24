import { useEffect, useMemo, useState } from 'react';
import { addDoc, collection } from 'firebase/firestore';

import ProtocolTimerPage, { type ProtocolTimerConfig } from '../components/ProtocolTimerPage';
import { db, isFirebaseConfigured } from '../firebase';

const PROTOCOL_NAME = 'FACS単色';
const THEME_COLOR = '#6a1b9a';
const THEME_BG = '#f3e5f5';
const THEME_BORDER = '#ce93d8';
const CALC_STORAGE_KEY = 'facsSingleColorCalc_v2';

type PanelMode = 'core' | 'full';
type CountMode = 'manual_2x' | 'auto_1e4' | 'auto_1e5';

interface FacsTube {
    tube: number;
    tier: 'control' | 'core' | 'ext';
    name: string;
    fluor: 'NONE' | 'BV605' | 'PE' | 'APC';
    channel: string;
    cat: string;
    dilution: string;
}

const FACS_TUBES: FacsTube[] = [
    { tube: 1, tier: 'control', name: 'Unstained（無染色）', fluor: 'NONE', channel: 'FSC/SSC + BV605基準', cat: '—', dilution: '抗体なし（無染色）' },
    { tube: 2, tier: 'control', name: 'Isotype PE IgG1 κ', fluor: 'PE', channel: 'PE (585/42)', cat: 'BL 50-168-832', dilution: '1:100 (1 µL + PBS 99 µL) → 50 µL' },
    { tube: 3, tier: 'control', name: 'Isotype PE IgG2b κ', fluor: 'PE', channel: 'PE (585/42)', cat: 'BL 50-168-902', dilution: '1:100 (1 µL + PBS 99 µL) → 50 µL' },
    { tube: 4, tier: 'control', name: 'Isotype APC IgG2a κ', fluor: 'APC', channel: 'APC (660/10)', cat: 'BL 50-168-869', dilution: '1:100 (1 µL + PBS 99 µL) → 50 µL' },
    { tube: 5, tier: 'core', name: 'CD73-BV605 (陽性)', fluor: 'BV605', channel: 'Violet610 (610/20)', cat: 'BL 344023', dilution: '1:100 (1 µL + PBS 99 µL) → 50 µL・遮光' },
    { tube: 6, tier: 'core', name: 'CD90-PE (陽性)', fluor: 'PE', channel: 'PE (585/42)', cat: 'BD 561970', dilution: '1:100 (1 µL + PBS 99 µL) → 50 µL' },
    { tube: 7, tier: 'core', name: 'CD105-PE (陽性)', fluor: 'PE', channel: 'PE (585/42)', cat: 'BD 560839', dilution: '1:100 (1 µL + PBS 99 µL) → 50 µL' },
    { tube: 8, tier: 'core', name: 'CD44-PE (陽性)', fluor: 'PE', channel: 'PE (585/42)', cat: 'BD 561858', dilution: '1:100 (1 µL + PBS 99 µL) → 50 µL' },
    { tube: 9, tier: 'core', name: 'CD34-PE (陰性)', fluor: 'PE', channel: 'PE (585/42)', cat: 'BD 560941', dilution: '1:100 (1 µL + PBS 99 µL) → 50 µL' },
    { tube: 10, tier: 'core', name: 'CD45-PE (陰性)', fluor: 'PE', channel: 'PE (585/42)', cat: 'BD 560975', dilution: '1:100 (1 µL + PBS 99 µL) → 50 µL' },
    { tube: 11, tier: 'core', name: 'HLA-DR-APC (陰性)', fluor: 'APC', channel: 'APC (660/10)', cat: 'BL 50-166-431', dilution: '1:100 (1 µL + PBS 99 µL) → 50 µL' },
    { tube: 12, tier: 'ext', name: 'CD147-PE (拡張・陽性)', fluor: 'PE', channel: 'PE (585/42)', cat: 'Inv MA5-17931', dilution: '1:100 (1 µL + PBS 99 µL) → 50 µL' },
    { tube: 13, tier: 'ext', name: 'CD116-PE (拡張・未確定)', fluor: 'PE', channel: 'PE (585/42)', cat: 'Inv 12-1169-42', dilution: '1:100 (1 µL + PBS 99 µL) → 50 µL' },
    { tube: 14, tier: 'ext', name: 'CD117-PE (拡張・陰性)', fluor: 'PE', channel: 'PE (585/42)', cat: 'Inv 12-1178-42', dilution: '1:100 (1 µL + PBS 99 µL) → 50 µL' },
    { tube: 15, tier: 'ext', name: 'CD271-PE (拡張・陰性)', fluor: 'PE', channel: 'PE (585/42)', cat: 'Inv 12-9400-41', dilution: '1:100 (1 µL + PBS 99 µL) → 50 µL' },
    { tube: 16, tier: 'ext', name: 'VEGFR2-PE (拡張・陰性)', fluor: 'PE', channel: 'PE (585/42)', cat: 'R&D FAB357P-025', dilution: '1:100 (1 µL + PBS 99 µL) → 50 µL' },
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

function formatMl(value: number): string {
    return Number(value.toFixed(2)).toString();
}

interface SavedFacsCalc {
    panel: PanelMode;
    dishCount: number;
    resuspendMl: number;
    countMode: CountMode;
    count1: string;
    count2: string;
    donor: string;
}

function loadSaved(): SavedFacsCalc {
    try {
        const raw = localStorage.getItem(CALC_STORAGE_KEY);
        if (raw) {
            const p = JSON.parse(raw);
            return {
                panel: p.panel === 'full' ? 'full' : 'core',
                dishCount: typeof p.dishCount === 'number' && p.dishCount >= 1 && p.dishCount <= 10 ? Math.floor(p.dishCount) : 2,
                resuspendMl: typeof p.resuspendMl === 'number' && p.resuspendMl >= 0.5 && p.resuspendMl <= 10 ? p.resuspendMl : 1.0,
                countMode: p.countMode === 'auto_1e4' || p.countMode === 'auto_1e5' ? p.countMode : 'manual_2x',
                count1: typeof p.count1 === 'string' ? p.count1 : '',
                count2: typeof p.count2 === 'string' ? p.count2 : '',
                donor: typeof p.donor === 'string' ? p.donor : '',
            };
        }
    } catch (e) {
        console.warn('Failed to load FACS calc state', e);
    }
    return {
        panel: 'core',
        dishCount: 2,
        resuspendMl: 1.0,
        countMode: 'manual_2x',
        count1: '',
        count2: '',
        donor: '',
    };
}

function buildConfig(params: {
    tubeCount: number;
    antibodyCount: number;
    panelLabel: string;
    dishCount: number;
    resuspendMl: number;
    fcTotalUl: number;
    fcStockUl: number;
    fcPbsUl: number;
    cellsPerTube1e4: number | null;
}): ProtocolTimerConfig {
    const {
        tubeCount,
        antibodyCount,
        panelLabel,
        dishCount,
        resuspendMl,
        fcTotalUl,
        fcStockUl,
        fcPbsUl,
        cellsPerTube1e4,
    } = params;
    const harvestPbsMl = dishCount * 4;
    const cellsPerTubeNote = cellsPerTube1e4 !== null
        ? `（約 ${format3(cellsPerTube1e4)}×10⁴ cells / 本）`
        : '';

    return {
        protocol_name: PROTOCOL_NAME,
        page_title: 'FACS 単色染色（PBS / 1:100）',
        notification_title: 'FACS 単色染色 タイマー完了',
        storage_key: 'facsSingleColorTimerState_v2',
        recording_key: 'facsSingleColorRecording',
        theme_color: THEME_COLOR,
        theme_bg: THEME_BG,
        theme_border: THEME_BORDER,
        prep_title: '📋 準備メモ（PBS・エッペン・1:100 希釈プロトコル）',
        prep_notes: [
            {
                label: '基本条件（正式プロトコル）',
                text: `洗浄・回収・再懸濁・Fc ブロッカー希釈・抗体希釈・最終懸濁すべて PBS を使用。${panelLabel}（1.5 mL エッペンチューブ計 ${tubeCount} 本）。`,
                highlight: true,
            },
            {
                label: 'BV605 タンデム色素の遮光',
                text: 'CD73-BV605 は光・室温で劣化しやすいため、抗体希釈後〜測定まではアルミホイル等で遮光し、4℃ 管理・未固定で速やかに測定する。',
            },
            {
                label: '必要試薬・消耗品',
                text: `PBS（洗浄・回収 ${harvestPbsMl} mL・再懸濁 ${formatMl(resuspendMl)} mL・Fc/抗体希釈・最終懸濁 ${tubeCount * 50} µL）、トリプシン（500 µL × ${dishCount} 枚）、Fc ブロッカー（1:100 → 計 ${fcTotalUl} µL）、各抗体 ${antibodyCount} 種（各 1:100・100 µL）、1.5 mL エッペンチューブ ${tubeCount} 本、アスピレーター、セルカウンター＋色素。`,
            },
        ],
        days: [
            {
                day: 1,
                title: `FACS 単色染色（${tubeCount} 本）`,
                steps: [
                    {
                        num: 1,
                        name: '事前準備・ラベリング',
                        time_seconds: 0,
                        reagent: `PBS / 1.5 mL エッペンチューブ ${tubeCount} 本`,
                        protocol_tag: '準備',
                        description: `シャーレ ${dishCount} 枚の状態を確認。1.5 mL エッペンチューブ ${tubeCount} 本に 1〜${tubeCount} 番をラベルし、PBS・トリプシン・Fc ブロッカー・各抗体を準備する。`,
                    },
                    {
                        num: 2,
                        name: 'PBS 洗浄・トリプシン剥離',
                        time_seconds: 3 * 60,
                        temp: '37℃',
                        reagent: `トリプシン 500 µL / 枚（計 ${dishCount} 枚）`,
                        adjustable: true,
                        protocol_tag: '回収',
                        description: `シャーレの細胞を PBS で洗浄し、トリプシン 500 µL を各シャーレに加えて 37℃ で 3 分間インキュベートする。`,
                    },
                    {
                        num: 3,
                        name: 'PBS 回収・遠心',
                        time_seconds: 3 * 60,
                        reagent: `PBS 4 mL × ${dishCount} 枚 (計 ${harvestPbsMl} mL) / 1500 rpm・3分`,
                        protocol_tag: '回収',
                        description: `各シャーレに PBS を 4 mL ずつ（計 ${dishCount} 枚・${harvestPbsMl} mL）加えて細胞を 1 本のチューブに回収し、1500 rpm で 3 分間遠心する。`,
                    },
                    {
                        num: 4,
                        name: 'デカンテーション・PBS 再懸濁・セルカウント',
                        time_seconds: 0,
                        reagent: `PBS ${formatMl(resuspendMl)} mL / 色素 10 µL + 懸濁液 10 µL`,
                        protocol_tag: 'カウント',
                        description: `デカンテーションで上清の PBS を捨て、PBS ${formatMl(resuspendMl)} mL を加えてピペッティングでほぐす。色素 10 µL と懸濁液 10 µL（2倍希釈）を混ぜてセルカウンターで測定し、上の計算機に記録する。`,
                    },
                    {
                        num: 5,
                        name: 'エッペン分注・遠心・上清吸引',
                        time_seconds: 5 * 60,
                        reagent: `エッペン ${tubeCount} 本 × 100 µL / 300 g・5分`,
                        protocol_tag: '分注',
                        description: `1.5 mL エッペンチューブ ${tubeCount} 本に懸濁液を 100 µL ずつ分注する${cellsPerTubeNote}。300 g で 5 分間遠心し、アスピレーターで上清を吸う。`,
                    },
                    {
                        num: 6,
                        name: 'Fc ブロッキング（1:100）',
                        time_seconds: 15 * 60,
                        temp: '4℃',
                        reagent: `Fc ${fcStockUl.toFixed(1)} µL + PBS ${fcPbsUl.toFixed(1)} µL (計 ${fcTotalUl} µL) → 10 µL/本`,
                        protocol_tag: 'ブロッキング',
                        description: `Fc ブロッカーを 1:100 で PBS ${fcTotalUl} µL に希釈（Fc 原液 ${fcStockUl.toFixed(1)} µL ＋ PBS ${fcPbsUl.toFixed(1)} µL）。各チューブの細胞に 10 µL ずつ加え、4℃ で 15 分間反応させる。`,
                    },
                    {
                        num: 7,
                        name: '抗体希釈液の調製（全抗体 1:100）',
                        time_seconds: 0,
                        temp: '4℃・遮光',
                        reagent: `各抗体 1 µL + PBS 99 µL (計 100 µL) × ${antibodyCount} 種`,
                        protocol_tag: '抗体調製',
                        description: `ブロッキング中または直後に、使用する全抗体（Tube 2〜${tubeCount} の ${antibodyCount} 種類）をすべて 1:100 で PBS 100 µL（抗体 1 µL ＋ PBS 99 µL）に希釈する。CD73-BV605 等は遮光する。`,
                    },
                    {
                        num: 8,
                        name: '抗体添加・4℃ 30分反応',
                        time_seconds: 30 * 60,
                        temp: '4℃・遮光',
                        reagent: '希釈抗体 50 µL / 本（Tube 1 無染色は抗体なし）',
                        protocol_tag: '染色',
                        description: `ブロッキング後の各チューブに希釈済み抗体を 50 µL ずつ加える（Tube 1 無染色は抗体なし。液量を揃える場合は PBS 50 µL）。遮光して 4℃ で 30 分間反応させる。`,
                    },
                    {
                        num: 9,
                        name: '遠心・上清吸引・PBS 50 µL 再懸濁',
                        time_seconds: 5 * 60,
                        temp: '遮光',
                        reagent: `300 g・5分 → 上清吸引 → PBS 50 µL / 本`,
                        protocol_tag: '測定準備',
                        description: `300 g で 5 分間遠心し（必要に応じ遠心前に PBS を加えて洗浄）、アスピレーターで上清を吸う。各チューブのペレットを PBS 50 µL（測定機器に応じて 100–300 µL へ適宜追加）に懸濁して測定する。`,
                    },
                ],
            },
        ],
    };
}

export default function FlowCytometry() {
    const initial = useMemo(() => loadSaved(), []);
    const [panel, setPanel] = useState<PanelMode>(initial.panel);
    const [dishCount, setDishCount] = useState<number>(initial.dishCount);
    const [resuspendMl, setResuspendMl] = useState<number>(initial.resuspendMl);
    const [countMode, setCountMode] = useState<CountMode>(initial.countMode);
    const [count1, setCount1] = useState<string>(initial.count1);
    const [count2, setCount2] = useState<string>(initial.count2);
    const [donor, setDonor] = useState<string>(initial.donor);
    const [notes, setNotes] = useState<string>('');
    const [showTubes, setShowTubes] = useState<boolean>(false);
    const [isSaving, setIsSaving] = useState<boolean>(false);
    const [savedMsg, setSavedMsg] = useState<string | null>(null);

    useEffect(() => {
        try {
            localStorage.setItem(CALC_STORAGE_KEY, JSON.stringify({
                panel,
                dishCount,
                resuspendMl,
                countMode,
                count1,
                count2,
                donor,
            }));
        } catch (e) {
            console.warn('Failed to persist FACS calc state', e);
        }
    }, [panel, dishCount, resuspendMl, countMode, count1, count2, donor]);

    const activeTubes = useMemo(
        () => (panel === 'full' ? FACS_TUBES : FACS_TUBES.filter(t => t.tier !== 'ext')),
        [panel]
    );
    const tubeCount = activeTubes.length;
    const antibodyCount = activeTubes.filter(t => t.fluor !== 'NONE').length;

    // Fc blocker 1:100, 10 µL/tube + 1 tube spare (11 tubes -> 120 µL, 16 tubes -> 170 µL)
    const fcTotalUl = (tubeCount + 1) * 10;
    const fcStockUl = fcTotalUl / 100;
    const fcPbsUl = fcTotalUl - fcStockUl;

    // Volume needed for dispensing (100 µL × tubeCount + 10 µL for counting)
    const minNeededMl = (tubeCount * 100 + 10) / 1000;
    const recommendedResuspendMl = Math.ceil((tubeCount + 1) / 1) * 0.1; // 11 -> 1.2 mL, 16 -> 1.7 mL
    const volumeTight = resuspendMl < minNeededMl;

    // Cell count calculation (10 µL dye + 10 µL suspension = 2× dilution)
    const countCalc = useMemo(() => {
        const v1 = Number.parseFloat(count1);
        const v2 = Number.parseFloat(count2);
        const vals = [v1, v2].filter(v => Number.isFinite(v) && v > 0);
        if (vals.length === 0) return null;

        const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
        // Concentration in ×10^4 cells/mL
        let conc1e4PerMl: number;
        if (countMode === 'manual_2x') {
            // 1 large square (0.1 µL = 10^-4 mL) × 2 (2× dilution) × 10^4 cells/mL
            conc1e4PerMl = mean * 2;
        } else if (countMode === 'auto_1e4') {
            // Counter displays ×10^4 cells/mL (already corrected for 2× dilution)
            conc1e4PerMl = mean;
        } else {
            // Counter displays ×10^5 cells/mL (already corrected for 2× dilution)
            conc1e4PerMl = mean * 10;
        }

        const conc1e5PerMl = conc1e4PerMl / 10;
        const totalCells1e4 = conc1e4PerMl * resuspendMl;
        const cellsPerTube1e4 = conc1e4PerMl * 0.1; // 100 µL = 0.1 mL
        return { mean, conc1e4PerMl, conc1e5PerMl, totalCells1e4, cellsPerTube1e4 };
    }, [count1, count2, countMode, resuspendMl]);

    const config = useMemo(
        () => buildConfig({
            tubeCount,
            antibodyCount,
            panelLabel: panel === 'full' ? 'フル単色 (ISCT+CD44+Murata拡張)' : 'コア単色 (ISCT+CD44)',
            dishCount,
            resuspendMl,
            fcTotalUl,
            fcStockUl,
            fcPbsUl,
            cellsPerTube1e4: countCalc?.cellsPerTube1e4 ?? null,
        }),
        [tubeCount, antibodyCount, panel, dishCount, resuspendMl, fcTotalUl, fcStockUl, fcPbsUl, countCalc]
    );

    const saveRecord = async () => {
        if (!isFirebaseConfigured) {
            setSavedMsg('Firebase 未設定のためローカル計算のみ');
            return;
        }
        setIsSaving(true);
        setSavedMsg(null);
        const now = new Date().toISOString();
        const modeLabel = countMode === 'manual_2x'
            ? '手動2倍希釈'
            : countMode === 'auto_1e4'
                ? '自動×10^4'
                : '自動×10^5';
        const parts = [
            donor.trim() ? `検体: ${donor.trim()}` : null,
            `パネル: ${panel === 'full' ? 'フル16本' : 'コア11本'}`,
            `シャーレ: ${dishCount}枚 (PBS ${dishCount * 4}mL回収 → ${formatMl(resuspendMl)}mL懸濁)`,
            countCalc
                ? `カウント(${modeLabel}): [${[count1, count2].filter(Boolean).join(', ')}] → ${format3(countCalc.conc1e5PerMl)}×10^5/mL (総${format3(countCalc.totalCells1e4)}×10^4, ${format3(countCalc.cellsPerTube1e4)}×10^4/tube)`
                : null,
            `Fc 1:100(${fcTotalUl}µL) / Ab 1:100(100µL→50µL) / 最終PBS 50µL`,
            notes.trim() || null,
        ].filter(Boolean);
        try {
            await addDoc(collection(db, 'timer_logs'), {
                created_at: now,
                protocol_name: PROTOCOL_NAME,
                day_number: 1,
                step_number: 4,
                step_name: `FACS カウント・条件記録（${tubeCount}本）`,
                started_at: now,
                completed_at: now,
                notes: parts.join(' / '),
            });
            setSavedMsg('FACS 記録を Firestore に保存しました');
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
                🧪 FACS 計算機（カウント・Fc 1:100・抗体 1:100）
            </div>

            {/* パネル選択 */}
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
                            {mode === 'core' ? 'コア 11 本 (標準)' : 'フル 16 本 (+拡張)'}
                        </button>
                    );
                })}
            </div>

            {/* シャーレ枚数 & 再懸濁PBS量 */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 120px' }}>
                    <label style={{ display: 'block', fontSize: '0.76rem', color: '#555', marginBottom: 3 }}>
                        回収シャーレ枚数（4 mL/枚）
                    </label>
                    <div style={{ display: 'flex', gap: 4 }}>
                        {[1, 2, 3, 4].map(n => (
                            <button
                                key={n}
                                type="button"
                                onClick={() => { setDishCount(n); setSavedMsg(null); }}
                                style={{
                                    flex: 1,
                                    padding: '5px 4px',
                                    borderRadius: 6,
                                    border: `1px solid ${dishCount === n ? THEME_COLOR : '#ccc'}`,
                                    background: dishCount === n ? THEME_BG : '#fafafa',
                                    color: dishCount === n ? THEME_COLOR : '#333',
                                    fontWeight: dishCount === n ? 'bold' : 'normal',
                                    fontSize: '0.82rem',
                                    cursor: 'pointer',
                                }}
                            >
                                {n}枚
                            </button>
                        ))}
                    </div>
                </div>
                <div style={{ flex: '1 1 140px' }}>
                    <label style={{ display: 'block', fontSize: '0.76rem', color: '#555', marginBottom: 3 }}>
                        初回 PBS 再懸濁量
                    </label>
                    <div style={{ display: 'flex', gap: 4 }}>
                        {[1.0, 1.2, 1.7].map(vol => (
                            <button
                                key={vol}
                                type="button"
                                onClick={() => { setResuspendMl(vol); setSavedMsg(null); }}
                                style={{
                                    flex: 1,
                                    padding: '5px 4px',
                                    borderRadius: 6,
                                    border: `1px solid ${resuspendMl === vol ? THEME_COLOR : '#ccc'}`,
                                    background: resuspendMl === vol ? THEME_BG : '#fafafa',
                                    color: resuspendMl === vol ? THEME_COLOR : '#333',
                                    fontWeight: resuspendMl === vol ? 'bold' : 'normal',
                                    fontSize: '0.82rem',
                                    cursor: 'pointer',
                                }}
                            >
                                {vol.toFixed(1)} mL
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {volumeTight && (
                <div style={{ background: '#fff3e0', borderLeft: '3px solid #f57c00', color: '#e65100', padding: '5px 8px', fontSize: '0.76rem', marginBottom: 8 }}>
                    💡 {tubeCount} 本 × 100 µL ＋ カウント 10 µL ＝ {minNeededMl.toFixed(2)} mL 必要です（余裕を持つ場合は {recommendedResuspendMl.toFixed(1)} mL に再懸濁）。
                </div>
            )}

            {/* セルカウント入力 */}
            <div style={{ border: '1px solid #e0e0e0', borderRadius: 6, padding: 8, marginBottom: 8, background: '#fcfcfc' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 'bold', color: '#444', marginBottom: 4 }}>
                    セルカウント（色素 10 µL ＋ 懸濁液 10 µL ＝ 2倍希釈）
                </div>
                <select
                    value={countMode}
                    onChange={e => { setCountMode(e.target.value as CountMode); setSavedMsg(null); }}
                    style={{ width: '100%', padding: '5px 6px', fontSize: '0.78rem', border: '1px solid #bbb', borderRadius: 6, marginBottom: 6, background: '#fff' }}
                >
                    <option value="manual_2x">手動 / 1大区画の個数（2倍希釈 → 平均 × 2 × 10⁴ /mL）</option>
                    <option value="auto_1e4">セルカウンター表示（×10⁴ cells/mL・希釈補正済）</option>
                    <option value="auto_1e5">セルカウンター表示（×10⁵ cells/mL・希釈補正済）</option>
                </select>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.1"
                        value={count1}
                        onChange={e => { setCount1(e.target.value); setSavedMsg(null); }}
                        placeholder={countMode === 'manual_2x' ? '計測1 (例: 26)' : '計測1'}
                        style={{ flex: 1, minWidth: 0, padding: '6px 8px', fontSize: '0.92rem', border: '1px solid #bbb', borderRadius: 6 }}
                    />
                    <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.1"
                        value={count2}
                        onChange={e => { setCount2(e.target.value); setSavedMsg(null); }}
                        placeholder={countMode === 'manual_2x' ? '計測2 (例: 27)' : '計測2'}
                        style={{ flex: 1, minWidth: 0, padding: '6px 8px', fontSize: '0.92rem', border: '1px solid #bbb', borderRadius: 6 }}
                    />
                </div>
                {countCalc && (
                    <div style={{ marginTop: 6, padding: '6px 8px', background: THEME_BG, borderRadius: 6, fontSize: '0.8rem', color: '#222', lineHeight: 1.55 }}>
                        <div>
                            濃度：<strong>{format3(countCalc.conc1e5PerMl)}×10<sup>5</sup> cells/mL</strong>（{format3(countCalc.conc1e4PerMl)}×10<sup>4</sup> /mL）
                        </div>
                        <div>
                            総細胞数（{formatMl(resuspendMl)} mL）：<strong>{format3(countCalc.totalCells1e4)}×10<sup>4</sup></strong> ／ 1本（100 µL）：<strong style={{ color: THEME_COLOR }}>{format3(countCalc.cellsPerTube1e4)}×10<sup>4</sup> cells</strong>
                        </div>
                    </div>
                )}
            </div>

            {/* 調製レシピサマリー */}
            <div style={{ background: '#f8f9fa', borderRadius: 6, padding: '8px 10px', fontSize: '0.8rem', color: '#333', lineHeight: 1.65, marginBottom: 8 }}>
                <div>
                    ① 回収：トリプシン <strong>500 µL/枚</strong>（37℃ 3分）→ PBS <strong>4 mL × {dishCount} 枚 ({dishCount * 4} mL)</strong> → 1500 rpm・3分
                </div>
                <div>
                    ② 分注：PBS <strong>{formatMl(resuspendMl)} mL</strong> 懸濁 → エッペン <strong>{tubeCount} 本 × 100 µL</strong> → 300 g・5分・吸引
                </div>
                <div style={{ color: THEME_COLOR, fontWeight: 'bold' }}>
                    ③ Fc 1:100：Fc <strong>{fcStockUl.toFixed(1)} µL</strong> ＋ PBS <strong>{fcPbsUl.toFixed(1)} µL</strong>（計 {fcTotalUl} µL）→ 各 <strong>10 µL</strong>（4℃ 15分）
                </div>
                <div style={{ color: THEME_COLOR, fontWeight: 'bold' }}>
                    ④ 抗体 1:100：{antibodyCount} 種それぞれ <strong>1 µL ＋ PBS 99 µL</strong>（100 µL）→ 各 <strong>50 µL</strong>（4℃ 30分）
                </div>
                <div>
                    ⑤ 仕上げ：300 g・5分 → 上清吸引 → <strong>PBS 50 µL / 本</strong> に懸濁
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
                                        {t.channel} ／ {t.cat} ／ {t.dilution}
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
                    placeholder="メモ（ロット・機器等）"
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
                {isSaving ? '保存中…' : '📝 FACS カウント・条件を記録'}
            </button>
            {savedMsg && (
                <div style={{ fontSize: '0.78rem', color: '#2e7d32', marginTop: 6 }}>✓ {savedMsg}</div>
            )}
        </div>
    );

    return <ProtocolTimerPage config={config} extraPanel={extraPanel} />;
}

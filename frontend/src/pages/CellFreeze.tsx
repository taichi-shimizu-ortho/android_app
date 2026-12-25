import { useEffect, useMemo, useState } from 'react';
import { addDoc, collection } from 'firebase/firestore';

import ProtocolTimerPage, { type ProtocolTimerConfig } from '../components/ProtocolTimerPage';
import { db, isFirebaseConfigured } from '../firebase';

const PROTOCOL_NAME = '細胞凍結';
const THEME_COLOR = '#00838f';
const THEME_BG = '#e0f7fa';
const THEME_BORDER = '#80deea';
const CALC_STORAGE_KEY = 'cellFreezeCalc_v1';

// φ60mm シャーレ基準（2026-12-25 改変プロトコル + 緩徐凍結）
const TRYPSIN_PER_DISH_UL = 500;
const NEUTRALIZE_PER_DISH_ML = 4;
const TARGET_SUSP_PER_VIAL_UL = 500;
const DMSO_MEDIA_PER_VIAL_ML = 1.0;
const FINAL_VOL_PER_VIAL_ML = 1.5;
const FINAL_DMSO_PCT = 5;
const STOCK_DMSO_PCT = 7.5; // 1.0 mL の 7.5% DMSO 培地 + 0.5 mL 細胞懸濁液 = 1.5 mL (最終 5.0% DMSO)
const RECOMMENDED_MIN_1E6 = 0.5;
const RECOMMENDED_MAX_1E6 = 1.2;

type CountUnit = '1e6' | '1e4';

function format3(value: number): string {
    if (!Number.isFinite(value) || value === 0) return '0';
    return value.toPrecision(3);
}

function formatMl(value: number): string {
    return Number(value.toFixed(2)).toString();
}

interface SavedFreezeCalc {
    dishCount: number;
    resuspendMl: number;
    countUnit: CountUnit;
    concInput: string;
    vials: number;
    sampleLabel: string;
}

function loadSaved(): SavedFreezeCalc {
    try {
        const raw = localStorage.getItem(CALC_STORAGE_KEY);
        if (raw) {
            const p = JSON.parse(raw);
            return {
                dishCount: typeof p.dishCount === 'number' && p.dishCount >= 1 && p.dishCount <= 12 ? Math.floor(p.dishCount) : 3,
                resuspendMl: typeof p.resuspendMl === 'number' && p.resuspendMl >= 0.5 && p.resuspendMl <= 5 ? p.resuspendMl : 1.0,
                countUnit: p.countUnit === '1e4' ? '1e4' : '1e6',
                concInput: typeof p.concInput === 'string' ? p.concInput : '',
                vials: typeof p.vials === 'number' && p.vials >= 1 && p.vials <= 12 ? Math.floor(p.vials) : 2,
                sampleLabel: typeof p.sampleLabel === 'string' ? p.sampleLabel : '',
            };
        }
    } catch (e) {
        console.warn('Failed to load cell freeze calculator input', e);
    }
    return {
        dishCount: 3,
        resuspendMl: 1.0,
        countUnit: '1e6',
        concInput: '',
        vials: 2,
        sampleLabel: '',
    };
}

function buildConfig(params: {
    dishCount: number;
    resuspendMl: number;
    vials: number;
    suspPerVialUl: number;
    topUpMediumUl: number;
    cellsPerVial1e6: number | null;
    finalConc1e5PerMl: number | null;
}): ProtocolTimerConfig {
    const {
        dishCount,
        resuspendMl,
        vials,
        suspPerVialUl,
        topUpMediumUl,
        cellsPerVial1e6,
        finalConc1e5PerMl,
    } = params;

    const trypsinTotalUl = dishCount * TRYPSIN_PER_DISH_UL;
    const neutralizeTotalMl = dishCount * NEUTRALIZE_PER_DISH_ML;
    const poolNote = neutralizeTotalMl < 20
        ? `計 ${neutralizeTotalMl} mL（必要に応じて培養液を追加し計 20 mL 程度へプール）`
        : `計 ${neutralizeTotalMl} mL`;
    const dmsoNeededMl = vials * DMSO_MEDIA_PER_VIAL_ML;
    const dmsoPrepMl = dmsoNeededMl + 1.0; // 予備 1.0 mL 込み
    const dmsoPureUl = Math.round(dmsoPrepMl * 75); // 7.5% = 75 µL/mL
    const dmsoBaseMediaMl = Number((dmsoPrepMl - dmsoPureUl / 1000).toFixed(3));

    const cellsNote = cellsPerVial1e6 !== null && finalConc1e5PerMl !== null
        ? `（約 ${format3(cellsPerVial1e6)}×10⁶ cells/vial、最終濃度 ${format3(finalConc1e5PerMl)}×10⁵ cells/mL）`
        : '';

    let dispenseDesc: string;
    if (Math.abs(suspPerVialUl - TARGET_SUSP_PER_VIAL_UL) < 0.5) {
        dispenseDesc = `クライオチューブ ${vials} 本へ細胞懸濁液を 500 µL ずつ分注し、各バイアルに 7.5% DMSO 凍結液を 1.0 mL 添加して穏やかに混和する（最終液量 ${FINAL_VOL_PER_VIAL_ML} mL/vial、最終 DMSO ${FINAL_DMSO_PCT}%）${cellsNote}。DMSO 添加後は速やかに次工程へ進む。`;
    } else if (suspPerVialUl < TARGET_SUSP_PER_VIAL_UL) {
        dispenseDesc = `クライオチューブ ${vials} 本へ細胞懸濁液を ${Math.round(suspPerVialUl)} µL ずつ分注し、培養液 ${Math.round(topUpMediumUl)} µL を加えて各 500 µL に揃える。その後 7.5% DMSO 凍結液を 1.0 mL ずつ添加して混和する（最終液量 ${FINAL_VOL_PER_VIAL_ML} mL/vial、最終 DMSO ${FINAL_DMSO_PCT}%）${cellsNote}。`;
    } else {
        dispenseDesc = `現在の設定では 1 本あたり ${Math.round(suspPerVialUl)} µL（>500 µL）となります。最終 5% DMSO を保つため、初回再懸濁液量を ${formatMl(vials * 0.5)} mL に調整して 500 µL ずつ分注し、7.5% DMSO 凍結液 1.0 mL を添加してください${cellsNote}。`;
    }

    return {
        protocol_name: PROTOCOL_NAME,
        page_title: '細胞凍結（緩徐凍結保存）',
        notification_title: '細胞凍結 タイマー完了',
        storage_key: 'cellFreezeTimerState_v1',
        recording_key: 'cellFreezeRecording',
        theme_color: THEME_COLOR,
        theme_bg: THEME_BG,
        theme_border: THEME_BORDER,
        prep_title: '📋 準備メモ・重要条件（最終 5% DMSO・緩徐凍結）',
        prep_notes: [
            {
                label: '緩徐凍結の厳守（最重要）',
                text: '必ず Mr. Frosty / BICELL 等の緩徐凍結容器（約 −1℃/min）を用いて −80℃ で一晩凍結してから液体窒素（LN₂）へ移送する。液体窒素への直接投入は細胞内氷晶形成により生存率が低下するため禁止。',
                highlight: true,
            },
            {
                label: '凍結液条件（最終 5% DMSO）',
                text: `細胞懸濁液 500 µL ＋ 7.5% DMSO 含有培養液 1.0 mL ＝ 最終液量 1.5 mL / vial（最終 DMSO 5.0%）。目安細胞数：0.5〜1.0×10⁶ cells/vial（実績 1.2×10⁶ cells/vial まで許容）。※参考：SOP P1 標準は FBS 90% + DMSO 10%。`,
            },
            {
                label: '今回の準備物',
                text: `φ60mm シャーレ ${dishCount} 枚（P2〜P3 推奨）、PBS、Trypsin-EDTA ${trypsinTotalUl} µL（500 µL×${dishCount}）、完全培地（中和回収 ${neutralizeTotalMl} mL〜20 mL ＋ 再懸濁 ${formatMl(resuspendMl)} mL）、50 mL チューブ 1 本、クライオチューブ ${vials} 本、7.5% DMSO 凍結液 ${formatMl(dmsoNeededMl)} mL（予備込 ${formatMl(dmsoPrepMl)} mL）、緩徐凍結容器（Mr. Frosty / BICELL）、耐冷油性ペン。`,
            },
            {
                label: 'BSL-2・ラベリング',
                text: 'ヒト由来細胞は BSL-2 で取り扱い、バイアルには匿名化ドナーID・採取部位・Passage・細胞数/vial・日付を耐冷ペンで記入する（個人識別情報は不可）。',
            },
        ],
        days: [
            {
                day: 1,
                title: 'Day 0：回収・緩徐凍結',
                steps: [
                    {
                        num: 1,
                        name: '事前準備・バイアルラベリング',
                        time_seconds: 0,
                        reagent: `クライオチューブ ${vials} 本 / 緩徐凍結容器`,
                        protocol_tag: '準備',
                        description: `クライオチューブ ${vials} 本に匿名化ドナーID・部位・Passage・日付を耐冷ペンで記入する。Mr. Frosty（イソプロパノール量確認）または BICELL を準備し、7.5% DMSO 凍結液（必要量 ${formatMl(dmsoNeededMl)} mL＋予備）を用意する。`,
                    },
                    {
                        num: 2,
                        name: '培地除去・PBS 2回洗浄',
                        time_seconds: 0,
                        reagent: `PBS × 2 回（φ60mm × ${dishCount} 枚）`,
                        protocol_tag: '洗浄',
                        description: `対象シャーレ（φ60mm × ${dishCount} 枚）の培地を吸引除去し、PBS で 2 回洗浄して血清成分を除去する。`,
                    },
                    {
                        num: 3,
                        name: 'トリプシン剥離',
                        time_seconds: 5 * 60,
                        temp: '37℃',
                        reagent: `Trypsin-EDTA 500 µL/枚（計 ${trypsinTotalUl} µL）`,
                        adjustable: true,
                        protocol_tag: '剥離',
                        description: `各シャーレに Trypsin-EDTA を 500 µL ずつ加え、37℃ で 5 分間インキュベートする（2〜5 分を目安に顕微鏡で細胞が丸く浮いたことを確認）。`,
                    },
                    {
                        num: 4,
                        name: '中和・50 mL チューブへプール回収',
                        time_seconds: 0,
                        reagent: `培養液 4 mL/枚（${poolNote}）`,
                        protocol_tag: '回収',
                        description: `各シャーレに完全培地 4 mL ずつ加えてトリプシンを中和・ピペッティング回収し、${dishCount} 枚分をまとめて 50 mL チューブ 1 本へプールする（${poolNote}）。`,
                    },
                    {
                        num: 5,
                        name: '遠心分離・上清吸引',
                        time_seconds: 5 * 60,
                        reagent: '300 × g / 5 min',
                        adjustable: true,
                        protocol_tag: '遠心',
                        description: '300 × g で 5 分間遠心する。遠心後、ペレットを確認して上清を丁寧に吸引除去する。',
                    },
                    {
                        num: 6,
                        name: '再懸濁・細胞数カウント',
                        time_seconds: 0,
                        reagent: `培養液 ${formatMl(resuspendMl)} mL`,
                        protocol_tag: 'カウント',
                        description: `細胞ペレットに完全培地 ${formatMl(resuspendMl)} mL を加えて均一に再懸濁する。細胞数（および可能なら Trypan Blue 生細胞率）を測定し、上の計算機へ入力してバイアル本数・細胞数を確認する。`,
                    },
                    {
                        num: 7,
                        name: `分注・DMSO 凍結液添加（${vials} 本）`,
                        time_seconds: 0,
                        reagent: `懸濁液 ${Math.round(suspPerVialUl)} µL ＋ 7.5% DMSO 培地 1.0 mL（計 1.5 mL・最終 5% DMSO）`,
                        protocol_tag: '凍結液',
                        description: dispenseDesc,
                    },
                    {
                        num: 8,
                        name: '緩徐凍結（−80℃ で一晩）',
                        time_seconds: 0,
                        temp: '−80℃（一晩 / 12–24h）',
                        reagent: 'Mr. Frosty / BICELL（約 −1℃/min）',
                        protocol_tag: '緩徐凍結',
                        description: 'バイアルのキャップを確実に締め、緩徐凍結容器（Mr. Frosty / BICELL 等）にセットして −80℃ ディープフリーザーで一晩（12〜24 時間）緩徐凍結する。※液体窒素へ直接投入しないこと！',
                    },
                ],
            },
            {
                day: 2,
                title: '翌日：LN₂ 移送・保管',
                steps: [
                    {
                        num: 1,
                        name: '−80℃ から緩徐凍結容器を取り出し',
                        time_seconds: 0,
                        temp: '−80℃ → LN₂',
                        protocol_tag: '移送準備',
                        description: '一晩（12〜24 時間）以上緩徐凍結したバイアルを −80℃ から取り出す。耐冷手袋・保護メガネを着用し、温度上昇を防ぐため速やかに作業する。',
                    },
                    {
                        num: 2,
                        name: '液体窒素（LN₂）タンクへ収納',
                        time_seconds: 0,
                        temp: '液体窒素（−196℃）',
                        reagent: `バイアル ${vials} 本`,
                        protocol_tag: '長期保管',
                        description: `あらかじめ決めた液体窒素タンクのラック・ボックス位置へ ${vials} 本を速やかに収納する。`,
                    },
                    {
                        num: 3,
                        name: '保管位置・凍結条件の最終記録',
                        time_seconds: 0,
                        protocol_tag: '記録',
                        description: 'タンク / ラック / ボックス位置、バイアル ID、1 本あたり細胞数（×10⁶ cells）、最終 DMSO 5%・緩徐凍結実施を上の記録ボタンおよび保管台帳へ記録する。',
                        app_link: '/thaw/',
                        app_link_label: '解凍時のプロトコル（細胞解凍）を見る',
                    },
                ],
            },
            {
                day: 3,
                title: '凍結液レシピ (5% DMSO)',
                steps: [
                    {
                        num: 1,
                        name: `調製総量の確認（${vials} 本＋予備 1 本＝${formatMl(dmsoPrepMl)} mL）`,
                        time_seconds: 0,
                        reagent: `7.5% DMSO 凍結液 計 ${formatMl(dmsoPrepMl)} mL`,
                        description: `1 バイアルあたり 1.0 mL 使用するため、${vials} 本分（${formatMl(dmsoNeededMl)} mL）＋予備 1.0 mL ＝ 計 ${formatMl(dmsoPrepMl)} mL を調製する。`,
                    },
                    {
                        num: 2,
                        name: '培養液（ベース）の分注',
                        time_seconds: 0,
                        reagent: `完全培地 ${dmsoBaseMediaMl} mL`,
                        description: `滅菌チューブに完全培地（α-MEM + 10% FBS + 1% P/S）を ${dmsoBaseMediaMl} mL 入れる（1.0 mL 調製あたり 925 µL）。`,
                    },
                    {
                        num: 3,
                        name: 'DMSO 添加・混和・冷却',
                        time_seconds: 0,
                        temp: '4℃ 冷却推奨',
                        reagent: `DMSO ${dmsoPureUl} µL（終濃度 ${STOCK_DMSO_PCT}%）`,
                        description: `滅菌 DMSO を ${dmsoPureUl} µL 加えてよく混和する（1.0 mL あたり 75 µL ＝ ${STOCK_DMSO_PCT}%）。細胞懸濁液 500 µL と 1.0 mL を混ぜることで最終液量 1.5 mL 中の DMSO がちょうど ${FINAL_DMSO_PCT}.0%（75 µL / 1500 µL）になる。`,
                    },
                    {
                        num: 4,
                        name: 'SOP P1 標準法との違い（参考）',
                        time_seconds: 0,
                        optional: true,
                        reagent: '参考: FBS 90% + DMSO 10%',
                        description: '公式 SOP Protocol 1 (Sec. 14.2) は「FBS 90% + DMSO 10%」で 1.0 mL/vial に直接懸濁する仕様。本アプリは 2026-12-25 改変プロトコル（最終 5% DMSO、総量 1.5 mL/vial、医科歯科大参考濃度）＋緩徐凍結を採用している。',
                    },
                ],
            },
        ],
    };
}

export default function CellFreeze() {
    const initial = useMemo(() => loadSaved(), []);
    const [dishCount, setDishCount] = useState<number>(initial.dishCount);
    const [resuspendMl, setResuspendMl] = useState<number>(initial.resuspendMl);
    const [countUnit, setCountUnit] = useState<CountUnit>(initial.countUnit);
    const [concInput, setConcInput] = useState<string>(initial.concInput);
    const [vials, setVials] = useState<number>(initial.vials);
    const [sampleLabel, setSampleLabel] = useState<string>(initial.sampleLabel);
    const [locationNotes, setLocationNotes] = useState<string>('');
    const [isSaving, setIsSaving] = useState<boolean>(false);
    const [savedMsg, setSavedMsg] = useState<string | null>(null);

    useEffect(() => {
        try {
            localStorage.setItem(CALC_STORAGE_KEY, JSON.stringify({
                dishCount,
                resuspendMl,
                countUnit,
                concInput,
                vials,
                sampleLabel,
            }));
        } catch (e) {
            console.warn('Failed to save cell freeze calculator input', e);
        }
    }, [dishCount, resuspendMl, countUnit, concInput, vials, sampleLabel]);

    const rawConc = parseFloat(concInput);
    const hasConc = Number.isFinite(rawConc) && rawConc > 0;
    const conc1e6PerMl = hasConc ? (countUnit === '1e6' ? rawConc : rawConc / 100) : null;
    const totalCells1e6 = conc1e6PerMl !== null ? conc1e6PerMl * resuspendMl : null;
    const cellsPerVial1e6 = totalCells1e6 !== null ? totalCells1e6 / vials : null;
    const cellsPerVial1e4 = cellsPerVial1e6 !== null ? cellsPerVial1e6 * 100 : null;
    const finalConc1e5PerMl = cellsPerVial1e6 !== null ? (cellsPerVial1e6 * 10) / FINAL_VOL_PER_VIAL_ML : null;

    const suspPerVialUl = (resuspendMl * 1000) / vials;
    const topUpMediumUl = Math.max(0, TARGET_SUSP_PER_VIAL_UL - suspPerVialUl);
    const overSuspLimit = suspPerVialUl > TARGET_SUSP_PER_VIAL_UL + 0.5;
    const lowCellsWarn = cellsPerVial1e6 !== null && cellsPerVial1e6 < RECOMMENDED_MIN_1E6;
    const highCellsWarn = cellsPerVial1e6 !== null && cellsPerVial1e6 > RECOMMENDED_MAX_1E6;

    const dmsoPrepMl = vials * DMSO_MEDIA_PER_VIAL_ML + 1.0;
    const dmsoPureUl = Math.round(dmsoPrepMl * 75);
    const dmsoBaseMediaMl = Number((dmsoPrepMl - dmsoPureUl / 1000).toFixed(3));

    const config = useMemo(
        () => buildConfig({
            dishCount,
            resuspendMl,
            vials,
            suspPerVialUl,
            topUpMediumUl,
            cellsPerVial1e6,
            finalConc1e5PerMl,
        }),
        [dishCount, resuspendMl, vials, suspPerVialUl, topUpMediumUl, cellsPerVial1e6, finalConc1e5PerMl]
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
            sampleLabel.trim() ? `検体: ${sampleLabel.trim()}` : null,
            `φ60mm ${dishCount}枚 → 再懸濁 ${formatMl(resuspendMl)}mL`,
            totalCells1e6 !== null && cellsPerVial1e6 !== null && cellsPerVial1e4 !== null
                ? `総数 ${format3(totalCells1e6)}×10^6 cells → ${vials}本 (${format3(cellsPerVial1e6)}×10^6 = ${format3(cellsPerVial1e4)}×10^4 cells/vial)`
                : `凍結バイアル ${vials}本`,
            `最終1.5mL/vial (最終${FINAL_DMSO_PCT}% DMSO) / 緩徐凍結(−80℃一晩→LN2)`,
            locationNotes.trim() ? `保管/メモ: ${locationNotes.trim()}` : null,
        ].filter(Boolean);

        try {
            await addDoc(collection(db, 'timer_logs'), {
                created_at: now,
                protocol_name: PROTOCOL_NAME,
                day_number: 1,
                step_number: 7,
                step_name: `細胞凍結保存（${vials}本・緩徐凍結）`,
                started_at: now,
                completed_at: now,
                notes: parts.join(' / '),
            });
            const timeStr = new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
            setSavedMsg(`記録一覧に保存しました (${timeStr})`);
        } catch (e) {
            console.error('Failed to log cell freeze record to Firestore', e);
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
                🧊 凍結バイアル・DMSO 計算機（最終 5% DMSO・緩徐凍結）
            </div>

            {/* シャーレ枚数 & 再懸濁液量 */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 135px' }}>
                    <label style={{ display: 'block', fontSize: '0.78rem', color: '#444', marginBottom: 4 }}>
                        回収シャーレ枚数（φ60mm）
                    </label>
                    <div style={{ display: 'flex', gap: 4 }}>
                        {[1, 2, 3, 4, 6].map(n => (
                            <button
                                key={n}
                                type="button"
                                onClick={() => { setDishCount(n); setSavedMsg(null); }}
                                style={{
                                    flex: 1,
                                    padding: '5px 2px',
                                    borderRadius: 6,
                                    border: `1px solid ${dishCount === n ? THEME_COLOR : '#ccc'}`,
                                    background: dishCount === n ? THEME_BG : '#fafafa',
                                    color: dishCount === n ? THEME_COLOR : '#333',
                                    fontWeight: dishCount === n ? 'bold' : 'normal',
                                    fontSize: '0.82rem',
                                    cursor: 'pointer',
                                }}
                            >
                                {n}
                            </button>
                        ))}
                    </div>
                </div>

                <div style={{ flex: '1 1 145px' }}>
                    <label style={{ display: 'block', fontSize: '0.78rem', color: '#444', marginBottom: 4 }}>
                        初回再懸濁液量（培養液）
                    </label>
                    <div style={{ display: 'flex', gap: 4 }}>
                        {[0.5, 1.0, 1.5, 2.0].map(vol => (
                            <button
                                key={vol}
                                type="button"
                                onClick={() => { setResuspendMl(vol); setSavedMsg(null); }}
                                style={{
                                    flex: 1,
                                    padding: '5px 2px',
                                    borderRadius: 6,
                                    border: `1px solid ${resuspendMl === vol ? THEME_COLOR : '#ccc'}`,
                                    background: resuspendMl === vol ? THEME_BG : '#fafafa',
                                    color: resuspendMl === vol ? THEME_COLOR : '#333',
                                    fontWeight: resuspendMl === vol ? 'bold' : 'normal',
                                    fontSize: '0.8rem',
                                    cursor: 'pointer',
                                }}
                            >
                                {vol.toFixed(1)}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {/* 細胞数カウント入力 */}
            <div style={{ marginBottom: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <label style={{ fontSize: '0.78rem', color: '#444' }}>
                        カウント濃度（再懸濁後）
                    </label>
                    <div style={{ display: 'flex', gap: 4 }}>
                        {(['1e6', '1e4'] as const).map(u => (
                            <button
                                key={u}
                                type="button"
                                onClick={() => { setCountUnit(u); setSavedMsg(null); }}
                                style={{
                                    padding: '2px 7px',
                                    fontSize: '0.72rem',
                                    borderRadius: 4,
                                    border: `1px solid ${countUnit === u ? THEME_COLOR : '#ccc'}`,
                                    background: countUnit === u ? THEME_BG : '#fff',
                                    color: countUnit === u ? THEME_COLOR : '#555',
                                    fontWeight: countUnit === u ? 'bold' : 'normal',
                                    cursor: 'pointer',
                                }}
                            >
                                {u === '1e6' ? '×10⁶/mL' : '×10⁴/mL'}
                            </button>
                        ))}
                    </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.1"
                        value={concInput}
                        onChange={e => { setConcInput(e.target.value); setSavedMsg(null); }}
                        placeholder={countUnit === '1e6' ? '例: 2.4' : '例: 240'}
                        style={{ width: 105, padding: '6px 8px', fontSize: '1rem', border: '1px solid #bbb', borderRadius: 6 }}
                    />
                    <span style={{ fontSize: '0.88rem' }}>
                        {countUnit === '1e6' ? <>×10<sup>6</sup> cells/mL</> : <>×10<sup>4</sup> cells/mL</>}
                    </span>
                </div>
            </div>

            {/* バイアル本数選択 */}
            <div style={{ marginBottom: 8 }}>
                <label style={{ display: 'block', fontSize: '0.78rem', color: '#444', marginBottom: 4 }}>
                    凍結バイアル本数（目安：0.5〜1.2 ×10⁶ cells / vial）
                </label>
                <div style={{ display: 'flex', gap: 4 }}>
                    {[1, 2, 3, 4, 5, 6].map(n => {
                        const active = vials === n;
                        const perVial = totalCells1e6 !== null ? totalCells1e6 / n : null;
                        const isOptimal = perVial !== null && perVial >= RECOMMENDED_MIN_1E6 && perVial <= RECOMMENDED_MAX_1E6;
                        return (
                            <button
                                key={n}
                                type="button"
                                onClick={() => { setVials(n); setSavedMsg(null); }}
                                style={{
                                    flex: 1,
                                    padding: '6px 2px',
                                    borderRadius: 6,
                                    border: `1px solid ${active ? THEME_COLOR : isOptimal ? '#4dd0e1' : '#ccc'}`,
                                    background: active ? THEME_COLOR : isOptimal ? THEME_BG : '#fafafa',
                                    color: active ? '#fff' : isOptimal ? THEME_COLOR : '#333',
                                    fontWeight: active || isOptimal ? 'bold' : 'normal',
                                    fontSize: '0.82rem',
                                    cursor: 'pointer',
                                }}
                            >
                                {n}本
                            </button>
                        );
                    })}
                </div>
            </div>

            {overSuspLimit && (
                <div style={{ background: '#fff3e0', borderLeft: '3px solid #f57c00', color: '#e65100', padding: '6px 8px', fontSize: '0.78rem', marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <span>
                        ⚠️ 1本あたり懸濁液が {Math.round(suspPerVialUl)} µL（&gt;500 µL）です。最終 5% DMSO を保つには再懸濁量を {formatMl(vials * 0.5)} mL に調整してください。
                    </span>
                    {vials * 0.5 <= 2.0 && (
                        <button
                            type="button"
                            onClick={() => setResuspendMl(vials * 0.5)}
                            style={{ flexShrink: 0, padding: '4px 8px', fontSize: '0.74rem', borderRadius: 5, border: '1px solid #f57c00', background: '#fff', color: '#e65100', fontWeight: 'bold', cursor: 'pointer' }}
                        >
                            {formatMl(vials * 0.5)} mLへ
                        </button>
                    )}
                </div>
            )}

            {(lowCellsWarn || highCellsWarn) && cellsPerVial1e6 !== null && (
                <div style={{ background: '#fff3e0', borderLeft: '3px solid #f57c00', color: '#e65100', padding: '6px 8px', fontSize: '0.78rem', marginBottom: 8 }}>
                    {lowCellsWarn
                        ? `⚠️ 1本あたり ${format3(cellsPerVial1e6)}×10⁶ cells で目安（0.5×10⁶ 以上）を下回っています。本数を減らすか検討してください。`
                        : `💡 1本あたり ${format3(cellsPerVial1e6)}×10⁶ cells で SOP 目安（0.5〜1.0×10⁶）より多めです。バイアル本数を増やすか、融解時の播種枚数計算にご注意ください。`}
                </div>
            )}

            {/* 計算サマリー */}
            <div style={{
                background: '#f8f9fa',
                borderRadius: 6,
                padding: '8px 10px',
                fontSize: '0.8rem',
                color: '#333',
                lineHeight: 1.65,
                marginBottom: 8,
            }}>
                <div>
                    ① 回収：Trypsin <strong>{dishCount * TRYPSIN_PER_DISH_UL} µL</strong>（500 µL×{dishCount}）→ 培地 <strong>{dishCount * NEUTRALIZE_PER_DISH_ML} mL</strong>（必要に応じ20 mLへプール）→ 300 g・5分
                </div>
                {totalCells1e6 !== null && cellsPerVial1e6 !== null && cellsPerVial1e4 !== null && finalConc1e5PerMl !== null && (
                    <div style={{ color: THEME_COLOR, fontWeight: 'bold' }}>
                        ② 細胞数：総計 <strong>{format3(totalCells1e6)}×10⁶</strong> → <strong>{format3(cellsPerVial1e6)}×10⁶</strong>（{format3(cellsPerVial1e4)}×10⁴）cells / vial（最終 {format3(finalConc1e5PerMl)}×10⁵ /mL）
                    </div>
                )}
                <div style={{ color: THEME_COLOR, fontWeight: 'bold' }}>
                    ③ 分注：{vials} 本へ各 <strong>{Math.round(suspPerVialUl)} µL</strong>
                    {topUpMediumUl >= 1 ? <> ＋ 培地 {Math.round(topUpMediumUl)} µL</> : null}
                    {' '}＋ 7.5% DMSO 培地 <strong>1.0 mL</strong> ＝ 最終 <strong>1.5 mL / vial（5% DMSO）</strong>
                </div>
                <div>
                    ④ 7.5% DMSO 凍結液（予備込 {formatMl(dmsoPrepMl)} mL）：DMSO <strong>{dmsoPureUl} µL</strong> ＋ 培養液 <strong>{dmsoBaseMediaMl} mL</strong>
                </div>
                <div>
                    ⑤ 凍結：<strong>Mr. Frosty / BICELL → −80℃ 一晩（緩徐凍結）→ 翌日 LN₂</strong>
                </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
                <input
                    type="text"
                    value={sampleLabel}
                    onChange={e => setSampleLabel(e.target.value)}
                    placeholder="検体（例: 02 fossa MSC P3）"
                    style={{ width: '100%', boxSizing: 'border-box', padding: '6px 8px', fontSize: '0.84rem', border: '1px solid #bbb', borderRadius: 6 }}
                />
                <input
                    type="text"
                    value={locationNotes}
                    onChange={e => setLocationNotes(e.target.value)}
                    placeholder="LN₂ ラック/Box・メモ"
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
                {isSaving ? '保存中…' : '📝 凍結保存を記録'}
            </button>
            {savedMsg && (
                <div style={{ fontSize: '0.78rem', color: '#2e7d32', marginTop: 6 }}>✓ {savedMsg}</div>
            )}
        </div>
    );

    return <ProtocolTimerPage config={config} extraPanel={panel} />;
}

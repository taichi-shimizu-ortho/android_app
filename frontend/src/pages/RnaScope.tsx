import { useState, useEffect, useRef } from 'react';
import { addDoc, collection } from 'firebase/firestore';

import { db, isFirebaseConfigured } from '../firebase';
import './Timer.css';

interface RnaScopeStep {
    name: string;
    time_seconds: number;
    temp?: string;
    reagent?: string;
    optional?: boolean;
    adjustable?: boolean;
    description: string;
}

interface RnaScopeDay {
    day: number;
    title: string;
    steps: RnaScopeStep[];
}

const protocolData: { protocol_name: string; days: RnaScopeDay[] } = {
    protocol_name: 'RNAscope 2.5 HD RED',
    days: [
        {
            day: 1,
            title: '1日目：前処理・Hyb',
            steps: [
                {
                    name: 'ベイキング',
                    time_seconds: 60 * 60,
                    temp: '60℃',
                    optional: true,
                    description: '脱パラ効率を上げ、切片の剥離防止に有効（ハイブリオーブン / 乾燥機等）。※その後、乾燥剤を入れ埃が被らないようにして室温で〜1週間ストップポイント可。'
                },
                {
                    name: '脱パラフィン：キシレン 1/2',
                    time_seconds: 5 * 60,
                    temp: '室温',
                    reagent: 'キシレン',
                    description: '試薬は新しいものを使用（日常の脱パラプロトコルでも可）。染色バット・金属ラック等。'
                },
                {
                    name: '脱パラフィン：キシレン 2/2',
                    time_seconds: 5 * 60,
                    temp: '室温',
                    reagent: 'キシレン',
                    description: '試薬は新しいものを使用。'
                },
                {
                    name: '脱パラフィン：100% エタノール 1/2',
                    time_seconds: 2 * 60,
                    temp: '室温',
                    reagent: '100% エタノール',
                    description: '試薬は新しいものを使用。'
                },
                {
                    name: '脱パラフィン：100% エタノール 2/2',
                    time_seconds: 2 * 60,
                    temp: '室温',
                    reagent: '100% エタノール',
                    description: '試薬は新しいものを使用。'
                },
                {
                    name: '乾燥（脱パラ後）',
                    time_seconds: 5 * 60,
                    temp: '室温',
                    description: '室温で5分乾燥させる。'
                },
                {
                    name: 'POD失活：過酸化水素 (H2O2)',
                    time_seconds: 10 * 60,
                    temp: '室温',
                    reagent: 'Hydrogen Peroxide',
                    description: '内在性ペルオキシダーゼ（POD）の失活。H2O2が切片上で拡がりにくい場合はチップ・カバーガラス・パラフィルム等を使用。'
                },
                {
                    name: '洗浄（POD失活後 ×2）',
                    time_seconds: 0,
                    temp: '室温',
                    reagent: '蒸留水〜超純水',
                    description: '切片の剥離がないことを確認しながら、上下3〜5回を2回洗浄する。'
                },
                {
                    name: '賦活化液によるボイル',
                    time_seconds: 15 * 60,
                    temp: '98〜102℃',
                    reagent: '1× Target Retrieval Buffer',
                    adjustable: true,
                    description: '一旦温度が下がるので、再度98〜102℃に上がってから時間を測る。目安：500mLビーカーで350mL準備（アルミ箔/ラップで蒸発防止）。＜条件検討：反応時間＞'
                },
                {
                    name: '洗浄（賦活化後 ×2）',
                    time_seconds: 0,
                    temp: '室温',
                    reagent: '蒸留水〜超純水',
                    description: '切片の剥離やダメージの程度を確認しながら、上下3〜5回を2回洗浄する。'
                },
                {
                    name: '脱水：100% エタノール',
                    time_seconds: 3 * 60,
                    temp: '室温',
                    reagent: '100% エタノール',
                    description: '脱水処理。'
                },
                {
                    name: '乾燥（賦活化後）',
                    time_seconds: 5 * 60,
                    temp: '室温',
                    description: '室温やドライヤーなど、任意の方法で乾燥させる。'
                },
                {
                    name: '＊ベイキング（剥離防止）',
                    time_seconds: 30 * 60,
                    temp: '60℃',
                    optional: true,
                    adjustable: true,
                    description: '〜30分。切片の剥離防止に有効（ハイブリオーブン / 乾燥機等）。'
                },
                {
                    name: '疎水バリア作成',
                    time_seconds: 5 * 60,
                    temp: '室温',
                    reagent: 'ImmEdge Hydrophobic Barrier Pen',
                    description: '指定のペン以外ではインクが溶けやすい。※インクが乾くまで〜O/N（室温）のストップポイント可。'
                },
                {
                    name: 'プロテアーゼ処理',
                    time_seconds: 30 * 60,
                    temp: '40℃',
                    reagent: 'Protease Plus',
                    adjustable: true,
                    description: 'ハイブリオーブンで40℃維持。＜条件検討：反応時間＞ 並行してプローブのプレヒート（40℃、15分）を行う。'
                },
                {
                    name: '洗浄（プロテアーゼ後 ×2）',
                    time_seconds: 0,
                    temp: '室温',
                    reagent: '蒸留水〜超純水',
                    description: 'プロテアーゼによる切片のダメージの有無を確認しながら、上下3〜5回を2回洗浄する。'
                },
                {
                    name: 'ハイブリダイゼーション',
                    time_seconds: 120 * 60,
                    temp: '40℃',
                    reagent: '各プローブ',
                    description: 'ハイブリオーブンで40℃、2時間反応させる。'
                },
                {
                    name: '洗浄（1× wash buffer）',
                    time_seconds: 2 * 60,
                    temp: '室温',
                    reagent: '1× wash buffer',
                    description: '洗浄バッファーは蒸留水/超純水で50倍希釈。希釈前に析出の有無を確認（数か月保存可能）。'
                },
                {
                    name: 'ストップポイント（5×SSC O/N）',
                    time_seconds: 0,
                    temp: '室温',
                    reagent: '5× SSC',
                    optional: true,
                    description: 'O/N保存（1日で続ける場合はスキップして2日目へ）。20×SSC調製：水800mLにNaCl 175.3g＋クエン酸Na 88.2g → 1M HClでpH 7.0 → 1Lメスアップ → オートクレーブ滅菌。'
                }
            ]
        },
        {
            day: 2,
            title: '2日目：増幅・発色・封入',
            steps: [
                {
                    name: '洗浄（1× wash buffer）',
                    time_seconds: 2 * 60,
                    temp: '室温',
                    reagent: '1× wash buffer',
                    description: '洗浄後、洗浄液をしっかり除く（綿棒・キムタオル/キムワイプ等）。乾燥・剥離に注意。'
                },
                {
                    name: 'AMP1',
                    time_seconds: 30 * 60,
                    temp: '40℃',
                    reagent: 'AMP1',
                    description: 'ハイブリオーブンで40℃、30分反応。'
                },
                {
                    name: '洗浄（AMP1後 1/2）',
                    time_seconds: 2 * 60,
                    temp: '室温',
                    reagent: '1× wash buffer',
                    description: '洗浄後、洗浄液をしっかり除く。乾燥・剥離に注意。'
                },
                {
                    name: '洗浄（AMP1後 2/2）',
                    time_seconds: 2 * 60,
                    temp: '室温',
                    reagent: '1× wash buffer',
                    description: '洗浄後、洗浄液をしっかり除く。乾燥・剥離に注意。'
                },
                {
                    name: 'AMP2',
                    time_seconds: 15 * 60,
                    temp: '40℃',
                    reagent: 'AMP2',
                    description: 'ハイブリオーブンで40℃、15分反応。'
                },
                {
                    name: '洗浄（AMP2後 1/2）',
                    time_seconds: 2 * 60,
                    temp: '室温',
                    reagent: '1× wash buffer',
                    description: '洗浄後、洗浄液をしっかり除く。乾燥・剥離に注意。'
                },
                {
                    name: '洗浄（AMP2後 2/2）',
                    time_seconds: 2 * 60,
                    temp: '室温',
                    reagent: '1× wash buffer',
                    description: '洗浄後、洗浄液をしっかり除く。乾燥・剥離に注意。'
                },
                {
                    name: 'AMP3',
                    time_seconds: 30 * 60,
                    temp: '40℃',
                    reagent: 'AMP3',
                    description: 'ハイブリオーブンで40℃、30分反応。'
                },
                {
                    name: '洗浄（AMP3後 1/2）',
                    time_seconds: 2 * 60,
                    temp: '室温',
                    reagent: '1× wash buffer',
                    description: '洗浄後、洗浄液をしっかり除く。乾燥・剥離に注意。'
                },
                {
                    name: '洗浄（AMP3後 2/2）',
                    time_seconds: 2 * 60,
                    temp: '室温',
                    reagent: '1× wash buffer',
                    description: '洗浄後、洗浄液をしっかり除く。乾燥・剥離に注意。'
                },
                {
                    name: 'AMP4',
                    time_seconds: 15 * 60,
                    temp: '40℃',
                    reagent: 'AMP4',
                    description: 'ハイブリオーブンで40℃、15分反応。'
                },
                {
                    name: '洗浄（AMP4後 1/2）',
                    time_seconds: 2 * 60,
                    temp: '室温',
                    reagent: '1× wash buffer',
                    description: '洗浄後、洗浄液をしっかり除く。乾燥・剥離に注意。'
                },
                {
                    name: '洗浄（AMP4後 2/2）',
                    time_seconds: 2 * 60,
                    temp: '室温',
                    reagent: '1× wash buffer',
                    description: '洗浄後、洗浄液をしっかり除く。乾燥・剥離に注意。'
                },
                {
                    name: 'AMP5',
                    time_seconds: 30 * 60,
                    temp: '室温',
                    reagent: 'AMP5',
                    adjustable: true,
                    description: '室温。反応時間を延長するとシグナル増強。＜条件検討：反応時間＞'
                },
                {
                    name: '洗浄（AMP5後 1/2）',
                    time_seconds: 2 * 60,
                    temp: '室温',
                    reagent: '1× wash buffer',
                    description: '洗浄後、洗浄液をしっかり除く。乾燥・剥離に注意。'
                },
                {
                    name: '洗浄（AMP5後 2/2）',
                    time_seconds: 2 * 60,
                    temp: '室温',
                    reagent: '1× wash buffer',
                    description: '洗浄後、洗浄液をしっかり除く。乾燥・剥離に注意。'
                },
                {
                    name: 'AMP6',
                    time_seconds: 15 * 60,
                    temp: '室温',
                    reagent: 'AMP6',
                    description: '室温で15分反応。'
                },
                {
                    name: '洗浄（AMP6後 1/2）',
                    time_seconds: 2 * 60,
                    temp: '室温',
                    reagent: '1× wash buffer',
                    description: '洗浄後、洗浄液をしっかり除く。乾燥・剥離に注意。'
                },
                {
                    name: '洗浄（AMP6後 2/2）',
                    time_seconds: 2 * 60,
                    temp: '室温',
                    reagent: '1× wash buffer',
                    description: '洗浄後、洗浄液をしっかり除く。乾燥・剥離に注意。'
                },
                {
                    name: '発色：Fast Red',
                    time_seconds: 10 * 60,
                    temp: '室温',
                    reagent: 'Fast Red-A : Fast Red-B = 60 : 1',
                    description: '基質液調製（RED-A : RED-B = 60 : 1）。混合後は3〜5分以内に使用する。'
                },
                {
                    name: '洗浄（発色後）',
                    time_seconds: 0,
                    temp: '室温',
                    reagent: '蒸留水〜超純水',
                    description: '流水で洗浄する。'
                },
                {
                    name: '対比染色（50% Gill\'s ヘマトキシリン）',
                    time_seconds: 30,
                    temp: '室温',
                    reagent: '50% Gill\'s ヘマトキシリン',
                    adjustable: true,
                    description: '〜30秒。視野が明るく観察しやすいためGillを推奨（※ヘマトキシリンが落ちにくいので専用バットを用意するとよい）。'
                },
                {
                    name: '洗浄（対比染色後）',
                    time_seconds: 0,
                    temp: '室温',
                    reagent: '水道水',
                    description: '流水で洗浄する。'
                },
                {
                    name: 'アンモニア水（ブルーイング）',
                    time_seconds: 0,
                    temp: '室温',
                    reagent: '0.02% アンモニア水',
                    optional: true,
                    description: 'アルカリで青味を出すため（bluing）。炭酸リチウムも可。Fast Redの染まりが悪い時はスキップ。'
                },
                {
                    name: '洗浄（アンモニア水後）',
                    time_seconds: 0,
                    temp: '室温',
                    reagent: '水道水',
                    description: '流水で洗浄する。'
                },
                {
                    name: '乾燥（封入前）',
                    time_seconds: 15 * 60,
                    temp: '60℃',
                    adjustable: true,
                    description: '15〜30分（乾燥機・オーブン）。エタノール脱水の代わり（Fast Redがエタノールに溶けてしまうため）。'
                },
                {
                    name: 'キシレン浸漬',
                    time_seconds: 0,
                    temp: '室温',
                    reagent: 'キシレン',
                    description: '封入剤をなじませるため、一瞬（〜2秒）だけつけるもしくはたらす。'
                },
                {
                    name: '封入',
                    time_seconds: 0,
                    temp: '室温',
                    reagent: 'EcoMount / Vectamount',
                    description: 'マイクロピペット・カバーガラス・キムタオル・マッペ等で封入する。'
                }
            ]
        }
    ]
};

const STORAGE_KEY = 'rnaScopeRedTimerState';
const RECORDING_KEY = 'rnaScopeRedRecording';
const THEME_COLOR = '#c62828';
const THEME_BG = '#ffebee';
const THEME_BORDER = '#ffcdd2';

function formatDurationBadge(seconds: number): string {
    if (seconds <= 0) return '';
    if (seconds < 60) return `${seconds}秒`;
    if (seconds % 60 === 0) {
        const mins = seconds / 60;
        return mins >= 60 && mins % 60 === 0 ? `${mins / 60}時間` : `${mins}分`;
    }
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}分${s}秒`;
}

export default function RnaScope() {
    const [currentDayIndex, setCurrentDayIndex] = useState(0);
    const [currentStepIdx, setCurrentStepIdx] = useState(0);
    const [remaining, setRemaining] = useState(protocolData.days[0].steps[0].time_seconds);
    const [isRunning, setIsRunning] = useState(false);
    const [isPaused, setIsPaused] = useState(false);
    const [showNotifBanner, setShowNotifBanner] = useState(false);
    const [showPrepInfo, setShowPrepInfo] = useState(false);
    const [lastLoggedMsg, setLastLoggedMsg] = useState<string | null>(null);

    const [isRecording, setIsRecording] = useState(() => {
        return localStorage.getItem(RECORDING_KEY) === 'true';
    });

    const timerRef = useRef<number | null>(null);
    const stepStartedAtRef = useRef<string | null>(null);

    const toggleRecording = () => {
        setIsRecording(prev => {
            const next = !prev;
            localStorage.setItem(RECORDING_KEY, next.toString());
            return next;
        });
    };

    // Load from localStorage on mount
    useEffect(() => {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
            try {
                const parsed = JSON.parse(saved);
                const dayIdx = Math.min(parsed.day ?? 0, protocolData.days.length - 1);
                const maxSteps = protocolData.days[dayIdx].steps.length;
                const stepIdx = Math.min(parsed.step ?? 0, maxSteps);
                setCurrentDayIndex(dayIdx);
                setCurrentStepIdx(stepIdx);
                stepStartedAtRef.current = parsed.startedAt ?? null;

                if (parsed.endTime) {
                    const now = Date.now();
                    if (parsed.endTime > now) {
                        setRemaining(Math.ceil((parsed.endTime - now) / 1000));
                        setIsRunning(true);
                        setIsPaused(false);
                    } else {
                        setRemaining(0);
                        setIsRunning(false);
                        setIsPaused(false);
                    }
                } else if (parsed.pausedRemaining !== null && parsed.pausedRemaining !== undefined) {
                    setRemaining(parsed.pausedRemaining);
                    setIsRunning(false);
                    setIsPaused(true);
                } else if (stepIdx < maxSteps) {
                    setRemaining(protocolData.days[dayIdx].steps[stepIdx].time_seconds);
                } else {
                    setRemaining(0);
                }
            } catch (e) {
                console.error('Failed to parse saved state', e);
            }
        }
    }, []);

    // Timer interval effect
    useEffect(() => {
        if (isRunning && remaining > 0) {
            if (timerRef.current) clearInterval(timerRef.current);
            const endTime = Date.now() + remaining * 1000;
            if (!stepStartedAtRef.current) {
                stepStartedAtRef.current = new Date().toISOString();
            }

            localStorage.setItem(STORAGE_KEY, JSON.stringify({
                day: currentDayIndex,
                step: currentStepIdx,
                endTime: endTime,
                pausedRemaining: null,
                startedAt: stepStartedAtRef.current
            }));

            timerRef.current = window.setInterval(() => {
                const newRemaining = Math.ceil((endTime - Date.now()) / 1000);
                if (newRemaining <= 0) {
                    setRemaining(0);
                    if (timerRef.current) clearInterval(timerRef.current);
                    timerRef.current = null;
                    setIsRunning(false);
                    setIsPaused(false);
                    const stepName = protocolData.days[currentDayIndex].steps[currentStepIdx]?.name || '';
                    playNotification(stepName);
                    handleNextStep(true);
                } else {
                    setRemaining(newRemaining);
                }
            }, 200);
        }

        return () => {
            if (timerRef.current) clearInterval(timerRef.current);
        };
    }, [isRunning, currentDayIndex, currentStepIdx]);

    // Notification permission banner
    useEffect(() => {
        if ('Notification' in window && Notification.permission === 'default') {
            setShowNotifBanner(true);
        }
    }, []);

    const requestNotifPermission = () => {
        Notification.requestPermission().then(() => {
            setShowNotifBanner(false);
        });
    };

    const showNotification = (stepName: string) => {
        if ('Notification' in window && Notification.permission === 'granted') {
            new Notification('RNAscope タイマー完了', {
                body: `「${stepName}」が終わりました`,
            });
        }
    };

    const playNotification = (stepName: string) => {
        try {
            const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
            const osc = ctx.createOscillator();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(880, ctx.currentTime);
            osc.connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + 0.5);
        } catch (e) {
            console.warn(e);
        }
        if (navigator.vibrate) navigator.vibrate([100, 80, 100, 80, 400]);
        showNotification(stepName);
    };

    const switchDay = (dayIndex: number) => {
        if (dayIndex === currentDayIndex) return;
        if (isRunning || isPaused) {
            if (!window.confirm('現在進行中（または一時停止中）のタイマーがあります。移動するとリセットされますがよろしいですか？')) {
                return;
            }
        }
        setCurrentDayIndex(dayIndex);
        setCurrentStepIdx(0);
        setRemaining(protocolData.days[dayIndex].steps[0].time_seconds);
        setIsRunning(false);
        setIsPaused(false);
        stepStartedAtRef.current = null;
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
            day: dayIndex, step: 0, endTime: null, pausedRemaining: null, startedAt: null
        }));
    };

    const jumpToStep = (idx: number) => {
        if (idx === currentStepIdx) return;
        if (isRunning || isPaused) {
            if (!window.confirm('現在進行中（または一時停止中）のタイマーがあります。移動するとリセットされますがよろしいですか？')) {
                return;
            }
        }
        setCurrentStepIdx(idx);
        setRemaining(protocolData.days[currentDayIndex].steps[idx].time_seconds);
        setIsRunning(false);
        setIsPaused(false);
        stepStartedAtRef.current = null;
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
            day: currentDayIndex, step: idx, endTime: null, pausedRemaining: null, startedAt: null
        }));
    };

    const adjustRemaining = (deltaSeconds: number) => {
        if (isRunning || isCompleted) return;
        setRemaining(prev => {
            const next = Math.max(0, prev + deltaSeconds);
            if (isPaused) {
                localStorage.setItem(STORAGE_KEY, JSON.stringify({
                    day: currentDayIndex,
                    step: currentStepIdx,
                    endTime: null,
                    pausedRemaining: next,
                    startedAt: stepStartedAtRef.current
                }));
            }
            return next;
        });
    };

    const toggleTimer = () => {
        if (isRunning) {
            setIsRunning(false);
            setIsPaused(true);
            localStorage.setItem(STORAGE_KEY, JSON.stringify({
                day: currentDayIndex,
                step: currentStepIdx,
                endTime: null,
                pausedRemaining: remaining,
                startedAt: stepStartedAtRef.current
            }));
        } else {
            if (remaining <= 0) {
                handleNextStep();
                return;
            }
            if (!stepStartedAtRef.current) {
                stepStartedAtRef.current = new Date().toISOString();
            }
            setIsRunning(true);
            setIsPaused(false);
        }
    };

    const logStepToFirestore = async (dayIdx: number, stepIdx: number, startedAtIso: string | null) => {
        if (!isRecording || !isFirebaseConfigured) return;
        try {
            if (dayIdx >= protocolData.days.length || stepIdx >= protocolData.days[dayIdx].steps.length) return;
            const step = protocolData.days[dayIdx].steps[stepIdx];
            const now = new Date();
            const startedAt = startedAtIso
                ? new Date(startedAtIso)
                : new Date(now.getTime() - (step.time_seconds * 1000));

            await addDoc(collection(db, 'timer_logs'), {
                created_at: now.toISOString(),
                protocol_name: protocolData.protocol_name,
                day_number: dayIdx + 1,
                step_number: stepIdx + 1,
                step_name: step.name,
                started_at: startedAt.toISOString(),
                completed_at: now.toISOString(),
                notes: ''
            });

            const timeStr = now.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
            setLastLoggedMsg(`保存済: Day${dayIdx + 1}-${stepIdx + 1} ${step.name} (${timeStr})`);
        } catch (e) {
            console.error('Failed to log to Firestore', e);
        }
    };

    const handleNextStep = (autoStart = false) => {
        setIsRunning(false);
        setIsPaused(false);

        const startedAtSnapshot = stepStartedAtRef.current;
        stepStartedAtRef.current = null;
        logStepToFirestore(currentDayIndex, currentStepIdx, startedAtSnapshot);

        setCurrentStepIdx(prev => {
            const nextIdx = prev + 1;
            const currentDaySteps = protocolData.days[currentDayIndex].steps;
            if (nextIdx < currentDaySteps.length) {
                const nextRemaining = currentDaySteps[nextIdx].time_seconds;
                setRemaining(nextRemaining);

                if (autoStart && nextRemaining > 0) {
                    setTimeout(() => setIsRunning(true), 0);
                } else {
                    localStorage.setItem(STORAGE_KEY, JSON.stringify({
                        day: currentDayIndex, step: nextIdx, endTime: null, pausedRemaining: null, startedAt: null
                    }));
                }
            } else {
                setRemaining(0);
                localStorage.setItem(STORAGE_KEY, JSON.stringify({
                    day: currentDayIndex, step: nextIdx, endTime: null, pausedRemaining: null, startedAt: null
                }));
            }
            return nextIdx;
        });
    };

    const currentDay = protocolData.days[currentDayIndex];
    const isCompleted = currentStepIdx >= currentDay.steps.length;
    const currentStep = isCompleted ? null : currentDay.steps[currentStepIdx];
    const currentStepName = isCompleted ? '全工程完了！' : currentStep!.name;
    const m = Math.floor(remaining / 60);
    const s = remaining % 60;
    const timeDisplay = isCompleted ? '--:--' : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;

    let btnLabel = 'START';
    if (isRunning) btnLabel = 'PAUSE';
    else if (isPaused) btnLabel = 'RESUME';

    return (
        <div className="timer-container-wrapper">
            <div className="timer-container">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <a href={`${import.meta.env.BASE_URL}home/#/`} className="back-to-home">🏠 ホームへ戻る</a>
                    <a href={`${import.meta.env.BASE_URL}home/#/logs`} style={{ fontSize: '0.85rem', color: THEME_COLOR, textDecoration: 'none', fontWeight: 600 }}>📊 記録一覧</a>
                </div>
                <h2 style={{ color: THEME_COLOR, borderBottomColor: THEME_BORDER }}>RNAscope™ 2.5 HD RED (FFPE)</h2>

                <div className="record-banner" style={{
                    background: isRecording ? THEME_BG : '#f5f5f5',
                    border: `1px solid ${isRecording ? '#ef5350' : '#e0e0e0'}`,
                    padding: '12px',
                    borderRadius: '8px',
                    marginBottom: '12px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '8px'
                }}>
                    <div>
                        {isRecording ? (
                            <span style={{ color: '#d32f2f', fontWeight: 'bold' }}>🔴 実験記録中... (自動保存)</span>
                        ) : (
                            <span style={{ color: '#666', fontSize: '0.88rem' }}>※ 記録を開始すると完了した工程が保存されます</span>
                        )}
                        {lastLoggedMsg && (
                            <div style={{ fontSize: '0.78rem', color: '#2e7d32', marginTop: 4 }}>✓ {lastLoggedMsg}</div>
                        )}
                    </div>
                    <button
                        onClick={toggleRecording}
                        style={{
                            background: isRecording ? '#d32f2f' : '#1976d2',
                            color: '#fff',
                            border: 'none',
                            borderRadius: '6px',
                            padding: '6px 12px',
                            fontSize: '0.88rem',
                            fontWeight: 'bold',
                            cursor: 'pointer',
                            flexShrink: 0
                        }}
                    >
                        {isRecording ? '⏹️ 記録終了' : '▶️ 記録開始'}
                    </button>
                </div>

                {/* 事前確認・必要品パネル */}
                <div style={{
                    border: `1px solid ${THEME_BORDER}`,
                    borderRadius: '8px',
                    marginBottom: '12px',
                    overflow: 'hidden'
                }}>
                    <button
                        type="button"
                        onClick={() => setShowPrepInfo(v => !v)}
                        style={{
                            width: '100%',
                            background: '#fff8f8',
                            border: 'none',
                            padding: '10px 12px',
                            textAlign: 'left',
                            fontSize: '0.88rem',
                            fontWeight: 'bold',
                            color: THEME_COLOR,
                            cursor: 'pointer',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center'
                        }}
                    >
                        <span>📋 事前確認（4℃試薬の室温戻し・固定条件・必要品）</span>
                        <span>{showPrepInfo ? '▲' : '▼'}</span>
                    </button>
                    {showPrepInfo && (
                        <div style={{ padding: '10px 12px', fontSize: '0.82rem', color: '#444', lineHeight: 1.6, background: '#fff' }}>
                            <div style={{ background: '#fff3e0', borderLeft: '3px solid #f57c00', padding: '6px 8px', marginBottom: 8, color: '#e65100', fontWeight: 600 }}>
                                ⚠️ 4℃保存の各試薬は必ず室温に戻し、使用前に十分に混和してから使用してください（シグナル低下・ばらつきの原因）。
                            </div>
                            <div style={{ marginBottom: 8 }}>
                                <strong>固定・薄切条件（事前準備）：</strong><br />
                                ・固定：10% NBF、室温、<strong>16〜32時間</strong>（範囲外は結果低下の可能性）<br />
                                ・薄切：推奨 <strong>5 ± 1 µm</strong>（ブロックは乾燥剤と室温保存、薄切スライドは乾燥剤と室温で3か月可）
                            </div>
                            <div>
                                <strong>主な必要品・便利品：</strong><br />
                                染色バット（少枚数はメーラー可）、スライド用ラック、新しいエタノール・キシレン・蒸留水/超純水、温度計（100℃前後）、マイクロピペット/チップ、500mLビーカー、電子レンジ、スチーマー/オイルバス/ヒーター付きスターラー、アルミ箔/ラップ、ピンセット（大・小）、乾燥機/ドライヤー、キムタオル/キムワイプ、パラフィルム、50mL遠沈管、1.5mLチューブ、1〜3Lボトル（wash buffer用）、カバーガラス、Gill&apos;s ヘマトキシリン、アンモニア
                            </div>
                        </div>
                    )}
                </div>

                {showNotifBanner && (
                    <div className="notifBanner">
                        <span>タイマー終了時に通知を受け取りますか？</span>
                        <div style={{ display: 'flex', gap: 6 }}>
                            <button onClick={requestNotifPermission} style={{ background: THEME_COLOR }}>許可する</button>
                            <button className="close" onClick={() => setShowNotifBanner(false)}>✕</button>
                        </div>
                    </div>
                )}

                <div className="day-tabs">
                    {protocolData.days.map((day, idx) => (
                        <div
                            key={idx}
                            className={`day-tab ${currentDayIndex === idx ? 'active' : ''}`}
                            onClick={() => switchDay(idx)}
                            style={currentDayIndex === idx ? { borderColor: THEME_COLOR, background: THEME_BG, color: THEME_COLOR } : {}}
                        >
                            {day.title}
                        </div>
                    ))}
                </div>

                <div className="timer-card" style={{ background: THEME_COLOR }}>
                    <div className="timeLeft">{timeDisplay}</div>
                    <div className="currentStepName">
                        {currentStepName}
                    </div>
                    {currentStep && (currentStep.temp || currentStep.reagent) && (
                        <div style={{ fontSize: '0.8rem', marginTop: 4, opacity: 0.92 }}>
                            {[currentStep.temp, currentStep.reagent].filter(Boolean).join(' / ')}
                        </div>
                    )}
                    {!isCompleted && !isRunning && currentStep && currentStep.time_seconds > 0 && (
                        <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginTop: 8 }}>
                            {currentStep.time_seconds < 60 ? (
                                <>
                                    <button type="button" onClick={() => adjustRemaining(-10)} style={{ background: 'rgba(255,255,255,0.2)', color: '#fff', border: 'none', borderRadius: 6, padding: '4px 10px', fontSize: '0.8rem', cursor: 'pointer' }}>-10秒</button>
                                    <button type="button" onClick={() => adjustRemaining(10)} style={{ background: 'rgba(255,255,255,0.2)', color: '#fff', border: 'none', borderRadius: 6, padding: '4px 10px', fontSize: '0.8rem', cursor: 'pointer' }}>+10秒</button>
                                </>
                            ) : (
                                <>
                                    <button type="button" onClick={() => adjustRemaining(-5 * 60)} style={{ background: 'rgba(255,255,255,0.2)', color: '#fff', border: 'none', borderRadius: 6, padding: '4px 10px', fontSize: '0.8rem', cursor: 'pointer' }}>-5分</button>
                                    <button type="button" onClick={() => adjustRemaining(-60)} style={{ background: 'rgba(255,255,255,0.2)', color: '#fff', border: 'none', borderRadius: 6, padding: '4px 10px', fontSize: '0.8rem', cursor: 'pointer' }}>-1分</button>
                                    <button type="button" onClick={() => adjustRemaining(60)} style={{ background: 'rgba(255,255,255,0.2)', color: '#fff', border: 'none', borderRadius: 6, padding: '4px 10px', fontSize: '0.8rem', cursor: 'pointer' }}>+1分</button>
                                    <button type="button" onClick={() => adjustRemaining(5 * 60)} style={{ background: 'rgba(255,255,255,0.2)', color: '#fff', border: 'none', borderRadius: 6, padding: '4px 10px', fontSize: '0.8rem', cursor: 'pointer' }}>+5分</button>
                                </>
                            )}
                        </div>
                    )}
                    <div className="controls">
                        <button className="btn-start" onClick={toggleTimer} disabled={isCompleted}>
                            {btnLabel}
                        </button>
                        <button className="btn-skip" onClick={() => handleNextStep()} disabled={isCompleted}>
                            NEXT
                        </button>
                    </div>
                </div>

                <div className="step-list">
                    {currentDay.steps.map((step, i) => {
                        let className = 'step-item';
                        if (i === currentStepIdx) className += ' active';
                        else if (i < currentStepIdx) className += ' completed';

                        const durationText = formatDurationBadge(step.time_seconds);

                        return (
                            <div
                                key={i}
                                className={className}
                                onClick={() => jumpToStep(i)}
                                style={i === currentStepIdx ? { borderLeftColor: THEME_COLOR, color: THEME_COLOR, background: THEME_BG } : {}}
                            >
                                <div className="step-num">{i + 1}</div>
                                <div style={{ flex: 1 }}>
                                    <div style={{ fontWeight: 'bold', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                                        <span>
                                            {step.name}
                                            {durationText ? ` [${durationText}]` : ''}
                                        </span>
                                        {step.optional && (
                                            <span style={{ fontSize: '0.72rem', background: '#eceff1', color: '#546e7a', padding: '1px 6px', borderRadius: 4, fontWeight: 600 }}>任意</span>
                                        )}
                                        {step.adjustable && (
                                            <span style={{ fontSize: '0.72rem', background: '#fff3e0', color: '#e65100', padding: '1px 6px', borderRadius: 4, fontWeight: 600 }}>条件検討可</span>
                                        )}
                                    </div>
                                    {(step.temp || step.reagent) && (
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                                            {step.temp && (
                                                <span style={{ fontSize: '0.74rem', background: '#fce4ec', color: '#ad1457', padding: '1px 6px', borderRadius: 4 }}>
                                                    🌡️ {step.temp}
                                                </span>
                                            )}
                                            {step.reagent && (
                                                <span style={{ fontSize: '0.74rem', background: '#f5f5f5', color: '#424242', padding: '1px 6px', borderRadius: 4 }}>
                                                    🧪 {step.reagent}
                                                </span>
                                            )}
                                        </div>
                                    )}
                                    {step.description && (
                                        <div className="note" style={{ color: '#666', marginTop: 4 }}>{step.description}</div>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}

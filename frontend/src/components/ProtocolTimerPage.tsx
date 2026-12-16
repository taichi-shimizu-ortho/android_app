import { useState, useEffect, useRef, type ReactNode } from 'react';
import { addDoc, collection } from 'firebase/firestore';

import { db, isFirebaseConfigured } from '../firebase';
import '../pages/Timer.css';

export interface ProtocolTimerStep {
    num: number;
    name: string;
    time_seconds: number;
    temp?: string;
    reagent?: string;
    optional?: boolean;
    adjustable?: boolean;
    description?: string;
    protocol_tag?: string;
    app_link?: string;
    app_link_label?: string;
}

export interface ProtocolTimerDay {
    day: number;
    title: string;
    steps: ProtocolTimerStep[];
}

export interface ProtocolPrepNote {
    label: string;
    text: string;
    highlight?: boolean;
}

export interface ProtocolTimerConfig {
    protocol_name: string;
    page_title: string;
    notification_title: string;
    storage_key: string;
    recording_key: string;
    theme_color: string;
    theme_bg: string;
    theme_border: string;
    prep_title?: string;
    prep_notes?: ProtocolPrepNote[];
    days: ProtocolTimerDay[];
}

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

export default function ProtocolTimerPage({ config, extraPanel }: { config: ProtocolTimerConfig; extraPanel?: ReactNode }) {
    const [currentDayIndex, setCurrentDayIndex] = useState(0);
    const [currentStepIdx, setCurrentStepIdx] = useState(0);
    const [remaining, setRemaining] = useState(config.days[0].steps[0].time_seconds);
    const [isRunning, setIsRunning] = useState(false);
    const [isPaused, setIsPaused] = useState(false);
    const [showNotifBanner, setShowNotifBanner] = useState(false);
    const [showPrepInfo, setShowPrepInfo] = useState(false);
    const [lastLoggedMsg, setLastLoggedMsg] = useState<string | null>(null);

    const [isRecording, setIsRecording] = useState(() => {
        return localStorage.getItem(config.recording_key) === 'true';
    });

    const timerRef = useRef<number | null>(null);
    const stepStartedAtRef = useRef<string | null>(null);

    const toggleRecording = () => {
        setIsRecording(prev => {
            const next = !prev;
            localStorage.setItem(config.recording_key, next.toString());
            return next;
        });
    };

    // Load from localStorage on mount
    useEffect(() => {
        const saved = localStorage.getItem(config.storage_key);
        if (saved) {
            try {
                const parsed = JSON.parse(saved);
                const dayIdx = Math.min(parsed.day ?? 0, config.days.length - 1);
                const maxSteps = config.days[dayIdx].steps.length;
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
                    setRemaining(config.days[dayIdx].steps[stepIdx].time_seconds);
                } else {
                    setRemaining(0);
                }
            } catch (e) {
                console.error('Failed to parse saved state', e);
            }
        }
        // Restore only when the protocol itself changes; step text may change with user input (e.g. dish count).
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [config.storage_key]);

    useEffect(() => {
        if (isRunning && remaining > 0) {
            if (timerRef.current) clearInterval(timerRef.current);
            const endTime = Date.now() + remaining * 1000;
            if (!stepStartedAtRef.current) {
                stepStartedAtRef.current = new Date().toISOString();
            }

            localStorage.setItem(config.storage_key, JSON.stringify({
                day: currentDayIndex,
                step: currentStepIdx,
                endTime,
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
                    const stepName = config.days[currentDayIndex].steps[currentStepIdx]?.name || '';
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
            new Notification(config.notification_title, {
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
        setRemaining(config.days[dayIndex].steps[0].time_seconds);
        setIsRunning(false);
        setIsPaused(false);
        stepStartedAtRef.current = null;
        localStorage.setItem(config.storage_key, JSON.stringify({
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
        setRemaining(config.days[currentDayIndex].steps[idx].time_seconds);
        setIsRunning(false);
        setIsPaused(false);
        stepStartedAtRef.current = null;
        localStorage.setItem(config.storage_key, JSON.stringify({
            day: currentDayIndex, step: idx, endTime: null, pausedRemaining: null, startedAt: null
        }));
    };

    const adjustRemaining = (deltaSeconds: number) => {
        if (isRunning || isCompleted) return;
        setRemaining(prev => {
            const next = Math.max(0, prev + deltaSeconds);
            if (isPaused) {
                localStorage.setItem(config.storage_key, JSON.stringify({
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
            localStorage.setItem(config.storage_key, JSON.stringify({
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
            if (dayIdx >= config.days.length || stepIdx >= config.days[dayIdx].steps.length) return;
            const step = config.days[dayIdx].steps[stepIdx];
            const now = new Date();
            const startedAt = startedAtIso
                ? new Date(startedAtIso)
                : new Date(now.getTime() - (step.time_seconds * 1000));

            await addDoc(collection(db, 'timer_logs'), {
                created_at: now.toISOString(),
                protocol_name: config.protocol_name,
                day_number: dayIdx + 1,
                step_number: step.num,
                step_name: step.name,
                started_at: startedAt.toISOString(),
                completed_at: now.toISOString(),
                notes: ''
            });

            const timeStr = now.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
            setLastLoggedMsg(`保存済: Day${dayIdx + 1}-${step.num} ${step.name} (${timeStr})`);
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
            const currentDaySteps = config.days[currentDayIndex].steps;
            if (nextIdx < currentDaySteps.length) {
                const nextRemaining = currentDaySteps[nextIdx].time_seconds;
                setRemaining(nextRemaining);

                if (autoStart && nextRemaining > 0) {
                    setTimeout(() => setIsRunning(true), 0);
                } else {
                    localStorage.setItem(config.storage_key, JSON.stringify({
                        day: currentDayIndex, step: nextIdx, endTime: null, pausedRemaining: null, startedAt: null
                    }));
                }
            } else {
                setRemaining(0);
                localStorage.setItem(config.storage_key, JSON.stringify({
                    day: currentDayIndex, step: nextIdx, endTime: null, pausedRemaining: null, startedAt: null
                }));
            }
            return nextIdx;
        });
    };

    const currentDay = config.days[currentDayIndex];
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
                    <a href={`${import.meta.env.BASE_URL}home/#/logs`} style={{ fontSize: '0.85rem', color: config.theme_color, textDecoration: 'none', fontWeight: 600 }}>📊 記録一覧</a>
                </div>
                <h2 style={{ color: config.theme_color, borderBottomColor: config.theme_border }}>{config.page_title}</h2>

                <div className="record-banner" style={{
                    background: isRecording ? '#ffebee' : '#f5f5f5',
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

                {config.prep_notes && config.prep_notes.length > 0 && (
                    <div style={{
                        border: `1px solid ${config.theme_border}`,
                        borderRadius: '8px',
                        marginBottom: '12px',
                        overflow: 'hidden'
                    }}>
                        <button
                            type="button"
                            onClick={() => setShowPrepInfo(v => !v)}
                            style={{
                                width: '100%',
                                background: config.theme_bg,
                                border: 'none',
                                padding: '10px 12px',
                                textAlign: 'left',
                                fontSize: '0.88rem',
                                fontWeight: 'bold',
                                color: config.theme_color,
                                cursor: 'pointer',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center'
                            }}
                        >
                            <span>{config.prep_title ?? '📋 試薬調製・補足メモ'}</span>
                            <span>{showPrepInfo ? '▲' : '▼'}</span>
                        </button>
                        {showPrepInfo && (
                            <div style={{ padding: '10px 12px', fontSize: '0.82rem', color: '#444', lineHeight: 1.6, background: '#fff' }}>
                                {config.prep_notes.map((note, idx) => (
                                    <div
                                        key={idx}
                                        style={note.highlight ? {
                                            background: '#fff3e0',
                                            borderLeft: '3px solid #f57c00',
                                            padding: '6px 8px',
                                            marginBottom: idx < config.prep_notes!.length - 1 ? 8 : 0,
                                            color: '#e65100'
                                        } : {
                                            marginBottom: idx < config.prep_notes!.length - 1 ? 8 : 0
                                        }}
                                    >
                                        <strong>{note.label}：</strong>{note.text}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                {extraPanel}

                {showNotifBanner && (
                    <div className="notifBanner">
                        <span>タイマー終了時に通知を受け取りますか？</span>
                        <div style={{ display: 'flex', gap: 6 }}>
                            <button onClick={requestNotifPermission} style={{ background: config.theme_color }}>許可する</button>
                            <button className="close" onClick={() => setShowNotifBanner(false)}>✕</button>
                        </div>
                    </div>
                )}

                <div className="day-tabs">
                    {config.days.map((day, idx) => (
                        <div
                            key={idx}
                            className={`day-tab ${currentDayIndex === idx ? 'active' : ''}`}
                            onClick={() => switchDay(idx)}
                            style={currentDayIndex === idx ? { borderColor: config.theme_color, background: config.theme_bg, color: config.theme_color } : {}}
                        >
                            {day.title}
                        </div>
                    ))}
                </div>

                <div className="timer-card" style={{ background: config.theme_color }}>
                    <div className="timeLeft">{timeDisplay}</div>
                    <div className="currentStepName">{currentStepName}</div>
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
                                style={i === currentStepIdx ? { borderLeftColor: config.theme_color, color: config.theme_color, background: config.theme_bg } : {}}
                            >
                                <div className="step-num">{step.num}</div>
                                <div style={{ flex: 1 }}>
                                    <div style={{ fontWeight: 'bold', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                                        {step.protocol_tag && (
                                            <span style={{ fontSize: '0.72rem', background: config.theme_color, color: '#fff', padding: '1px 7px', borderRadius: 999, fontWeight: 600 }}>
                                                {step.protocol_tag}
                                            </span>
                                        )}
                                        <span>
                                            {step.name}
                                            {durationText ? ` [${durationText}]` : ''}
                                        </span>
                                        {step.optional && (
                                            <span style={{ fontSize: '0.72rem', background: '#eceff1', color: '#546e7a', padding: '1px 6px', borderRadius: 4, fontWeight: 600 }}>任意</span>
                                        )}
                                        {step.adjustable && (
                                            <span style={{ fontSize: '0.72rem', background: '#fff3e0', color: '#e65100', padding: '1px 6px', borderRadius: 4, fontWeight: 600 }}>時間調整可</span>
                                        )}
                                    </div>
                                    {(step.temp || step.reagent) && (
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                                            {step.temp && (
                                                <span style={{ fontSize: '0.74rem', background: config.theme_bg, color: config.theme_color, padding: '1px 6px', borderRadius: 4 }}>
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
                                    {step.app_link && (
                                        <div style={{ marginTop: 6 }}>
                                            <a
                                                href={step.app_link.startsWith('/') ? `${import.meta.env.BASE_URL}${step.app_link.slice(1)}` : step.app_link}
                                                onClick={e => e.stopPropagation()}
                                                style={{
                                                    display: 'inline-block',
                                                    fontSize: '0.78rem',
                                                    fontWeight: 'bold',
                                                    color: config.theme_color,
                                                    background: '#fff',
                                                    border: `1px solid ${config.theme_color}`,
                                                    borderRadius: 6,
                                                    padding: '3px 9px',
                                                    textDecoration: 'none'
                                                }}
                                            >
                                                ↗ {step.app_link_label ?? '関連アプリを開く'}
                                            </a>
                                        </div>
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

import { useState, useEffect } from 'react';
import {
    collection,
    deleteDoc,
    doc,
    getDocs,
    limit,
    orderBy,
    query,
    updateDoc
} from 'firebase/firestore';

import { db, isFirebaseConfigured } from '../firebase';
import './LogsViewer.css';

interface ExperimentLog {
    id: string;
    logged_at: string;
    count_1: number;
    count_2: number;
    counted_value_mean: number;
    cell_count: number;
    dish_size: string;
    notes: string;
}

interface TimerLog {
    id: string;
    created_at: string;
    protocol_name: string;
    day_number: number;
    step_number: number;
    step_name: string;
    started_at: string;
    completed_at: string;
    notes: string;
}

export default function LogsViewer() {
    const [activeTab, setActiveTab] = useState<'msc' | 'timers'>('msc');
    const [mscLogs, setMscLogs] = useState<ExperimentLog[]>([]);
    const [timerLogs, setTimerLogs] = useState<TimerLog[]>([]);
    const [loading, setLoading] = useState(true);

    const [editingMsc, setEditingMsc] = useState<ExperimentLog | null>(null);
    const [editingTimer, setEditingTimer] = useState<TimerLog | null>(null);

    useEffect(() => {
        fetchLogs();
    }, []);

    const fetchLogs = async () => {
        if (!isFirebaseConfigured) {
            setLoading(false);
            return;
        }
        setLoading(true);
        try {
            const [mscSnap, timerSnap] = await Promise.all([
                getDocs(query(collection(db, 'experiment_logs'), orderBy('logged_at', 'desc'), limit(50))),
                getDocs(query(collection(db, 'timer_logs'), orderBy('created_at', 'desc'), limit(50)))
            ]);

            setMscLogs(mscSnap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<ExperimentLog, 'id'>) })));
            setTimerLogs(timerSnap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<TimerLog, 'id'>) })));
        } catch (e) {
            console.error('Error fetching logs from Firestore:', e);
        } finally {
            setLoading(false);
        }
    };

    const deleteLog = async (collectionName: string, id: string) => {
        if (!window.confirm("この記録を本当に削除しますか？")) return;
        try {
            await deleteDoc(doc(db, collectionName, id));
            fetchLogs();
        } catch (e: any) {
            alert('削除に失敗しました: ' + e.message);
        }
    };

    const saveMscEdit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!editingMsc) return;
        try {
            const c1 = Number(editingMsc.count_1);
            const c2 = Number(editingMsc.count_2);
            const mean = (c1 + c2) / 2;
            const cellCount = mean * 10000;

            await updateDoc(doc(db, 'experiment_logs', editingMsc.id), {
                count_1: c1,
                count_2: c2,
                counted_value_mean: mean,
                cell_count: cellCount,
                dish_size: editingMsc.dish_size,
                notes: editingMsc.notes
            });

            setEditingMsc(null);
            fetchLogs();
        } catch (e: any) {
            alert('保存に失敗しました: ' + e.message);
        }
    };

    const saveTimerEdit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!editingTimer) return;
        try {
            await updateDoc(doc(db, 'timer_logs', editingTimer.id), {
                step_name: editingTimer.step_name,
                started_at: editingTimer.started_at || '',
                completed_at: editingTimer.completed_at || ''
            });

            setEditingTimer(null);
            fetchLogs();
        } catch (e: any) {
            alert('保存に失敗しました: ' + e.message);
        }
    };

    const toDatetimeLocal = (isoStr?: string) => {
        if (!isoStr) return '';
        const d = new Date(isoStr);
        d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
        return d.toISOString().slice(0, 16);
    };

    const handleDatetimeChange = (field: 'started_at' | 'completed_at', val: string) => {
        if (!editingTimer) return;
        const iso = val ? new Date(val).toISOString() : '';
        setEditingTimer({ ...editingTimer, [field]: iso });
    };

    const formatDate = (isoStr: string) => {
        if (!isoStr) return '-';
        const d = new Date(isoStr);
        return d.toLocaleString('ja-JP', { 
            month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
        });
    };
    
    const formatTimeOnly = (isoStr: string) => {
        if (!isoStr) return '-';
        const d = new Date(isoStr);
        return d.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
    };

    return (
        <div className="logs-container">
            <header className="logs-header">
                <a href={`${import.meta.env.BASE_URL}home/#/`} className="back-link">🏠 戻る</a>
                <h2>データ履歴 (Logs)</h2>
            </header>

            <div className="logs-tabs">
                <button 
                    className={activeTab === 'msc' ? 'active' : ''} 
                    onClick={() => setActiveTab('msc')}
                >
                    細胞カウント (MSC)
                </button>
                <button 
                    className={activeTab === 'timers' ? 'active' : ''} 
                    onClick={() => setActiveTab('timers')}
                >
                    タイマー履歴
                </button>
            </div>

            <div className="logs-content">
                {loading && <div className="loading-state">読み込み中...</div>}
                
                {!loading && activeTab === 'msc' && (
                    <div className="logs-list">
                        {mscLogs.length === 0 ? <p className="empty-state">記録がありません</p> : 
                            mscLogs.map(log => (
                                <div key={log.id} className="log-card msc-card">
                                    <div className="log-card-header">
                                        <span className="log-date">{formatDate(log.logged_at)}</span>
                                        <div className="log-actions">
                                            <button onClick={() => setEditingMsc(log)}>✏️</button>
                                            <button onClick={() => deleteLog('experiment_logs', log.id)}>🗑️</button>
                                        </div>
                                    </div>
                                    <div className="log-card-body">
                                        <div className="log-stat">
                                            <span className="label">濃度:</span>
                                            <span className="val">{(log.cell_count / 100000).toFixed(2)} × 10⁵ cells/mL</span>
                                            <span className="log-dish" style={{marginLeft: 8}}>{log.dish_size}</span>
                                        </div>
                                        <div className="log-sub">
                                            <span>生データ: {log.count_1}, {log.count_2} (平均: {log.counted_value_mean.toFixed(1)})</span>
                                        </div>
                                        {log.notes && <div className="log-notes">📝 {log.notes}</div>}
                                    </div>
                                </div>
                            ))
                        }
                    </div>
                )}

                {!loading && activeTab === 'timers' && (
                    <div className="logs-list">
                        {timerLogs.length === 0 ? <p className="empty-state">記録がありません</p> : 
                            timerLogs.map(log => (
                                <div
                                    key={log.id}
                                    className="log-card timer-card"
                                    style={
                                        log.protocol_name.startsWith('RNAscope')
                                            ? { borderLeftColor: '#c62828' }
                                            : log.protocol_name === 'IHC DAB'
                                                ? { borderLeftColor: '#8d4e1f' }
                                                : log.protocol_name === 'IHC 蛍光'
                                                    ? { borderLeftColor: '#00897b' }
                                                    : log.protocol_name === '細胞解凍'
                                                        ? { borderLeftColor: '#0277bd' }
                                                        : log.protocol_name === '細胞凍結'
                                                            ? { borderLeftColor: '#00838f' }
                                                            : log.protocol_name === '組織コラゲナーゼ処理'
                                                                ? { borderLeftColor: '#d84315' }
                                                                : log.protocol_name === '軟骨ペレット'
                                                            ? { borderLeftColor: '#3949ab' }
                                                            : log.protocol_name === 'FACS単色'
                                                                ? { borderLeftColor: '#6a1b9a' }
                                                                : log.protocol_name.startsWith('計画:')
                                                                    ? { borderLeftColor: '#00695c' }
                                                                    : undefined
                                    }
                                >
                                    <div className="log-card-header">
                                        <span className="log-date">{formatDate(log.created_at)}</span>
                                        <div className="log-actions">
                                            <button onClick={() => setEditingTimer(log)}>✏️</button>
                                            <button onClick={() => deleteLog('timer_logs', log.id)}>🗑️</button>
                                        </div>
                                    </div>
                                    <div className="log-card-body">
                                        <div className="log-stat">
                                            <span className="label">Day {log.day_number} - Step {log.step_number}:</span>
                                            <span className="val">{log.step_name}</span>
                                            <span className="log-protocol" style={{marginLeft: 8}}>{log.protocol_name}</span>
                                        </div>
                                        <div className="log-sub">
                                            <span>開始: {formatTimeOnly(log.started_at)}</span>
                                            <span style={{ marginLeft: 10 }}>終了: {formatTimeOnly(log.completed_at)}</span>
                                        </div>
                                        {log.notes && <div className="log-notes">📝 {log.notes}</div>}
                                    </div>
                                </div>
                            ))
                        }
                    </div>
                )}
            </div>

            {/* Edit Modals */}
            {editingMsc && (
                <div className="modal-overlay">
                    <div className="modal-content">
                        <h3>MSC記録の編集</h3>
                        <form onSubmit={saveMscEdit}>
                            <div className="form-group">
                                <label>カウント1</label>
                                <input type="number" step="0.1" required value={editingMsc.count_1} onChange={e => setEditingMsc({...editingMsc, count_1: Number(e.target.value)})} />
                            </div>
                            <div className="form-group">
                                <label>カウント2</label>
                                <input type="number" step="0.1" required value={editingMsc.count_2} onChange={e => setEditingMsc({...editingMsc, count_2: Number(e.target.value)})} />
                            </div>
                            <div className="form-group">
                                <label>ディッシュサイズ</label>
                                <input type="text" value={editingMsc.dish_size || ''} onChange={e => setEditingMsc({...editingMsc, dish_size: e.target.value})} />
                            </div>
                            <div className="form-group">
                                <label>メモ (Notes)</label>
                                <textarea value={editingMsc.notes || ''} onChange={e => setEditingMsc({...editingMsc, notes: e.target.value})}></textarea>
                            </div>
                            <div className="modal-actions">
                                <button type="button" onClick={() => setEditingMsc(null)} className="btn-cancel">キャンセル</button>
                                <button type="submit" className="btn-save">保存</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {editingTimer && (
                <div className="modal-overlay">
                    <div className="modal-content">
                        <h3>タイマー記録の編集</h3>
                        <form onSubmit={saveTimerEdit}>
                            <div className="form-group">
                                <label>工程名</label>
                                <input type="text" value={editingTimer.step_name || ''} onChange={e => setEditingTimer({...editingTimer, step_name: e.target.value})} />
                            </div>
                            <div className="form-group">
                                <label>開始時刻</label>
                                <input type="datetime-local" value={toDatetimeLocal(editingTimer.started_at)} onChange={e => handleDatetimeChange('started_at', e.target.value)} />
                            </div>
                            <div className="form-group">
                                <label>終了時刻</label>
                                <input type="datetime-local" value={toDatetimeLocal(editingTimer.completed_at)} onChange={e => handleDatetimeChange('completed_at', e.target.value)} />
                            </div>
                            <div className="modal-actions">
                                <button type="button" onClick={() => setEditingTimer(null)} className="btn-cancel">キャンセル</button>
                                <button type="submit" className="btn-save">保存</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}

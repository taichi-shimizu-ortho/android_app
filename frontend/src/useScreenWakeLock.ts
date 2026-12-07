import { useEffect } from 'react';

/**
 * アプリを表示している間、画面が自動で消灯しないようにする（Screen Wake Lock API）。
 * - 別アプリに切り替える・画面を消すとブラウザが自動で解放するので、再表示時に取り直す。
 * - 初回の要求が拒否された場合に備え、画面をタップしたときにも取り直す。
 * - 未対応のブラウザでは何もしない（通常どおりスリープする）。
 */
export function useScreenWakeLock(): void {
    useEffect(() => {
        if (!('wakeLock' in navigator)) return;

        let sentinel: WakeLockSentinel | null = null;
        let pending = false;
        let disposed = false;
        let warned = false;

        const acquire = async () => {
            if (disposed || pending || document.visibilityState !== 'visible') return;
            if (sentinel && !sentinel.released) return;
            pending = true;
            try {
                const lock = await navigator.wakeLock.request('screen');
                if (disposed) {
                    lock.release().catch(() => {});
                } else {
                    sentinel = lock;
                }
            } catch (e) {
                if (!warned) {
                    console.warn('Screen wake lock unavailable', e);
                    warned = true;
                }
            } finally {
                pending = false;
            }
        };

        const onVisibilityChange = () => {
            if (document.visibilityState === 'visible') acquire();
        };

        acquire();
        document.addEventListener('visibilitychange', onVisibilityChange);
        document.addEventListener('pointerdown', acquire, { passive: true });

        return () => {
            disposed = true;
            document.removeEventListener('visibilitychange', onVisibilityChange);
            document.removeEventListener('pointerdown', acquire);
            sentinel?.release().catch(() => {});
        };
    }, []);
}

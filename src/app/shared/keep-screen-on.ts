/** Keeps the display awake until the returned function is called, where the browser supports it. */
export function keepScreenOn(): () => void {
  let lock: WakeLockSentinel | undefined;
  let active = true;
  // The browser drops the lock whenever the app goes to the background.
  const request = async () => {
    if (document.visibilityState !== 'visible' || !('wakeLock' in navigator)) {
      return;
    }
    try {
      lock = await navigator.wakeLock.request('screen');
      if (!active) {
        void lock.release();
      }
    } catch {
      // Refused, e.g. in low power mode: the display then turns off as usual.
    }
  };
  document.addEventListener('visibilitychange', request);
  void request();
  return () => {
    active = false;
    document.removeEventListener('visibilitychange', request);
    void lock?.release();
  };
}

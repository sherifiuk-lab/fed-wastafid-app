import { useEffect, useState } from 'react';

/** Counts down between the answers of the server, which tells the seconds left each time. */
export function useSecondsLeft(left: number | null | undefined): number | null {
  const [end, setEnd] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const read = () => {
      const at = Date.now();
      setNow(at);
      setEnd((old) => {
        if (left == null) return null;
        const next = at + left * 1000;
        // Answers arrive a little late or early: only a real change moves it.
        return old !== null && Math.abs(old - next) < 2500 ? old : next;
      });
    };
    read();
  }, [left]);
  useEffect(() => {
    if (end === null) return;
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 500);
    return () => {
      clearInterval(timer);
    };
  }, [end]);
  return end === null ? null : Math.max(0, Math.ceil((end - now) / 1000));
}

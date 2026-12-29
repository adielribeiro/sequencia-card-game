import { useEffect, useRef } from 'react';

// Conserva o tempo restante da mesma ação durante a pausa.
export function useClock(step, delay, paused, run) {
  const clock = useRef({});
  const callback = useRef(run);
  callback.current = run;
  useEffect(() => {
    if (clock.current.step !== step) clock.current = { step, remaining:delay };
    if (!step || paused || delay == null) return;
    const start = performance.now();
    const timer = setTimeout(() => callback.current(), clock.current.remaining);
    return () => {
      clearTimeout(timer);
      clock.current.remaining = Math.max(0,clock.current.remaining - (performance.now()-start));
    };
  },[step,delay,paused]);
}

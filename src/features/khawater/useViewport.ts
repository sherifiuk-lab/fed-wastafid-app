import { useEffect, useState } from 'react';

/**
 * The part of the screen the keyboard leaves free (visualViewport), so a full-screen panel can
 * keep its comment box right above the keyboard on iPhone and Android.
 */
export function useViewport() {
  const read = () => {
    const v = typeof window === 'undefined' ? null : window.visualViewport;
    return { height: v?.height ?? window.innerHeight, top: v?.offsetTop ?? 0 };
  };
  const [vp, setVp] = useState(read);
  useEffect(() => {
    const v = window.visualViewport;
    const update = () => {
      setVp(read());
    };
    v?.addEventListener('resize', update);
    v?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      v?.removeEventListener('resize', update);
      v?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);
  return vp;
}

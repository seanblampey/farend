import { useEffect, useRef } from 'react';

/** Whether this window is still up, for a save that finishes after someone has closed it and opened another. */
export function useStillOpen(): () => boolean {
  const open = useRef(true);
  useEffect(() => { open.current = true; return () => { open.current = false; }; }, []);
  return () => open.current;
}

// A flat rack with the name of everything beside it, in letters people can read however small the drawing gets.
import { useLayoutEffect, useRef, useState } from 'react';
import { rem } from '../app/wide.ts';
import { RackDrawing, type RackDrawingProps } from './RackDrawing.tsx';

export function NamedRack({ className, ...p }: Omit<RackDrawingProps, 'names'>) {
  const box = useRef<HTMLDivElement>(null);
  const [names, setNames] = useState({ px: 620, rem: 16 });
  useLayoutEffect(() => {
    const el = box.current!;
    const measure = () => { const px = el.clientWidth; if (px) setNames((was) => (was.px === px && was.rem === rem() ? was : { px, rem: rem() })); };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return <div ref={box} className={className}><RackDrawing {...p} names={names} /></div>;
}

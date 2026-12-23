// A face standing on the page by itself, not in a rack with a dark space behind it.
import type { ComponentProps } from 'react';
import { Face } from '../../draw/Face.tsx';
import s from './gear.module.css';

export const Gear = (p: ComponentProps<typeof Face>) => <g className={s.gear} data-paint={p.template.finish}><Face {...p} /></g>;

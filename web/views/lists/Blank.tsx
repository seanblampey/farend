import type { ComponentProps } from 'react';
import { Empty } from '../../ui/index.ts';
import s from './list.module.css';

/** The kit's message for when there is nothing to show, with its words lined up under the page's title. */
export const Blank = (p: ComponentProps<typeof Empty>) => <div className={s.blank}><Empty {...p} /></div>;

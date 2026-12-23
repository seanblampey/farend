import type { Template } from '../../shared/schema.ts';

/** Paint colours for the flat drawings: the body, its edge, the printing on it, and the quieter printing. */
export const FINISH: Record<Template['finish'], { body: string; edge: string; ink: string; quiet: string }> = {
  black: { body: '#2b3133', edge: '#14191a', ink: '#eef3f1', quiet: '#a3aeab' },
  graphite: { body: '#4b5457', edge: '#2d3436', ink: '#f2f6f5', quiet: '#bcc6c3' },
  silver: { body: '#c0c8c6', edge: '#8f9b98', ink: '#1a2123', quiet: '#46524f' },
  white: { body: '#f0f3f2', edge: '#b3bebb', ink: '#1a2123', quiet: '#57635f' },
  blue: { body: '#29527f', edge: '#1a3857', ink: '#eef3f8', quiet: '#b5c8dc' },
  red: { body: '#a5302a', edge: '#701d19', ink: '#fbefee', quiet: '#eabfbb' },
  beige: { body: '#d9d2c0', edge: '#a79f8a', ink: '#24221c', quiet: '#5d5747' },
};

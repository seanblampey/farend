import type { Browser } from 'playwright-core';

export function findChrome(): string | undefined;
export function launch(): Promise<Browser>;
export function launchFirefox(): Promise<Browser>;

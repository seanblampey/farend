// Which sites a saved login is for. The server refuses one that belongs to another site, so a page never offers it either.
import { isForSite, type Credential } from '../../../../shared/schema.ts';

export const loginsFor = (siteId: string, all: Credential[]): Credential[] => all.filter((c) => isForSite(c, siteId));
export const whose = (c: Credential): string => (c.siteId ? 'only for this site' : 'for every site');

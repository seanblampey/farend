import { describe, expect, it } from 'vitest';
import { hostTitle, isNameless } from './names.ts';
import { host, mac } from './test-kit.ts';

describe('a name that is only what something is and where it was found', () => {
  it('is what Farend gives to something that has none', () => {
    const none = { name: '', maker: '', model: '' };
    for (const h of [host({ ...none, kind: 'camera', ips: ['10.20.0.41'] }), host({ ...none, ips: ['2001:db8::41'] }), host({ ...none, kind: 'printer', mac: mac(41) })]) expect(isNameless(hostTitle(h)), hostTitle(h)).toBe(true);
    expect(isNameless('Sample Sound Co TuneBox 2 at 10.20.0.24')).toBe(true); // one of several alike
  });
  it('is nothing like a name of its own, or one that somebody chose', () => {
    for (const h of [host({ name: 'till-3', ips: ['10.20.0.3'] }), host({ maker: 'Sample Sound Co', model: 'TuneBox 2', ips: ['10.20.0.24'] })]) expect(isNameless(hostTitle(h)), hostTitle(h)).toBe(false);
    for (const name of ['Front door', 'Camera at the gate', 'Gateway 10.20.0.1', '10.20.0.1', 'Camera at 41', 'Till 3', 'at 10.20.0.1', '']) expect(isNameless(name), name).toBe(false);
  });
});

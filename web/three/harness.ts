// A bare page for looking at the 3D rack by itself. Options go in the address:
//   theme=dark, lights=off, view=home|front|back|rack:ID|device:ID|port:ID/PORT|lead:ID/PORT, quality=low, mode=edit|connect, live=off,
//   rack=ID,ID (only these racks), follow=CABLE,CABLE or follow=DEVICE/PORT (its whole run), progress=0.5, select=DEVICE or
//   DEVICE/PORT or cable:ID, clear (no wall), passive, still (reduced motion), site=big|mixed (made-up sites),
//   site=library with page=0, 1 and so on (every model there is), or site=blank|home|office (what a new site starts with),
//   power (gives every empty power socket a lead)
import '../styles/base.css';
import { demoLive } from '../../shared/demo/live.ts';
import { demoSite } from '../../shared/demo/site.ts';
import { STARTERS, starterSite } from '../../shared/starters.ts';
import type { Site } from '../../shared/schema.ts';
import { wholeRun } from '../../shared/trace.ts';
import { bigSite, librarySite, mixedSite, withPower } from './harness-sites.ts';
import { createScene } from './scene.ts';
import type { Events3D, Pick3D, View3D } from './types.ts';

const q = new URLSearchParams(location.search);
const theme = q.get('theme') === 'dark' ? 'dark' : 'light';
document.documentElement.dataset.theme = theme;
const canvas = document.createElement('canvas');
document.getElementById('room')?.append(canvas);

function viewFrom(text: string): View3D {
  const [type, rest = ''] = text.split(':');
  if (type === 'rack') return { type, rackId: rest };
  if (type === 'device') return { type, deviceId: rest };
  if (type === 'port' || type === 'lead') { const [deviceId, portId] = rest.split('/'); return { type, deviceId, portId }; }
  return { type: type as 'home' };
}
function pickFrom(text: string): Pick3D {
  if (text.startsWith('cable:')) return { type: 'cable', cableId: text.slice(6) };
  if (text.startsWith('rack:')) return { type: 'rack', rackId: text.slice(5) };
  const [deviceId, portId] = text.split('/');
  return portId ? { type: 'port', deviceId, portId, side: 'front' } : { type: 'device', deviceId };
}

function siteFrom(name: string | null): Site {
  if (name === 'big') return bigSite();
  if (name === 'mixed') return mixedSite();
  if (name === 'library') return librarySite(Number(q.get('page')));
  const starter = STARTERS.find((x) => x.id === name);
  return starter ? starterSite(starter.id, { name: starter.name, code: '', address: '' }) : demoSite();
}

const plain = siteFrom(q.get('site'));
const site = q.has('power') ? withPower(plain) : plain;
const scene = createScene({ canvas, reducedMotion: q.has('still'), transparent: q.has('clear'), passive: q.has('passive'), quality: (q.get('quality') as 'low' | null) ?? undefined });
/** What the scene has said, newest last, for scripted checks. */
const heard: [string, unknown][] = [];
for (const name of ['hover', 'pick', 'move', 'connect', 'ready', 'lost'] as (keyof Events3D)[]) scene.on(name, (x) => heard.push([name, x]));
scene.setTheme(theme);
scene.setLights(q.get('lights') !== 'off', true);
scene.setSite(site, q.get('rack')?.split(','));
scene.setLive(q.get('live') === 'off' || q.has('site') ? null : demoLive(new Date().toISOString()));
scene.setView(viewFrom(q.get('view') ?? 'home'), true);
scene.setMode((q.get('mode') as 'look' | null) ?? 'look');
const follow = q.get('follow');
if (follow) {
  const [deviceId, portId] = follow.split('/');
  scene.follow(portId ? wholeRun(site, { deviceId, portId }).cables : follow.split(','));
}
const progress = q.get('progress');
if (progress) scene.setFollowProgress(Number(progress));
const select = q.get('select');
if (select) scene.select(pickFrom(select));
addEventListener('resize', () => scene.resize());
Object.assign(window, { scene, site, heard, demoSite, demoLive, bigSite, mixedSite, wholeRun });

// Keep watch: Farend looks again by itself, with the same choices as the last scan.
import type { Credential, Watch } from '../../../../shared/schema.ts';
import { capital, count, listOf } from '../../../../shared/words.ts';
import { useCanEdit, useSite } from '../../../app/site.tsx';
import { ago, useNow } from '../../../app/time.ts';
import { Button, Check, Fact, Facts, Select, State, say } from '../../../ui/index.ts';
import s from './ask.module.css';
import { useSetWatch } from './useSetWatch.ts';
import { everyChoices, everyWords, hasFallenBehind } from './watch.ts';

export function KeepWatch({ logins }: { logins: Credential[] | null }) {
  const live = useSite((x) => x.live);
  const watched = useSite((x) => x.site.devices.reduce((n, d) => n + Number(d.watch), 0));
  const isScanning = useSite((x) => x.scan !== null);
  const canEdit = useCanEdit();
  const setWatch = useSetWatch();
  const now = useNow();
  const { watch, lastScan } = live;
  const { on, every, request } = watch;

  const change = async (next: Watch, said: string) => {
    const problem = await setWatch(next);
    // Each message takes the last one's place, or 'on' and 'off' would sit on top of each other.
    say(problem?.message ?? said, { tone: problem ? 'bad' : 'plain', about: 'keeping-watch' });
  };
  const lastLooked = lastScan && (
    <Fact name="Last looked">
      {capital(ago(lastScan.finishedAt, now))}{lastScan.vantage.machine && `, from ${lastScan.vantage.machine}`}
      {hasFallenBehind(live, now, isScanning) && <p className={s.behind}>That’s longer ago than it should be. This computer may have been asleep, or off the network.</p>}
    </Fact>
  );

  if (!canEdit) {
    return (
      <div className={s.watch}>
        <State tone={on ? 'good' : 'plain'}>{on ? `On, ${everyWords(every)}` : 'Off'}</State>
        {lastLooked && <Facts>{lastLooked}</Facts>}
        {!on && <p className={s.note}>What is here only changes when someone scans.</p>}
      </div>
    );
  }
  const names = logins && request ? logins.filter((l) => request.credentialIds.includes(l.id)).map((l) => l.name) : null;
  // The names take a moment to arrive, and may not, but how many there are is known all along.
  const uses = names ? names.length : request?.credentialIds.length ?? 0;
  return (
    <div className={s.watch}>
      <div className={s.watchSwitch}>
        <Check checked={on} disabled={!request} label="Look again by itself" onChange={(e) => void change({ ...watch, on: e.target.checked }, e.target.checked ? `Farend will look again ${everyWords(every)}` : 'Farend has stopped keeping watch')} />
        <Select aria-label="How often to look" value={every} disabled={!request} onChange={(e) => void change({ ...watch, every: Number(e.target.value) }, on ? `Farend will look again ${everyWords(Number(e.target.value))}` : `Set to ${everyWords(Number(e.target.value))}`)}>
          {everyChoices(every).map((m) => <option key={m} value={m}>{everyWords(m)}</option>)}
        </Select>
      </div>
      {request ? (
        <>
          <Facts>
            <Fact name="Looks at"><span className="num">{listOf(request.targets, 4)}</span></Fact>
            <Fact name="Signs in with">
              {!uses ? 'Nothing, so switches that need a login won’t say if a lead moves' : names ? listOf(names, 4) : count(uses, 'saved login')}
              {logins && logins.length > 0 && !names?.length && <Button size="small" className={s.offer} onClick={() => void change({ ...watch, request: { ...request, credentialIds: logins.map((l) => l.id).slice(-32) } }, `Keeping watch will sign in with ${listOf(logins.map((l) => l.name))}`)}>{logins.length === 1 ? `Use “${logins[0].name}”` : `Use all ${logins.length} saved logins`}</Button>}
            </Fact>
            <Fact name="On watch">{watched ? count(watched, 'device') : 'No devices yet. Edit a device to put it on watch.'}</Fact>
            {lastLooked}
          </Facts>
          <p className={s.note}>{on ? 'These stay the same until you turn this off, scan with other choices, and turn it on again.' : 'It uses the choices from your last scan, and any login you add after it.'}</p>
        </>
      ) : <p className={s.none}>Scan this network once first. Farend then repeats that scan, with the same choices.</p>}
    </div>
  );
}

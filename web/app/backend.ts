// The one doorway between the pages and wherever the data lives: a Farend server, or the sample site held in memory.
import { OpError } from '../../shared/ops.ts';
import type { PastChange } from '../../shared/past-change.ts';
import type { Problem, SiteBundle, SiteFile, Starter } from '../../shared/routes.ts';
import type {
  Activity, AppState, Credential, NetworkChoice, NewCredential, NewUser, Op, Photo, PhotoOn, Probe, Role, ScanRequest, SearchHit, Settings, Share,
  Site, SiteCard, SiteEvent, Template, User, Watch,
} from '../../shared/schema.ts';

/** Every refusal arrives as one of these. `message` can be shown to people as it is. */
export class BackendError extends Error {
  /** e.g. 'signed-out', 'not-allowed', 'not-found', 'offline', 'not-farend' (something else answered), or an OpProblem from shared/ops.ts. */
  kind: string;
  /** Which operation in a list of changes was refused. */
  index: number;
  constructor(kind: string, message: string, index = -1) {
    super(message);
    this.name = 'BackendError';
    this.kind = kind;
    this.index = index;
  }
  static from(p: Problem): BackendError { return new BackendError(p.error, p.message, p.index ?? -1); }
}
/** Whatever went wrong, in words for people. A slip of our own has none, so it goes to the browser's log and gets some here. */
export function asBackendError(e: unknown): BackendError {
  if (e instanceof BackendError) return e;
  if (e instanceof OpError) return new BackendError(e.problem, e.message, e.index);
  console.error(e);
  return new BackendError('unexpected', 'Something went wrong on this page. Reload it and try again.');
}

export type NewPhoto = { on: PhotoOn; caption: string; width: number; height: number; file: Blob };

export interface Backend {
  /** 'server' is the real thing, 'sample' is the in-memory demo, 'shared' is the view-only page behind a QR code. */
  readonly mode: 'server' | 'sample' | 'shared';

  state(): Promise<AppState>;
  setup(p: { name: string; email: string; password: string; code: string }): Promise<User>;
  signIn(email: string, password: string): Promise<User>;
  signOut(): Promise<void>;
  changePassword(current: string, next: string): Promise<void>;
  saveSettings(s: Settings): Promise<Settings>;

  people(): Promise<User[]>;
  addPerson(p: NewUser): Promise<User>;
  updatePerson(id: string, p: { name?: string; role?: Role; password?: string }): Promise<User>;
  removePerson(id: string): Promise<void>;

  sites(): Promise<SiteCard[]>;
  addSite(p: { name: string; code: string; address: string; starter: Starter }): Promise<Site>;
  importSite(file: SiteFile): Promise<Site>;
  exportSite(id: string): Promise<SiteFile>;
  removeSite(id: string): Promise<void>;
  site(id: string): Promise<SiteBundle>;
  /** `id` is a name for this one change. It comes back in the live update, and the same change sent twice under one name is only made once. */
  change(siteId: string, ops: Op[], id?: string): Promise<{ version: number }>;
  activity(siteId: string, before?: number): Promise<Activity[]>;
  /** What it takes to go back on one of them. */
  pastChange(siteId: string, activityId: number): Promise<PastChange>;
  /** Live updates for one site until the returned function is called. Reconnects by itself; `onLink` says when it drops and returns. */
  listen(siteId: string, onEvent: (e: SiteEvent) => void, onLink?: (up: boolean) => void): () => void;

  networks(): Promise<NetworkChoice[]>;
  startScan(siteId: string, r: ScanRequest): Promise<{ scanId: string }>;
  stopScan(siteId: string): Promise<void>;
  hideHost(siteId: string, key: string, hidden: boolean): Promise<void>;
  forgetHost(siteId: string, key: string): Promise<void>;
  dismiss(siteId: string, suggestionId: string, dismissed: boolean): Promise<void>;
  setWatch(siteId: string, w: Watch): Promise<void>;

  addPhoto(siteId: string, p: NewPhoto): Promise<Photo>;
  photoUrl(siteId: string, photoId: string): string;
  setShare(siteId: string, p: { on: boolean; details: boolean; fresh: boolean }): Promise<Share>;

  credentials(): Promise<Credential[]>;
  addCredential(c: NewCredential): Promise<Credential>;
  removeCredential(id: string): Promise<void>;
  testCredential(id: string, address: string, afresh?: boolean): Promise<{ ok: boolean; message: string; changed?: boolean }>;

  probes(siteId: string): Promise<Probe[]>;
  addProbe(siteId: string, name: string): Promise<{ probe: Probe; token: string }>;
  removeProbe(siteId: string, probeId: string): Promise<void>;

  /** Equipment people have made themselves. The built-in library is in shared/library. */
  equipment(): Promise<Template[]>;
  saveEquipment(t: Template): Promise<Template>;
  removeEquipment(id: string): Promise<void>;

  search(q: string): Promise<SearchHit[]>;
}

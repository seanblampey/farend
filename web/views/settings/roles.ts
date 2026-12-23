// What people may do, in words.
import type { Role } from '../../../shared/schema.ts';

export const ROLES: Record<Role, { name: string; one: string; can: string }> = {
  admin: { name: 'Admin', one: 'an admin', can: 'everything, including people and logins' },
  editor: { name: 'Editor', one: 'an editor', can: 'change sites and scan' },
  viewer: { name: 'Viewer', one: 'a viewer', can: 'look only' },
};
export const ROLE_ORDER: Role[] = ['admin', 'editor', 'viewer'];

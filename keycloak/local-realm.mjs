import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';

const read = (name) => JSON.parse(readFileSync(new URL(name + '.json', import.meta.url), 'utf8')
  .replaceAll('https://matrix.example.org', 'http://localhost:5173'));
const api = read('access-matrix-backend');
const roles = ['viewer', 'operator', 'admin'];
const password = process.env.MATRIX_TEST_PASSWORD;
if (!password || password.length < 16) throw new Error('Задайте MATRIX_TEST_PASSWORD длиной от 16 символов');
const realm = {
  realm: 'matrix-local', enabled: true, sslRequired: 'external',
  clients: [api, read('access-matrix-frontend')],
  roles: { client: { [api.clientId]: roles.map(name => ({ name })) } },
  users: [...roles, 'unassigned'].map(username => ({
    username, enabled: true, firstName: 'Test', lastName: username,
    email: username + '@example.org', emailVerified: true,
    credentials: [{ type: 'password', value: password, temporary: false }],
    clientRoles: { [api.clientId]: roles.includes(username) ? [username] : [] },
  })),
};
const dir = new URL('../.tmp/keycloak-import/', import.meta.url);
mkdirSync(dir, { recursive: true });
writeFileSync(new URL('matrix-local-realm.json', dir), JSON.stringify(realm), { mode: 0o600 });

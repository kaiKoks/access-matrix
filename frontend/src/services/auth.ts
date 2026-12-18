import type Keycloak from 'keycloak-js';

type User = { id: string; name: string; role: 'viewer' | 'operator' | 'admin' };
let client: Keycloak | undefined;
export let user: User | undefined;
export const canEdit = () => user?.role === 'admin';
export const canCheck = () => canEdit() || user?.role === 'operator';
export const roleNames = { viewer: 'Просмотр', operator: 'Оператор', admin: 'Администратор' };

export async function signOut() {
  if (client?.authenticated) await client.logout({ redirectUri: location.origin + '/' });
  else location.replace('/');
}

export async function apiFetch(url: string, options: RequestInit = {}) {
  if (!client?.authenticated) throw new Error('Войдите в систему');
  try {
    await client.updateToken(30);
  } catch {
    location.replace('/');
    throw new Error('Сеанс завершён');
  }
  const headers = new Headers(options.headers);
  headers.set('Authorization', 'Bearer ' + client.token);
  const response = await fetch(url, { ...options, headers, redirect: 'error' });
  if (response.status === 401 && user) location.replace('/');
  return response;
}

export async function signIn(base: string) {
  const config = await fetch(base + '/auth/config', { cache: 'no-store' });
  if (!config.ok) throw new Error('Не удалось получить настройки входа');
  const { default: Keycloak } = await import('keycloak-js');
  client = new Keycloak(await config.json());
  client.onTokenExpired = () => {
    void client?.updateToken(30).catch(() => location.replace('/'));
  };
  client.onAuthLogout = () => location.replace('/');
  await client.init({
    onLoad: 'login-required', pkceMethod: 'S256', flow: 'standard',
    redirectUri: location.origin + '/',
  });
  const result = await apiFetch(base + '/auth/me');
  if (result.status === 403 || (result.status === 401 &&
      !client.resourceAccess?.['access-matrix-backend']?.roles?.length)) {
    throw new Error('Нет доступа. Попросите администратора проверить назначение роли приложения.');
  }
  if (!result.ok) throw new Error('Сервер не подтвердил вход. Проверьте настройки Keycloak.');
  const profile: User = await result.json();
  user = profile;
  return JSON.stringify([base, client.authServerUrl, client.realm, profile.id]);
}

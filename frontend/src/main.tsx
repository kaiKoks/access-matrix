import { startAutosave } from './store/autosave';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';

import { canEdit, signIn, signOut } from './services/auth';
import { API_BASE } from './services/http';

const root = createRoot(document.getElementById('root')!);
async function bootstrap() {
  root.render(<p className="p-8 text-rao-grey">Вход через Keycloak…</p>);
  try {
    const namespace = await signIn(API_BASE);
    if (canEdit()) await startAutosave(namespace);
    root.render(<StrictMode><App /></StrictMode>);
  } catch (error) {
    root.render(
      <main className="grid min-h-screen place-content-center gap-4 bg-cool-gray-10 p-8 text-white">
        <h1 className="text-xl font-semibold">Вход в систему матриц</h1>
        <p role="alert">{error instanceof Error ? error.message : 'Не удалось войти через Keycloak'}</p>
        <div className="flex gap-4 text-brand-sky">
          <button onClick={() => location.replace('/')}>Повторить вход</button>
          <button onClick={() => void signOut()}>Сменить пользователя</button>
        </div>
      </main>
    );
  }
}
void bootstrap();

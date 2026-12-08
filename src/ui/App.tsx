// Экраны игры: главный, игра на одном устройстве, онлайн-комната, вход и профиль.

import { useEffect, useState } from 'react';
import { AuthScreen, ProfileScreen } from './Account';
import { ApiError, type Auth, api, loadAuth, saveAuth } from './auth';
import { Home, loadName } from './Home';
import { OfflineGame } from './OfflineGame';
import { OnlineGame } from './OnlineGame';
import { type Intent, loadSession } from './useOnline';

type Screen =
  | { kind: 'home' }
  | { kind: 'offline' }
  | { kind: 'online'; intent: Intent }
  | { kind: 'auth' }
  | { kind: 'profile' };

const roomFromUrl = new URLSearchParams(location.search).get('room')?.replace(/\D/g, '').slice(0, 4) ?? '';

function initialScreen(): Screen {
  // обновили страницу посреди онлайн-игры — возвращаемся в ту же комнату
  const session = loadSession();
  if (session && (!roomFromUrl || roomFromUrl === session.code)) {
    return { kind: 'online', intent: { kind: 'resume', name: loadAuth()?.user.username ?? loadName(), session } };
  }
  return { kind: 'home' };
}

export function App() {
  const [screen, setScreen] = useState<Screen>(initialScreen);
  const [auth, setAuthState] = useState<Auth | null>(loadAuth);
  const setAuth = (a: Auth | null) => {
    saveAuth(a);
    setAuthState(a);
  };

  // вход устарел (например, вышли на другом устройстве) — забываем его
  useEffect(() => {
    if (!auth) return;
    api.me(auth.token).catch((e) => {
      if (e instanceof ApiError && e.status === 401) setAuth(null);
    });
  }, []);

  const home = () => {
    // убираем ?room= из адреса, чтобы не входить в ту же комнату снова
    if (location.search) history.replaceState(null, '', location.pathname);
    setScreen({ kind: 'home' });
  };

  if (screen.kind === 'offline') return <OfflineGame onExit={home} />;
  if (screen.kind === 'online') return <OnlineGame key={JSON.stringify(screen.intent)} intent={screen.intent} onExit={home} />;
  if (screen.kind === 'auth') {
    return (
      <AuthScreen
        onBack={home}
        onDone={(a) => {
          setAuth(a);
          setScreen({ kind: 'profile' });
        }}
      />
    );
  }
  if (screen.kind === 'profile' && auth) {
    return (
      <ProfileScreen
        auth={auth}
        onBack={home}
        onExpired={() => {
          setAuth(null);
          setScreen({ kind: 'auth' });
        }}
        onLogout={() => {
          api.logout(auth.token).catch(() => undefined);
          setAuth(null);
          home();
        }}
      />
    );
  }
  return (
    <Home
      initialCode={roomFromUrl}
      auth={auth}
      onAuth={() => setScreen({ kind: 'auth' })}
      onProfile={() => setScreen({ kind: 'profile' })}
      onOffline={() => setScreen({ kind: 'offline' })}
      onCreate={(name, config) => setScreen({ kind: 'online', intent: { kind: 'create', name, config } })}
      onJoin={(name, code) => setScreen({ kind: 'online', intent: { kind: 'join', name, code } })}
    />
  );
}

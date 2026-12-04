// Экраны игры: главный, игра на одном устройстве, онлайн-комната.

import { useState } from 'react';
import { Home, loadName } from './Home';
import { OfflineGame } from './OfflineGame';
import { OnlineGame } from './OnlineGame';
import { type Intent, loadSession } from './useOnline';

type Screen = { kind: 'home' } | { kind: 'offline' } | { kind: 'online'; intent: Intent };

const roomFromUrl = new URLSearchParams(location.search).get('room')?.replace(/\D/g, '').slice(0, 4) ?? '';

function initialScreen(): Screen {
  // обновили страницу посреди онлайн-игры — возвращаемся в ту же комнату
  const session = loadSession();
  if (session && (!roomFromUrl || roomFromUrl === session.code)) {
    return { kind: 'online', intent: { kind: 'resume', name: loadName(), session } };
  }
  return { kind: 'home' };
}

export function App() {
  const [screen, setScreen] = useState<Screen>(initialScreen);
  const home = () => {
    // убираем ?room= из адреса, чтобы не входить в ту же комнату снова
    if (location.search) history.replaceState(null, '', location.pathname);
    setScreen({ kind: 'home' });
  };

  if (screen.kind === 'offline') return <OfflineGame onExit={home} />;
  if (screen.kind === 'online') return <OnlineGame key={JSON.stringify(screen.intent)} intent={screen.intent} onExit={home} />;
  return (
    <Home
      initialCode={roomFromUrl}
      onOffline={() => setScreen({ kind: 'offline' })}
      onCreate={(name, config) => setScreen({ kind: 'online', intent: { kind: 'create', name, config } })}
      onJoin={(name, code) => setScreen({ kind: 'online', intent: { kind: 'join', name, code } })}
    />
  );
}

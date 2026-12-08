// Главный экран: имя, игра с ботами, создать комнату, войти по коду.

import { useEffect, useState } from 'react';
import type { TableListItem } from '../shared/protocol';
import { type GameConfig, type Mode } from '../engine';
import type { Auth } from './auth';
import { BACKS, backUrl } from './backs';
import { t } from './i18n';
import { loadSettings, saveSettings } from './settings';
import { Choice } from './Setup';

const NAME_KEY = 'spas.name';

export function loadName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveName(n: string): void {
  try {
    localStorage.setItem(NAME_KEY, n);
  } catch {
    /* не страшно */
  }
}

interface Props {
  initialCode: string;
  onOffline: () => void;
  onCreate: (name: string, config: GameConfig) => void;
  onJoin: (name: string, code: string) => void;
  auth: Auth | null;
  onAuth: () => void;
  onProfile: () => void;
}

export function Home({ initialCode, onOffline, onCreate, onJoin, auth, onAuth, onProfile }: Props) {
  const [name, setName] = useState(loadName);
  const [screen, setScreen] = useState<'menu' | 'create' | 'join'>(initialCode ? 'join' : 'menu');
  const [code, setCode] = useState(initialCode);
  const [settings, setSettings] = useState(loadSettings);
  const [needName, setNeedName] = useState(false);

  const set = (patch: Partial<typeof settings>) => {
    const s = { ...settings, ...patch };
    setSettings(s);
    saveSettings(s);
  };

  const withName = (fn: (n: string) => void) => {
    if (auth) return fn(auth.user.username);
    const n = name.trim();
    if (!n) {
      setNeedName(true);
      return;
    }
    saveName(n);
    fn(n);
  };

  const nameField = auth ? (
    <button className="account" onClick={onProfile}>
      <span className="me-avatar sm">{auth.user.username[0]?.toUpperCase()}</span>
      <span className="acc-text">
        <b>{auth.user.username}</b>
        <small>{t('openProfile')}</small>
      </span>
      <span className="chev">›</span>
    </button>
  ) : (
    <>
      <label>{t('yourName')}</label>
      <input
        className={`text${needName ? ' bad' : ''}`}
        value={name}
        maxLength={16}
        placeholder={t('namePlaceholder')}
        onChange={(e) => {
          setName(e.target.value);
          setNeedName(false);
        }}
      />
      {needName && <p className="hint err">{t('enterName')}</p>}
      <button className="acc-link" onClick={onAuth}>{t('signInForRating')}</button>
    </>
  );

  if (screen === 'create') {
    return (
      <div className="setup">
        <Logo small />
        <h2 className="screen-title">{t('createRoom')}</h2>
        {nameField}
        <label>{t('mode')}</label>
        <Choice<Mode>
          value={settings.mode}
          options={(['1v1', '2v2', '3v3', 'three'] as Mode[]).map((m) => [m, t(`mode.${m}`)])}
          onPick={(mode) => set({ mode })}
        />
        <label>{t('shaqa')}</label>
        <Choice
          value={settings.shaqa}
          options={[['C', t('shaqa.C')], ['S', t('shaqa.S')], [null, t('shaqa.none')]]}
          onPick={(shaqa) => set({ shaqa })}
        />
        <BackPicker value={settings.back} onPick={(back) => set({ back })} />
        <button className="primary" onClick={() => withName((n) => onCreate(n, { mode: settings.mode, shaqa: settings.shaqa }))}>
          {t('create')}
        </button>
        <button className="link" onClick={() => setScreen('menu')}>{t('backHome')}</button>
      </div>
    );
  }

  if (screen === 'join') {
    const ok = /^\d{4}$/.test(code);
    return (
      <div className="setup">
        <Logo small />
        <h2 className="screen-title">{t('joinRoom')}</h2>
        {nameField}
        <label>{t('roomCode')}</label>
        <input
          className="text code"
          value={code}
          inputMode="numeric"
          maxLength={4}
          placeholder="0000"
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
        />
        <BackPicker value={settings.back} onPick={(back) => set({ back })} />
        <button className="primary" disabled={!ok} onClick={() => withName((n) => onJoin(n, code))}>
          {t('join')}
        </button>
        <button className="link" onClick={() => setScreen('menu')}>{t('backHome')}</button>
      </div>
    );
  }

  return (
    <div className="setup home">
      <Logo />
      <div className="panel">{nameField}</div>
      <div className="menu">
        <button className="primary" onClick={() => withName(() => setScreen('create'))}>
          <Icon d="M12 5v14M5 12h14" />
          {t('createRoom')}
        </button>
        <button className="primary alt" onClick={() => withName(() => setScreen('join'))}>
          <Icon d="M10 4 8 20M16 4l-2 16M4 9h16M3 15h16" />
          {t('joinRoom')}
        </button>
        <button className="primary ghost" onClick={onOffline}>
          <Icon d="M12 3v3M7 8h10a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-5a3 3 0 0 1 3-3ZM9 13h.01M15 13h.01" />
          {t('playOffline')}
        </button>
      </div>
      <OpenTables onJoin={(code) => withName((n) => onJoin(n, code))} />
      <p className="credits">{t('credits')}</p>
    </div>
  );
}

/** Открытые столы: кто сидит, сколько мест свободно, вход одним нажатием. Обновляется каждые 5 секунд. */
function OpenTables({ onJoin }: { onJoin: (code: string) => void }) {
  const [tables, setTables] = useState<TableListItem[] | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch(`${import.meta.env.BASE_URL}api/rooms`)
        .then((r) => (r.ok ? r.json() : []))
        .then((list: TableListItem[]) => alive && setTables(list))
        .catch(() => alive && setTables([]));
    load();
    const id = setInterval(load, 5000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  return (
    <div className="tables">
      <label>{t('openTables')}</label>
      {tables === null && <p className="hint center">{t('loading')}</p>}
      {tables?.length === 0 && <p className="hint center">{t('noTables')}</p>}
      {tables?.map((tb) => {
        const free = tb.seats.filter((s) => s.kind === 'empty').length;
        const canJoin = !tb.started && free > 0;
        const shaqa = tb.config.shaqa === 'C' ? '6♣' : tb.config.shaqa === 'S' ? '6♠' : t('shaqa.none');
        return (
          <div key={tb.code} className={`table-item${canJoin ? '' : ' busy'}`}>
            <div className="ti-head">
              <span className="ti-mode">{t(`mode.${tb.config.mode}`)}</span>
              <span className="ti-meta">{t('shaqa')}: {shaqa} · #{tb.code}</span>
            </div>
            <div className="ti-seats">
              {tb.seats.map((s, i) => (
                <span key={i} className={`ti-seat ${s.kind}`}>{s.kind === 'empty' ? t('freeSeat') : s.name}</span>
              ))}
            </div>
            <div className="ti-foot">
              <span className="ti-state">{tb.started ? t('tableInGame') : t('freeSeats', { n: free })}</span>
              <button className="btn-sm join" disabled={!canJoin} onClick={() => onJoin(tb.code)}>{t('sit')}</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function BackPicker({ value, onPick }: { value: string; onPick: (b: (typeof BACKS)[number]) => void }) {
  return (
    <>
      <label>{t('back')}</label>
      <div className="backs">
        {BACKS.map((b) => (
          <button key={b} className={b === value ? 'on' : ''} onClick={() => onPick(b)}>
            <img src={backUrl(b)} alt="" />
            <span>{t(`back.${b}`)}</span>
          </button>
        ))}
      </div>
    </>
  );
}

/** Логотип: веер из трёх карт и название. */
export function Logo({ small }: { small?: boolean }) {
  const cards = ['AS', 'KH', '6C'];
  return (
    <div className={`logo${small ? ' small' : ''}`}>
      <div className="logo-fan">
        {cards.map((c, i) => (
          <img key={c} src={`${import.meta.env.BASE_URL}cards/${c}.svg`} alt="" style={{ '--i': i - 1 } as React.CSSProperties} />
        ))}
      </div>
      <h1>{t('title')}</h1>
      <p className="sub">{t('subtitle')}</p>
    </div>
  );
}

function Icon({ d }: { d: string }) {
  return (
    <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

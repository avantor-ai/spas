// Главный экран: имя, игра с ботами, создать комнату, войти по коду.

import { useState } from 'react';
import { type GameConfig, type Mode } from '../engine';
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
}

export function Home({ initialCode, onOffline, onCreate, onJoin }: Props) {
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
    const n = name.trim();
    if (!n) {
      setNeedName(true);
      return;
    }
    saveName(n);
    fn(n);
  };

  const nameField = (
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
    </>
  );

  if (screen === 'create') {
    return (
      <div className="setup">
        <h1>{t('title')}</h1>
        <p className="sub">{t('createRoom')}</p>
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
        <h1>{t('title')}</h1>
        <p className="sub">{t('joinRoom')}</p>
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
      <h1>{t('title')}</h1>
      <p className="sub">{t('subtitle')}</p>
      {nameField}
      <button className="primary" onClick={() => withName(() => setScreen('create'))}>{t('createRoom')}</button>
      <button className="primary alt" onClick={() => withName(() => setScreen('join'))}>{t('joinRoom')}</button>
      <button className="primary ghost" onClick={onOffline}>{t('playOffline')}</button>
      <p className="credits">{t('credits')}</p>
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

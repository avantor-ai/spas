// Вход / регистрация и профиль игрока со статистикой и таблицей лидеров.

import { useEffect, useState } from 'react';
import type { Mode } from '../engine';
import type { LeaderRow, Profile } from '../shared/accounts';
import { ApiError, type Auth, api } from './auth';
import { Logo } from './Home';
import { t } from './i18n';
import { Choice } from './Setup';

const MODES: Mode[] = ['1v1', '2v2', '3v3', 'three'];

export function AuthScreen({ onDone, onBack }: { onDone: (a: Auth) => void; onBack: () => void }) {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onDone(tab === 'login' ? await api.login(username, password) : await api.register(username, password));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('somethingWrong'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="setup">
      <Logo small />
      <div className="tabs">
        <button className={tab === 'login' ? 'on' : ''} onClick={() => setTab('login')}>{t('signIn')}</button>
        <button className={tab === 'register' ? 'on' : ''} onClick={() => setTab('register')}>{t('signUp')}</button>
      </div>
      <form className="panel" onSubmit={submit}>
        <label>{t('username')}</label>
        <input
          className="text"
          value={username}
          maxLength={16}
          autoComplete="username"
          autoCapitalize="off"
          placeholder={t('usernamePlaceholder')}
          onChange={(e) => setUsername(e.target.value)}
        />
        <label>{t('password')}</label>
        <input
          className="text"
          type="password"
          value={password}
          autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
          placeholder={tab === 'register' ? t('passwordHint') : ''}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && <p className="hint err">{error}</p>}
        <button className="primary" type="submit" disabled={busy || !username.trim() || !password} style={{ marginTop: 18 }}>
          {tab === 'login' ? t('signIn') : t('createAccount')}
        </button>
      </form>
      {tab === 'register' && <p className="hint center">{t('accountWhy')}</p>}
      <button className="link" onClick={onBack}>{t('backHome')}</button>
    </div>
  );
}

const pct = (won: number, played: number) => (played ? Math.round((won / played) * 100) : 0);

export function ProfileScreen({ auth, onLogout, onBack, onExpired }: { auth: Auth; onLogout: () => void; onBack: () => void; onExpired: () => void }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('2v2');
  const [leaders, setLeaders] = useState<LeaderRow[] | null>(null);

  useEffect(() => {
    api.me(auth.token).then(setProfile, (e) => {
      if (e instanceof ApiError && e.status === 401) onExpired();
      else setError(e instanceof ApiError ? e.message : t('somethingWrong'));
    });
  }, [auth.token]);

  useEffect(() => {
    setLeaders(null);
    api.leaderboard(mode).then(setLeaders, () => setLeaders([]));
  }, [mode]);

  return (
    <div className="setup profile">
      <div className="me-card">
        <div className="me-avatar">{auth.user.username[0]?.toUpperCase()}</div>
        <div>
          <div className="me-name">{auth.user.username}</div>
          {profile && <div className="me-since">{t('since', { date: new Date(profile.since).toLocaleDateString('ru-RU') })}</div>}
        </div>
      </div>

      {error && <p className="hint err">{error}</p>}
      {!profile && !error && <p className="sub center">{t('loading')}</p>}

      {profile && (
        <>
          <div className="stat-grid">
            <Stat value={profile.total.played} label={t('statPlayed')} />
            <Stat value={profile.total.won} label={t('statWon')} />
            <Stat value={`${pct(profile.total.won, profile.total.played)}%`} label={t('statWinRate')} />
            <Stat value={profile.total.goat} label={t('statGoat')} />
          </div>

          <label>{t('byMode')}</label>
          <div className="mode-list">
            {MODES.map((m) => {
              const s = profile.byMode[m];
              return (
                <div key={m} className="mode-row">
                  <div className="mode-name">{t(`mode.${m}`)}</div>
                  <div className="mode-rating">
                    <b>{s.rating}</b>
                    <span>{t('rating')}</span>
                  </div>
                  <div className="mode-stats">
                    {t('modeLine', { played: s.played, won: s.won, pct: pct(s.won, s.played), goat: s.goat })}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      <label>{t('leaderboard')}</label>
      <Choice<Mode> value={mode} options={MODES.map((m) => [m, t(`mode.${m}`)])} onPick={setMode} />
      <div className="leaders">
        {leaders === null && <p className="sub center">{t('loading')}</p>}
        {leaders?.length === 0 && <p className="sub center">{t('noLeaders')}</p>}
        {leaders?.map((r, i) => (
          <div key={r.username} className={`leader${r.username === auth.user.username ? ' me' : ''}`}>
            <span className={`place p${i + 1}`}>{i + 1}</span>
            <span className="lname">{r.username}</span>
            <span className="lgames">{t('leaderGames', { played: r.played, won: r.won })}</span>
            <b className="lrating">{r.rating}</b>
          </div>
        ))}
      </div>

      <button className="primary ghost" onClick={onLogout} style={{ marginTop: 22 }}>{t('signOut')}</button>
      <button className="link" onClick={onBack}>{t('backHome')}</button>
    </div>
  );
}

function Stat({ value, label }: { value: number | string; label: string }) {
  return (
    <div className="stat">
      <b>{value}</b>
      <span>{label}</span>
    </div>
  );
}

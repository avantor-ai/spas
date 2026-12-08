// Онлайн: лобби комнаты и игра. Всё состояние партии — на сервере, здесь только показываем.

import { useEffect, useState } from 'react';
import { MODES, sideOf } from '../engine';
import { t } from './i18n';
import { Results } from './Results';
import { loadSettings } from './settings';
import { Table } from './Table';
import { type Intent, type Online, useOnline } from './useOnline';

export function OnlineGame({ intent, onExit }: { intent: Intent; onExit: () => void }) {
  const o = useOnline(intent);
  const back = loadSettings().back;

  const exit = () => {
    o.leave();
    onExit();
  };

  // не смогли войти (нет комнаты) — показываем ошибку и возвращаемся
  if (o.failed && !o.room) {
    return (
      <div className="setup">
        <h1>{t('title')}</h1>
        <p className="banner">{o.error ?? t('roomNotFound')}</p>
        <button className="primary" onClick={onExit}>{t('backHome')}</button>
      </div>
    );
  }

  if (!o.room || !o.you) {
    return (
      <div className="setup center">
        <p className="sub">{t('connecting')}</p>
        <button className="link" onClick={exit}>{t('cancel')}</button>
      </div>
    );
  }

  const inGame = o.room.started && o.view && o.you.seat !== null;
  if (!inGame) return <Lobby o={o} onExit={exit} />;

  const v = o.view!;
  const me = v.me;
  const showResults = v.phase === 'roundOver' || v.phase === 'gameOver';
  const over = v.phase === 'gameOver';
  const waiting = o.room.seats
    .map((s, i) => ({ s, i }))
    .filter(({ s, i }) => s.kind === 'human' && s.connected && !o.room!.ready[i])
    .map(({ s }) => s.name);
  const iAmReady = o.room.ready[me];
  const myRating = o.room.ratings[me];
  const ratingLine = over && myRating !== null && myRating !== undefined && (
    <p className={`rating-change${myRating > 0 ? ' up' : myRating < 0 ? ' down' : ''}`}>
      {myRating === 0 ? t('ratingSame') : t('ratingChange', { d: myRating > 0 ? `+${myRating}` : String(myRating) })}
    </p>
  );

  return (
    <>
      <Table
        view={v}
        names={o.names}
        back={back}
        onMove={(m) => o.send({ t: 'move', move: m })}
        onMenu={() => window.confirm(t('leaveOnline')) && exit()}
        error={o.error}
      />
      {!o.connected && <div className="offline-badge">{t('reconnecting')}</div>}
      {showResults && (
        <Results
          view={v}
          names={o.names}
          onNext={() => undefined}
          onNewGame={() => undefined}
          action={
            over ? (
              <>
              {ratingLine}
              {o.you.host ? (
                <button className="primary" onClick={() => o.send({ t: 'start' })}>{t('newGame')}</button>
              ) : (
                <p className="muted">{t('waitHostNewGame')}</p>
              )}
              </>
            ) : iAmReady ? (
              <p className="muted">{t('waitingFor', { names: waiting.join(', ') })}</p>
            ) : (
              <button className="primary" onClick={() => o.send({ t: 'ready' })}>{t('imReady')}</button>
            )
          }
        />
      )}
    </>
  );
}

function Lobby({ o, onExit }: { o: Online; onExit: () => void }) {
  const room = o.room!;
  const you = o.you!;
  const mode = room.config.mode;
  const teams = MODES[mode].teams;
  const link = `${location.origin}${location.pathname}?room=${room.code}`;
  const [copied, setCopied] = useState(false);
  const allFilled = room.seats.every((s) => s.kind !== 'empty');

  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(id);
  }, [copied]);

  const share = async () => {
    const text = t('shareText', { code: room.code });
    try {
      if (navigator.share) {
        await navigator.share({ title: t('title'), text, url: link });
        return;
      }
    } catch {
      /* отменили — пробуем скопировать */
    }
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      window.prompt(t('copyLink'), link);
    }
  };

  const shaqaLabel = room.config.shaqa === 'C' ? t('shaqa.C') : room.config.shaqa === 'S' ? t('shaqa.S') : t('shaqa.none');

  return (
    <div className="setup lobby">
      <p className="sub">{t('roomCode')}</p>
      <div className="room-code">{room.code}</div>
      <p className="sub">
        {t(`mode.${mode}`)} · {t('shaqa')}: {shaqaLabel}
      </p>
      <button className="primary alt" onClick={share}>{copied ? t('copied') : t('invite')}</button>

      <label>{t('players')}</label>
      <div className="seats">
        {room.seats.map((s, i) => {
          const mine = you.seat === i;
          return (
            <div key={i} className={`seat${mine ? ' mine' : ''}`}>
              <span>
                {teams && <i className={`team t${sideOf(mode, i)}`}>{t('team', { n: sideOf(mode, i) + 1 })}</i>}
                {s.kind === 'empty' ? <em>{t('freeSeat')}</em> : s.name}
                {mine && <em> · {t('you')}</em>}
                {s.kind === 'bot' && <em> · {t('bot')}</em>}
                {s.kind === 'human' && !s.connected && <em> · {t('offline')}</em>}
              </span>
              <span className="seat-actions">
                {s.kind === 'empty' && !mine && (
                  <button className="btn-sm" onClick={() => o.send({ t: 'sit', seat: i })}>{t('sitHere')}</button>
                )}
                {you.host && s.kind === 'empty' && (
                  <button className="btn-sm" onClick={() => o.send({ t: 'bot', seat: i, on: true })}>+ {t('bot')}</button>
                )}
                {you.host && s.kind === 'bot' && (
                  <button className="btn-sm" onClick={() => o.send({ t: 'bot', seat: i, on: false })}>{t('removeBot')}</button>
                )}
              </span>
            </div>
          );
        })}
        {teams && <p className="hint">{t('teamsHint')}</p>}
      </div>

      {o.error && <p className="hint err">{o.error}</p>}
      {room.started && you.seat === null && <p className="banner">{t('gameInProgress')}</p>}

      {you.host ? (
        <button className="primary" disabled={!allFilled} onClick={() => o.send({ t: 'start' })}>
          {allFilled ? t('start') : t('fillSeats')}
        </button>
      ) : (
        <p className="hint center">{t('waitHost')}</p>
      )}
      <button className="link" onClick={onExit}>{t('leaveRoom')}</button>
    </div>
  );
}

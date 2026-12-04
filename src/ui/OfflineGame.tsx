// Игра на одном устройстве: с ботами и/или несколько людей по очереди.

import { useEffect, useState } from 'react';
import { type GameState, MODES, RuleError, applyAction, createGame, viewFor } from '../engine';
import { autoMove } from '../shared/autoplay';
import { t } from './i18n';
import { Results } from './Results';
import { type Settings, loadSettings, saveSettings, seatNames } from './settings';
import { Setup } from './Setup';
import { type Move, Table } from './Table';

const PLAYING = ['lead', 'respond', 'decide'];

export function OfflineGame({ onExit }: { onExit: () => void }) {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [game, setGame] = useState<GameState | null>(null);
  const [viewer, setViewer] = useState(0);
  const [handoff, setHandoff] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const seats = MODES[settings.mode].seats;
  const isHuman = (s: number) => s === 0 || settings.humans[s];
  const humanCount = Array.from({ length: seats }, (_, s) => s).filter(isHuman).length;
  const names = seatNames(settings);

  // ходы ботов и автоматическая отдача взятки
  useEffect(() => {
    if (!game) return;
    const auto = autoMove(game, !isHuman(game.round.turn));
    if (!auto) return;
    const id = setTimeout(() => setGame((g) => (g === game ? applyAction(g, auto.action) : g)), auto.delay);
    return () => clearTimeout(id);
  }, [game]);

  // игра по очереди на одном устройстве: передаём ход следующему человеку
  useEffect(() => {
    if (!game || !PLAYING.includes(game.phase)) return;
    const turn = game.round.turn;
    if (isHuman(turn) && turn !== viewer) {
      if (humanCount > 1) setHandoff(turn);
      else setViewer(turn);
    }
  }, [game]);

  useEffect(() => {
    if (!error) return;
    const id = setTimeout(() => setError(null), 2500);
    return () => clearTimeout(id);
  }, [error]);

  const start = () => {
    saveSettings(settings);
    setGame(createGame({ mode: settings.mode, shaqa: settings.shaqa }, { seed: Date.now() }));
    setViewer(0);
    setHandoff(null);
  };

  const move = (m: Move) => {
    if (!game) return;
    try {
      setGame(applyAction(game, { ...m, player: viewer } as never));
      setError(null);
    } catch (e) {
      if (e instanceof RuleError) setError(e.message);
      else throw e;
    }
  };

  if (!game) {
    return (
      <Setup
        settings={settings}
        onChange={(s) => {
          setSettings(s);
          saveSettings(s);
        }}
        onStart={start}
        onBack={onExit}
      />
    );
  }

  const view = viewFor(game, viewer);
  const showResults = game.phase === 'roundOver' || game.phase === 'gameOver';

  return (
    <>
      <Table
        view={view}
        names={names}
        back={settings.back}
        onMove={move}
        onMenu={() => window.confirm(t('leave')) && setGame(null)}
        error={error}
      />
      {showResults && (
        <Results
          view={view}
          names={names}
          onNext={() => setGame(applyAction(game, { type: 'nextRound' }))}
          onNewGame={() => setGame(null)}
        />
      )}
      {handoff !== null && (
        <div className="modal-bg solid">
          <div className="modal">
            <h2>{t('passTo')}</h2>
            <p className="big">{names[handoff]}</p>
            <button
              className="primary"
              onClick={() => {
                setViewer(handoff);
                setHandoff(null);
              }}
            >
              {t('ready')}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

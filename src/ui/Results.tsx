import type { ReactNode } from 'react';
import { type PlayerView, MODES, sideOf } from '../engine';
import { t } from './i18n';

interface Props {
  view: PlayerView;
  names: string[];
  onNext: () => void;
  onNewGame: () => void;
  /** Своя кнопка вместо «Следующая раздача» / «Новая партия» (онлайн: «Готов», ожидание). */
  action?: ReactNode;
}

export function Results({ view: v, names, onNext, onNewGame, action }: Props) {
  const res = v.results.at(-1);
  if (!res) return null;
  const mode = v.config.mode;
  const teams = MODES[mode].teams;
  const seatCount = MODES[mode].seats;
  const sideMembers = (side: number) =>
    Array.from({ length: seatCount }, (_, s) => s).filter((s) => sideOf(mode, s) === side).map((s) => names[s]);
  const label = (side: number) => (teams ? sideMembers(side).join(', ') : names[side]);
  const sides = [...new Set(Array.from({ length: seatCount }, (_, s) => sideOf(mode, s)))];
  const over = v.phase === 'gameOver';
  // выбывший получает штрафы только на первом этапе — значит, он выбыл именно в этой раздаче
  const justEliminated = v.eliminated !== null && !over && res.penalties[v.eliminated] > 0;

  return (
    <div className="modal-bg">
      <div className="modal">
        <h2>{over ? t('gameOver') : t('roundOver', { n: res.round })}</h2>
        <p className="muted">{t('multiplier', { m: res.multiplier })}</p>
        {res.draw && <p className="banner">{t('draw')}</p>}
        <table>
          <thead>
            <tr>
              <th />
              <th>{t('points')}</th>
              <th>{t('tricks')}</th>
              <th>{t('penalty')}</th>
              <th>{t('total')}</th>
            </tr>
          </thead>
          <tbody>
            {sides.map((s) => (
              <tr key={s} className={v.losers.includes(s) ? 'lost' : ''}>
                <td className="who">{label(s)}</td>
                <td>{res.points[s]}</td>
                <td>{res.tricks[s]}</td>
                <td>{res.penalties[s] ? `+${res.penalties[s]}` : '0'}</td>
                <td><b>{v.penalties[s]}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
        {justEliminated && v.eliminated !== null && <p className="banner">{t('eliminated', { name: names[v.eliminated] })}</p>}
        {over && <p className="banner big">{t('goat', { names: v.losers.map(label).join(', ') })}</p>}
        {action ?? (<button className="primary" onClick={over ? onNewGame : onNext}>{over ? t('newGame') : t('nextRound')}</button>)}
      </div>
    </div>
  );
}

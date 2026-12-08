import { type ReactNode, useEffect, useState } from 'react';
import { type PlayerView, MODES, sideOf } from '../engine';
import { RESULTS_DELAY } from '../shared/timing';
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
  // ждём, пока последняя взятка доиграет на столе
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setShown(true), RESULTS_DELAY);
    return () => clearTimeout(id);
  }, []);

  const res = v.results.at(-1);
  if (!res || !shown) return null;
  const mode = v.config.mode;
  const spec = MODES[mode];
  const seatCount = spec.seats;
  const sideMembers = (side: number) =>
    Array.from({ length: seatCount }, (_, s) => s).filter((s) => sideOf(mode, s) === side).map((s) => names[s]);
  const label = (side: number) => (spec.teams ? sideMembers(side).join(', ') : names[side]);
  const sides = [...new Set(Array.from({ length: seatCount }, (_, s) => sideOf(mode, s)))];
  const mySide = sideOf(mode, v.me);
  const over = v.phase === 'gameOver';
  // выбывший получает штрафы только на первом этапе — значит, он выбыл именно в этой раздаче
  const justEliminated = v.eliminated !== null && !over && res.penalties[v.eliminated] > 0;

  return (
    <div className="modal-bg">
      <div className={`result-card${over ? ' over' : ''}`}>
        <div className="rc-head">
          <div>
            <div className="rc-kicker">{over ? t('gameOver') : t('roundOver', { n: res.round })}</div>
            {over && <div className="rc-goat">{t('goat', { names: v.losers.map(label).join(', ') })}</div>}
          </div>
          <span className={`rc-mult${res.multiplier > 1 ? ' hot' : ''}`}>×{res.multiplier}</span>
        </div>

        {res.draw && <p className="rc-note">{t('draw')}</p>}

        <div className="rc-sides">
          {sides.map((s) => {
            const lost = over ? v.losers.includes(s) : res.penalties[s] > 0;
            const total = v.penalties[s];
            return (
              <div key={s} className={`rc-side${lost ? ' lost' : ' won'}${s === mySide ? ' mine' : ''}`}>
                <div className="rc-top">
                  <span className="rc-who">{label(s)}</span>
                  {s === mySide && <span className="rc-you">{spec.teams ? t('we') : t('you')}</span>}
                </div>
                <div className="rc-stats">
                  <div><b>{res.points[s]}</b><span>{t('points')}</span></div>
                  <div><b>{res.tricks[s]}</b><span>{t('tricks')}</span></div>
                  <div className="pen"><b>{res.penalties[s] ? `+${res.penalties[s]}` : '0'}</b><span>{t('penalty')}</span></div>
                </div>
                <div className="rc-bar">
                  <i style={{ width: `${Math.min(100, (total / spec.limit) * 100)}%` }} />
                </div>
                <div className="rc-total">
                  {t('total')}: <b>{total}</b> / {spec.limit}
                </div>
              </div>
            );
          })}
        </div>

        {justEliminated && v.eliminated !== null && <p className="rc-note">{t('eliminated', { name: names[v.eliminated] })}</p>}
        <div className="rc-action">
          {action ?? (
            <button className="primary" onClick={over ? onNewGame : onNext}>{over ? t('newGame') : t('nextRound')}</button>
          )}
        </div>
      </div>
    </div>
  );
}

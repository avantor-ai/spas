import { useEffect, useMemo, useState } from 'react';
import {
  type CardId, type PlayView, type PlayerView, type Suit,
  MODES, beatingSets, canBeatAll, isValidLead, sideOf, strength, suitOf,
} from '../engine';
import { type BackKind, backUrl } from './backs';
import { t } from './i18n';
import { COLLECT_MS, DEAL_STEP, FLY_MS, REVEAL_HOLD, drawDelay } from '../shared/timing';

/** Где лежит прикуп (откуда летят карты добора). */
const TALON_POS: [number, number] = [9, 56];

const SUIT_SYMBOL: Record<Suit, string> = { S: '♠', C: '♣', D: '♦', H: '♥' };
const RED = (s: Suit) => s === 'D' || s === 'H';
const cardUrl = (c: CardId) => `${import.meta.env.BASE_URL}cards/${c}.svg`;

/** Центр взятки на столе (в % ширины и высоты стола). */
const CENTER: [number, number] = [50, 42];
/** Где «сижу» я — для анимаций. */
const ME_POS: [number, number] = [50, 86];

export function rankLabel(c: CardId): string {
  const r = c.slice(0, -1);
  const ru: Record<string, string> = { J: 'В', Q: 'Д', K: 'К', A: 'Т' };
  return ru[r] ?? r;
}

export function cardLabel(c: CardId): string {
  return rankLabel(c) + SUIT_SYMBOL[suitOf(c)];
}

/** Масть на белой плашке: чёрная или красная, хорошо видно на зелёном. */
export function SuitBadge({ suit, text }: { suit: Suit; text?: string }) {
  return (
    <span className={`suit-badge${RED(suit) ? ' red' : ''}`}>
      {text}
      {SUIT_SYMBOL[suit]}
    </span>
  );
}

export type Move =
  | { type: 'lead' | 'beat' | 'cover'; cards: CardId[] }
  | { type: 'endTrick' };

interface Props {
  view: PlayerView;
  names: string[];
  back: BackKind;
  onMove: (m: Move) => void;
  onMenu: () => void;
  error: string | null;
}

/** Места соперников вокруг стола (в %), по часовой стрелке, начиная слева от меня. */
function seatPositions(k: number): [number, number][] {
  switch (k) {
    case 1: return [[50, 9]];
    case 2: return [[14, 24], [86, 24]];
    case 3: return [[13, 30], [50, 9], [87, 30]];
    case 4: return [[11, 40], [26, 12], [74, 12], [89, 40]];
    default: return [[10, 34], [20, 12], [50, 7], [80, 12], [90, 34]];
  }
}

function Card({ c, small, glow }: { c: CardId; small?: boolean; glow?: boolean }) {
  return <img className={`card${small ? ' small' : ''}${glow ? ' glow' : ''}`} src={cardUrl(c)} alt={cardLabel(c)} draggable={false} />;
}

function Back({ back, small }: { back: BackKind; small?: boolean }) {
  return <img className={`card${small ? ' small' : ''}`} src={backUrl(back)} alt="" draggable={false} />;
}

/** Стопка взятых взяток рядом с игроком. */
function Pile({ count, back }: { count: number; back: BackKind }) {
  if (count === 0) return null;
  return (
    <div className="pile" title={t('tricks')}>
      {Array.from({ length: Math.min(count, 4) }, (_, k) => (
        <img key={k} src={backUrl(back)} alt="" style={{ transform: `translate(${k * 2}px, ${-k * 2}px) rotate(90deg)` }} />
      ))}
      <span>{count}</span>
    </div>
  );
}

const between = (from: [number, number], to: [number, number]) =>
  ({ left: `${from[0]}%`, top: `${from[1]}%`, '--tx': `${to[0] - from[0]}cqw`, '--ty': `${to[1] - from[1]}cqh` }) as React.CSSProperties;

const offset = ([x, y]: [number, number]) =>
  ({ '--fx': `${x - CENTER[0]}cqw`, '--fy': `${y - CENTER[1]}cqh` }) as React.CSSProperties;

export function Table({ view: v, names, back, onMove, onMenu, error }: Props) {
  const r = v.round;
  const me = v.me;
  const mode = v.config.mode;
  const teams = MODES[mode].teams;
  const playing = ['lead', 'respond', 'decide'].includes(v.phase);
  const myTurn = r.turn === me && playing;
  const [selected, setSelected] = useState<CardId[]>([]);
  const [hint, setHint] = useState<string | null>(null);

  // сбрасываем выбор, когда меняется ход или рука
  const handKey = r.hand.join(',') + v.phase + r.turn;
  useEffect(() => setSelected([]), [handKey]);
  useEffect(() => setHint(null), [selected.join(','), handKey]);

  // Новый козырь не выдаём раньше времени: рука и метка «козырь» меняются,
  // только когда игрок, взявший карту, показал её всем.
  const revealing = !r.trick && r.lastTrick !== null && r.lastDraw.some((d) => d.reveal);
  const revealIdx = r.lastDraw.findIndex((d) => d.reveal);
  // запасной таймер; обычно козырь меняется по началу анимации показа карты (ниже)
  const revealAt = revealing ? drawDelay(revealIdx, revealIdx) + FLY_MS + 1500 : 0;
  const [shownTrump, setShownTrump] = useState(r.trump);
  useEffect(() => {
    if (r.trump === shownTrump) return;
    if (!revealAt) return setShownTrump(r.trump);
    const id = setTimeout(() => setShownTrump(r.trump), revealAt);
    return () => clearTimeout(id);
  }, [r.trump, revealAt]);
  const trumpShown = shownTrump === r.trump;

  const hand = useMemo(() => {
    const order: Suit[] = (['S', 'C', 'D', 'H'] as Suit[]).filter((s) => s !== shownTrump).concat(shownTrump);
    return [...r.hand].sort((a, b) => order.indexOf(suitOf(a)) - order.indexOf(suitOf(b)) || strength(a) - strength(b));
  }, [r.hand, shownTrump]);

  const toggle = (c: CardId) => {
    if (!myTurn) return;
    setSelected((sel) => (sel.includes(c) ? sel.filter((x) => x !== c) : [...sel, c]));
  };

  const others: number[] = [];
  for (let s = (me + 1) % r.handCounts.length; s !== me; s = (s + 1) % r.handCounts.length) {
    if (v.active.includes(s)) others.push(s);
  }
  const pos = seatPositions(others.length);
  const posOf = (seat: number): [number, number] => (seat === me ? ME_POS : pos[others.indexOf(seat)] ?? CENTER);

  const trick = r.trick;
  const n = trick?.n ?? 0;
  const shaqa = v.config.shaqa ? (`6${v.config.shaqa}` as CardId) : null;
  const canBeat = trick && selected.length === n && canBeatAll(selected, trick.top, r.trump, shaqa);
  const mayBeat = trick && (trick.circle === 1 || trick.inTheme.includes(me));
  const nothingToBeat = v.phase === 'decide' && myTurn && trick !== null
    && beatingSets(r.hand, trick.top, r.trump, shaqa).length === 0;

  /** Кнопки всегда нажимаются: если ход не получается — объясняем почему. */
  const attempt = (type: 'lead' | 'beat' | 'cover') => {
    if (selected.length === 0) return setHint(type === 'lead' ? t('pickLead') : t('pick', { n }));
    if (type === 'lead') {
      if (!isValidLead(selected)) return setHint(t('badLead'));
    } else {
      if (selected.length !== n) return setHint(t('pick', { n }));
      if (type === 'beat' && !canBeat) return setHint(t('cantBeat'));
    }
    onMove({ type, cards: selected });
  };

  // ── подсказка и кнопки ──
  let status = '';
  let buttons: JSX.Element | null = null;
  if (playing && !myTurn) {
    status = t(`waiting.${v.phase}` as 'waiting.lead', { name: names[r.turn] });
  } else if (v.phase === 'lead') {
    status = t('yourLead');
    buttons = <button className={`act orange${isValidLead(selected) ? '' : ' dim'}`} onClick={() => attempt('lead')}>{t('lead')}</button>;
  } else if (v.phase === 'respond') {
    status = !mayBeat ? t('onlyCover', { n }) : selected.length === n ? t('yourTurn') : t('pick', { n });
    buttons = (
      <>
        {mayBeat && <button className={`act orange${canBeat ? '' : ' dim'}`} onClick={() => attempt('beat')}>{t('beat')}</button>}
        <button className={`act blue${selected.length === n ? '' : ' dim'}`} onClick={() => attempt('cover')}>{t('cover')}</button>
      </>
    );
  } else if (v.phase === 'decide') {
    if (nothingToBeat) {
      status = t('nothingToBeat', { name: names[trick!.topPlayer] });
    } else {
      status = t('yourDecide');
      buttons = (
        <>
          <button className={`act orange${canBeat ? '' : ' dim'}`} onClick={() => attempt('beat')}>{t('newCircle')}</button>
          <button className="act blue" onClick={() => onMove({ type: 'endTrick' })}>{t('giveTrick')}</button>
        </>
      );
    }
  }

  // ── счёт ──
  const sideLabel = (side: number) => (teams ? (side === sideOf(mode, me) ? t('we') : t('they')) : names[side]);
  const sides = [...new Set(v.active.map((s) => sideOf(mode, s)))];
  const mySide = sideOf(mode, me);

  // ── центр стола ──
  const tricksDone = r.tricksTaken.reduce((a, b) => a + b, 0);
  const collecting = !trick && r.lastTrick !== null;
  const dealing = !trick && r.lastTrick === null;
  const revealIndex = r.lastDraw.findIndex((d) => d.reveal);
  // порядок раздачи: слева от сдающего по кругу
  const dealOrder: number[] = [];
  for (let k = 1; k <= r.handCounts.length; k++) {
    const s = (r.dealer + k) % r.handCounts.length;
    if (v.active.includes(s)) dealOrder.push(s);
  }
  /** Когда долетает до меня каждая новая карта руки (мс), чтобы она появилась вовремя. */
  const arriveAt = new Map<CardId, number>();
  if (collecting) {
    r.lastDraw.forEach((d, i) => d.player === me && d.card && arriveAt.set(d.card, drawDelay(i, revealIndex) + FLY_MS));
  }
  if (dealing) {
    const myIdx = dealOrder.indexOf(me);
    r.hand.forEach((c, k) => arriveAt.set(c, (k * dealOrder.length + myIdx) * DEAL_STEP + FLY_MS));
  }
  const allPlays: PlayView[] = trick ? trick.plays : r.lastTrick?.plays ?? [];
  const circleNow = allPlays.reduce((m, p) => Math.max(m, p.circle), 1);
  const shownPlays = allPlays.filter((p) => p.circle === circleNow);
  const oldCircles = Array.from({ length: circleNow - 1 }, (_, i) => allPlays.filter((p) => p.circle === i + 1));
  const topPlayer = trick ? trick.topPlayer : r.lastTrick?.winner;
  const topIndex = shownPlays.findLastIndex((q) => q.player === topPlayer && q.kind !== 'cover');
  const lastPlay = trick?.plays.at(-1);

  // «взятку забрал …» показываем, пока карты уходят со стола
  const [noteDone, setNoteDone] = useState(-1);
  useEffect(() => {
    if (!collecting) return;
    const id = setTimeout(() => setNoteDone(tricksDone), COLLECT_MS + 400);
    return () => clearTimeout(id);
  }, [collecting, tricksDone]);
  let note = '';
  // в начале раздачи — кто сдаёт (со 2-й раздачи это тот, кто взял последнюю карту) и кто ходит первым
  if (dealing && playing) {
    const key = r.dealer === me ? (r.number > 1 ? 'dealInfoMeLast' : 'dealInfoMe') : r.number > 1 ? 'dealInfoLast' : 'dealInfo';
    note = t(key, {
      dealer: names[r.dealer],
      leader: r.turn === me ? t('youLead') : names[r.turn],
    });
  } else if (collecting && noteDone !== tricksDone) note = r.lastTrick!.winner === me ? t('tookTrickMe') : t('tookTrick', { name: names[r.lastTrick!.winner] });

  const bubble = (seat: number) =>
    lastPlay && lastPlay.player === seat ? (
      <div key={`${tricksDone}-${trick!.plays.length}`} className={`bubble ${lastPlay.kind}`}>{t(`did.${lastPlay.kind}`)}</div>
    ) : null;

  return (
    <div className="table">
      <div className="felt" />
      <div className="topbar">
        <button className="icon" onClick={onMenu} aria-label={t('menu')}>☰</button>
        <div className="score">
          {sides.map((s, i) => (
            <span key={s}>
              {i > 0 && <span className="sep">:</span>}
              <span className={s === mySide ? 'mine' : ''}>{sideLabel(s)} {v.penalties[s]}</span>
            </span>
          ))}
        </div>
        <span className={`mult${r.multiplier > 1 ? ' hot' : ''}`}>×{r.multiplier}</span>
      </div>

      {others.map((s, i) => {
        const [x, y] = pos[i];
        const partner = teams && sideOf(mode, s) === mySide;
        const count = r.handCounts[s];
        const turn = r.turn === s && playing;
        return (
          <div key={s} className={`opp${turn ? ' turn' : ''}`} style={{ left: `${x}%`, top: `${y}%` }}>
            <div className={`avatar${turn ? ' turn' : ''}${teams ? (partner ? ' ally' : ' foe') : ''}`}>
              {names[s][0]}
              <span className="cnt">{count}</span>
            </div>
            <div className="name">{names[s]}</div>
            {turn && <div className="thinking">{t('thinks')}</div>}
            <div className="tags">
              {r.dealer === s && <span className="dealer">{t('dealer')}</span>}
              {trick && trick.inTheme.includes(s) && <span className="hot">{t('inTheme')}</span>}
            </div>
            <div className="minifan">
              {Array.from({ length: Math.min(count, 6) }, (_, k) => {
                const d = k - (Math.min(count, 6) - 1) / 2;
                return <img key={k} src={backUrl(back)} alt="" style={{ transform: `translateX(${d * 5}px) rotate(${d * 9}deg)` }} />;
              })}
            </div>
            <Pile count={r.tricksTaken[s]} back={back} />
            {bubble(s)}
          </div>
        );
      })}

      <div className="talon">
        {/* открытую карту берут следующей (туз — сразу) — она лежит сверху колоды лицом вверх */}
        {r.faceUp && r.faceUpIn !== 0 && <div className="faceup"><Card c={r.faceUp} small /></div>}
        {r.talonLeft > (r.faceUpIn === 0 ? 1 : 0) && <Back back={back} small />}
        {r.faceUp && r.faceUpIn === 0 && (
          <div className={r.talonLeft > 1 ? 'faceup-top' : ''}><Card c={r.faceUp} small /></div>
        )}
        <div className="trump">
          <SuitBadge suit={shownTrump} /> {t('trump')}
        </div>
        <div className="left">{t('talon')}: {r.talonLeft}</div>
        {r.trumpReveal && trumpShown && (
          <div className="left">
            {t('newTrump')}{' '}
            <SuitBadge suit={suitOf(r.trumpReveal.card)} text={rankLabel(r.trumpReveal.card)} />
          </div>
        )}
      </div>

      <div
        key={collecting ? `collect-${tricksDone}` : `trick-${tricksDone}`}
        className={`trick${collecting ? ' collect' : ''}${collecting && (v.phase === 'roundOver' || v.phase === 'gameOver') ? ' final' : ''}`}
        style={collecting ? offset(posOf(r.lastTrick!.winner)) : undefined}
      >
        {oldCircles.map((plays, ci) => (
          <div key={ci} className="old-circle">
            <span className="old-label">{t('circle', { n: ci + 1 })}</span>
            {plays.map((p, i) => (
              <div key={i} className="cards" title={names[p.player]}>
                {p.kind !== 'cover' && p.cards
                  ? p.cards.map((c) => <Card key={c} c={c} small />)
                  : Array.from({ length: p.count }, (_, k) => <Back key={k} back={back} small />)}
              </div>
            ))}
          </div>
        ))}
        {trick && trick.circle > 1 && <div className="trick-label"><span>{t('circle', { n: trick.circle })}</span></div>}
        <div className="plays">
          {shownPlays.map((p, i) => (
            <div key={`${p.circle}-${i}`} className={`play ${p.kind}${collecting ? '' : ' fly'}`} style={collecting ? undefined : offset(posOf(p.player))}>
              <div className={`cards${i === topIndex ? ' glow' : ''}`}>
                {p.kind !== 'cover' && p.cards
                  ? p.cards.map((c) => <Card key={c} c={c} small />)
                  : Array.from({ length: p.count }, (_, k) => <Back key={k} back={back} small />)}
              </div>
              <div className="who">{p.player === me ? t('you') : names[p.player]}</div>
            </div>
          ))}
        </div>
      </div>

      
      <div className="mybar">
        {trick && trick.inTheme.includes(me) && <span className="hot">{t('inTheme')}</span>}
        {r.dealer === me && <span className="dealer">{t('dealer')}</span>}
        <span className={`status${myTurn ? ' mine' : ''}${hint || error ? ' err' : ''}`}>{hint ?? error ?? (note && (!myTurn || dealing) ? note : status)}</span>
        <Pile count={r.tricksTaken[me]} back={back} />
      </div>

      <div className={`hand${myTurn ? ' active' : ''}`} style={{ '--n': hand.length } as React.CSSProperties}>
        {hand.map((c, i) => {
          const d = i - (hand.length - 1) / 2;
          const sel = selected.includes(c);
          return (
            <button
              key={c}
              className={`hcard${sel ? ' sel' : ''}${arriveAt.has(c) ? ' arrive' : ''}`}
              style={{ '--d': d, '--a': Math.abs(d), '--delay': `${arriveAt.get(c) ?? 0}ms` } as React.CSSProperties}
              onClick={() => toggle(c)}
            >
              <Card c={c} />
              {c === shaqa && <span className="shaqa-tag">Шақа</span>}
            </button>
          );
        })}
      </div>

      <div className="actions">{buttons}</div>

      {collecting && r.lastDraw.length > 0 && (
        <div key={`draw-${tricksDone}`} className="flights">
          {r.lastDraw.map((d, i) => (
            <img
              key={i}
              className="flight"
              src={d.open && d.card && !d.reveal ? cardUrl(d.card) : backUrl(back)}
              alt=""
              style={{ ...between(TALON_POS, posOf(d.player)), animationDelay: `${drawDelay(i, revealIndex)}ms` }}
            />
          ))}
          {revealIndex >= 0 && r.lastDraw[revealIndex].card && (
            <div
              className="reveal-show"
              onAnimationStart={() => {
                const next = r.trump;
                setTimeout(() => setShownTrump(next), 350);
              }}
              style={{ animationDelay: `${drawDelay(revealIndex, revealIndex) + FLY_MS}ms`, animationDuration: `${REVEAL_HOLD}ms` }}
            >
              <div className="rs-title">
                {r.lastDraw[revealIndex].player === me ? t('youRevealed') : t('trumpChanged', { name: names[r.lastDraw[revealIndex].player] })}
              </div>
              <img className="rs-card" src={cardUrl(r.lastDraw[revealIndex].card!)} alt={cardLabel(r.lastDraw[revealIndex].card!)} />
              <div className="rs-suit">
                <SuitBadge suit={suitOf(r.lastDraw[revealIndex].card!)} /> {t('trump')}
              </div>
            </div>
          )}
        </div>
      )}

      {dealing && r.multiplier > 1 && (
        <div key={`mult-${r.number}`} className="mult-banner">
          <div className="mb-big">{r.multiplier <= 4 ? t(`mult.${r.multiplier}` as 'mult.2') : `×${r.multiplier}!`}</div>
          <div className="mb-sub">{t('multSub', { m: r.multiplier })}</div>
        </div>
      )}

      {dealing && (
        <div key={`deal-${r.number}`} className="flights">
          {Array.from({ length: r.handSize * dealOrder.length }, (_, i) => (
            <img
              key={i}
              className="flight"
              src={backUrl(back)}
              alt=""
              style={{ ...between(posOf(r.dealer), posOf(dealOrder[i % dealOrder.length])), animationDelay: `${i * DEAL_STEP}ms` }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

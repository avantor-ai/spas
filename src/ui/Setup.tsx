import { type Mode, MODES, sideOf } from '../engine';
import { BACKS, backUrl } from './backs';
import { t } from './i18n';
import { type Settings, seatNames } from './settings';

interface Props {
  settings: Settings;
  onChange: (s: Settings) => void;
  onStart: () => void;
  onBack: () => void;
}

export function Choice<T extends string | null>(props: { value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <div className="choice">
      {props.options.map(([v, label]) => (
        <button key={String(v)} className={v === props.value ? 'on' : ''} onClick={() => props.onPick(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

export function Setup({ settings: s, onChange, onStart, onBack }: Props) {
  const seats = MODES[s.mode].seats;
  const names = seatNames(s);
  const set = (patch: Partial<Settings>) => onChange({ ...s, ...patch });

  return (
    <div className="setup">
      <h1>{t('title')}</h1>
      <p className="sub">{t('subtitle')}</p>

      <label>{t('mode')}</label>
      <Choice<Mode>
        value={s.mode}
        options={(['1v1', '2v2', '3v3', 'three'] as Mode[]).map((m) => [m, t(`mode.${m}`)])}
        onPick={(mode) => set({ mode })}
      />

      <label>{t('shaqa')}</label>
      <Choice
        value={s.shaqa}
        options={[['C', t('shaqa.C')], ['S', t('shaqa.S')], [null, t('shaqa.none')]]}
        onPick={(shaqa) => set({ shaqa })}
      />

      <label>{t('back')}</label>
      <div className="backs">
        {BACKS.map((b) => (
          <button key={b} className={b === s.back ? 'on' : ''} onClick={() => set({ back: b })}>
            <img src={backUrl(b)} alt="" />
            <span>{t(`back.${b}`)}</span>
          </button>
        ))}
      </div>

      <label>{t('players')}</label>
      <div className="seats">
        {Array.from({ length: seats }, (_, i) => (
          <div key={i} className="seat">
            <span>
              {names[i]}
              {MODES[s.mode].teams && i !== 0 && sideOf(s.mode, i) === sideOf(s.mode, 0) && <em> · {t('partner')}</em>}
            </span>
            {i === 0 ? (
              <b>{t('human')}</b>
            ) : (
              <Choice
                value={s.humans[i] ? 'h' : 'b'}
                options={[['b', t('bot')], ['h', t('human')]]}
                onPick={(v) => set({ humans: s.humans.map((x, j) => (j === i ? v === 'h' : x)) })}
              />
            )}
          </div>
        ))}
        <p className="hint">{t('hotseatHint')}</p>
      </div>

      <button className="primary" onClick={onStart}>{t('start')}</button>
      <button className="link" onClick={onBack}>{t('backHome')}</button>
      <p className="credits">{t('credits')}</p>
    </div>
  );
}

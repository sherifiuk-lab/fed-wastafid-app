import { useEffect, useState } from 'react';
import { DayLine } from '@/features/journey/DayLine';
import { cairoDay } from '@/features/journey/hide';
import { useMyDay } from '@/features/journey/useMyDay';
import { FontStrip, ThemeStrip } from './LookStrips';
import { readTurns, stripOf, writeTurns, type Strip } from './turns';

/**
 * The one line on top of «الرئيسية»: the day's, or one of the two weekly strips on its day. A new
 * member's first week is the journey's alone.
 */
export function TopLine() {
  const day = useMyDay();
  const [strip] = useState(() => stripOf(readTurns(), cairoDay()));
  // Not before the day is known: one line must not take another's place.
  const free = day.data ? day.data.mode !== 'journey' : day.isError;
  return strip && free ? <WeeklyStrip strip={strip} /> : <DayLine />;
}

function WeeklyStrip({ strip }: { strip: Strip }) {
  const [hidden, setHidden] = useState(() => readTurns().hidden === cairoDay());
  useEffect(() => {
    writeTurns({ [strip]: cairoDay() });
  }, [strip]);
  if (hidden) return null;
  const hide = () => {
    writeTurns({ hidden: cairoDay() });
    setHidden(true);
  };
  return strip === 'theme' ? <ThemeStrip onHide={hide} /> : <FontStrip onHide={hide} />;
}

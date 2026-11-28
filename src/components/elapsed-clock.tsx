import { useEffect, useState } from 'react';
import { AppState, type StyleProp, type TextStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { elapsedSecondsSince, formatDuration, formatDurationForAccessibility } from '@/utils/date';

type ElapsedClockProps = {
  /** ISO timestamp the clock counts from. When null, the clock shows 00:00:00. */
  startIso: string | null;
  style?: StyleProp<TextStyle>;
  /** Prefix for the screen reader label, e.g. "Elapsed time". */
  accessibilityLabelPrefix?: string;
};

/**
 * Self-contained ticking clock. It owns its interval so that only this text
 * re-renders every second, and it always derives the value from `startIso`
 * and the wall clock, so it never drifts and resyncs when the app returns to
 * the foreground.
 */
export function ElapsedClock({ startIso, style, accessibilityLabelPrefix = 'Elapsed time' }: ElapsedClockProps) {
  const [seconds, setSeconds] = useState(() => elapsedSecondsSince(startIso));

  useEffect(() => {
    const sync = () => setSeconds(elapsedSecondsSince(startIso));
    sync();
    if (!startIso) return;

    const interval = setInterval(sync, 1000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') sync();
    });
    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, [startIso]);

  return (
    <ThemedText
      style={style}
      accessibilityRole="timer"
      accessibilityLabel={`${accessibilityLabelPrefix}: ${formatDurationForAccessibility(seconds)}`}
    >
      {formatDuration(seconds)}
    </ThemedText>
  );
}

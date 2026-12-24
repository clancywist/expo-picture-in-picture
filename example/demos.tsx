import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

function useSeconds() {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, []);

  return seconds;
}

function clock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

const REST = 60;

export function Workout() {
  const left = REST - (useSeconds() % REST);

  return (
    <View style={[styles.card, { backgroundColor: '#ff5a1f' }]}>
      <View style={styles.line}>
        <Text style={[styles.label, styles.dark]}>Rest</Text>
        <Text style={[styles.label, styles.dark]}>Set 3 of 5</Text>
      </View>
      <Text style={[styles.huge, styles.dark]}>{clock(left)}</Text>
      <View style={styles.track}>
        <View style={[styles.fill, { flex: left }]} />
        <View style={{ flex: REST - left }} />
      </View>
    </View>
  );
}

const STEPS = [
  'Melt the butter over a low heat',
  'Add the flour and whisk for a minute',
  'Pour in the milk, a little at a time',
  'Stir until the sauce coats the spoon',
];
const STEP_SECONDS = 8;

export function Recipe() {
  const seconds = useSeconds();
  const step = Math.floor(seconds / STEP_SECONDS) % STEPS.length;

  return (
    <View style={[styles.card, { backgroundColor: '#f6e7c8' }]}>
      <View style={styles.line}>
        <Text style={[styles.label, styles.brown]}>{`Step ${step + 1} of ${STEPS.length}`}</Text>
        <Text style={[styles.label, styles.brown]}>
          {clock(STEP_SECONDS - (seconds % STEP_SECONDS))}
        </Text>
      </View>
      <Text style={[styles.sentence, styles.brown]}>{STEPS[step]}</Text>
    </View>
  );
}

const BARS = 28;

// A fixed wave instead of random numbers, so that every recording looks the same.
function price(t: number) {
  return 184 + 5 * Math.sin(t / 4) + 3 * Math.sin(t / 1.7) + 0.05 * t;
}

export function Prices() {
  const now = useSeconds() + BARS;
  const history = Array.from({ length: BARS }, (_, i) => price(now - BARS + 1 + i));
  const low = Math.min(...history);
  const range = Math.max(...history) - low;
  const last = history[BARS - 1];
  const rising = last >= history[BARS - 2];
  const color = rising ? '#3ddc84' : '#ff6b6b';

  return (
    <View style={[styles.card, { backgroundColor: '#10151c' }]}>
      <View style={styles.line}>
        <Text style={[styles.label, styles.light]}>ACME</Text>
        <Text style={[styles.label, { color }]}>{`${rising ? '▲' : '▼'} ${last.toFixed(2)}`}</Text>
      </View>
      <View style={styles.chart}>
        {history.map((value, i) => (
          <View
            key={now + i}
            style={[
              styles.bar,
              { height: `${15 + (85 * (value - low)) / range}%` },
              i === BARS - 1 && { backgroundColor: color },
            ]}
          />
        ))}
      </View>
    </View>
  );
}

const SCRIPT = [
  'Hi, and welcome back.',
  'Today I want to show you',
  'something small that',
  'changed how I work.',
  'It starts with one habit:',
  'write it down first.',
];

export function Teleprompter() {
  const current = Math.floor(useSeconds() / 2) % SCRIPT.length;

  return (
    <View style={[styles.card, styles.script]}>
      {[0, 1, 2].map((offset) => (
        <Text
          key={offset}
          numberOfLines={1}
          style={[styles.sentence, styles.light, offset > 0 && styles.next]}
        >
          {SCRIPT[(current + offset) % SCRIPT.length]}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, gap: 8, justifyContent: 'space-between', padding: 18 },
  script: { backgroundColor: '#000', justifyContent: 'center' },
  line: { flexDirection: 'row', justifyContent: 'space-between' },
  label: { fontSize: 20, fontVariant: ['tabular-nums'], fontWeight: '600' },
  huge: { fontSize: 76, fontVariant: ['tabular-nums'], fontWeight: '800', lineHeight: 80 },
  sentence: { fontSize: 28, fontWeight: '700', lineHeight: 34 },
  next: { opacity: 0.45 },
  dark: { color: '#1c0a03' },
  brown: { color: '#4a2c12' },
  light: { color: '#f5f5f7' },
  track: {
    backgroundColor: '#1c0a0333',
    borderRadius: 4,
    flexDirection: 'row',
    height: 8,
    overflow: 'hidden',
  },
  fill: { backgroundColor: '#1c0a03' },
  chart: { alignItems: 'flex-end', flex: 1, flexDirection: 'row', gap: 4 },
  bar: { backgroundColor: '#3a4656', borderRadius: 3, flex: 1 },
});

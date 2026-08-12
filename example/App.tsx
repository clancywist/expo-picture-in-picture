import { PictureInPicture, unstable_trace, usePictureInPicture } from 'expo-picture-in-picture';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';

const RUN = 'demo';

function Ticker() {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <View style={styles.tickerBody}>
      <Text style={styles.tickerValue}>{tick}</Text>
      <Text style={styles.tickerLabel}>sous-arbre React vivant</Text>
    </View>
  );
}

function Command({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable style={styles.command} onPress={onPress}>
      <Text style={styles.commandLabel}>{label}</Text>
    </Pressable>
  );
}

export default function App() {
  const pip = usePictureInPicture();
  const [journal, setJournal] = useState('trace éteinte');

  // Une course se pilote par appuis, jamais par une séquence différée : un `setTimeout` gèle avec
  // le processus, exactement le cas que ces courses instruisent.
  const prepare = () => {
    void (async () => {
      const path = await unstable_trace.enable();
      await unstable_trace.reset();
      await unstable_trace.tap('preparer');
      setJournal(path);
    })();
  };

  const startRun = () => {
    void (async () => {
      await unstable_trace.tap('demarrer');
      await unstable_trace.startRun(RUN);
      setJournal(`course « ${RUN} » ouverte — passer l’app en arrière-plan, puis revenir`);
    })();
  };

  const endRun = () => {
    void (async () => {
      await unstable_trace.tap('terminer');
      await unstable_trace.endRun(RUN);
      await unstable_trace.disable();
      setJournal('course close — tirer la trace : tools/pull-trace.sh');
    })();
  };

  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar style="light" />

      {/* L'ancre est posée à un emplacement fixe et n'entre jamais dans une vue défilante :
          atteindre une commande ne doit pas pouvoir déplacer la variable mesurée. Deux courses du
          prototype ont mesuré « hors écran » en croyant mesurer « à l'écran » pour l'avoir oublié. */}
      <PictureInPicture style={styles.slot}>
        <Ticker />
      </PictureInPicture>

      <View style={styles.readout}>
        <Text style={styles.state}>
          supporté {pip.isSupported ? 'oui' : 'non'} · possible {pip.isPossible ? 'oui' : 'non'} ·
          actif {pip.isActive ? 'oui' : 'non'}
        </Text>
        <Text style={styles.reason}>{pip.unavailabilityReason ?? 'disponible'}</Text>
      </View>

      <View style={styles.commands}>
        <Command label="1 · préparer la trace" onPress={prepare} />
        <Command label="2 · démarrer la course" onPress={startRun} />
        <Command label="3 · terminer la course" onPress={endRun} />
      </View>

      <Text style={styles.journal}>{journal}</Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: '#101014', flex: 1, gap: 16, padding: 20 },
  slot: { backgroundColor: '#1d1d24', borderRadius: 12, height: 120, overflow: 'hidden' },
  tickerBody: { alignItems: 'center', flex: 1, gap: 4, justifyContent: 'center' },
  tickerValue: { color: '#f5f5f7', fontSize: 44, fontVariant: ['tabular-nums'], fontWeight: '700' },
  tickerLabel: { color: '#8e8e9a', fontSize: 13 },
  readout: { gap: 4 },
  state: { color: '#f5f5f7', fontSize: 15 },
  reason: { color: '#8e8e9a', fontSize: 13 },
  commands: { gap: 10 },
  command: { backgroundColor: '#2b2b36', borderRadius: 10, padding: 14 },
  commandLabel: { color: '#f5f5f7', fontSize: 15 },
  journal: { color: '#8e8e9a', fontSize: 12 },
});

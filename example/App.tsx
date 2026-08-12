import { PictureInPicture, unstable_trace, usePictureInPicture } from 'expo-picture-in-picture';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';

const RUN = 'demo';

const oui = (value: boolean) => (value ? 'oui' : 'non');

// Le contenu monte et démonte des enfants à chaque seconde parce que c'est le seul moyen de le
// faire fenêtre ouverte, app en arrière-plan, là où aucun appui de l'opérateur ne peut aller.
function Ticker() {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const children = tick % 4;

  useEffect(() => {
    void unstable_trace.mark(`content/${tick}/enfants=${children}`);
  }, [tick, children]);

  return (
    <View style={styles.tickerBody}>
      <Text style={styles.tickerValue}>{tick}</Text>
      <View style={styles.tickerChildren}>
        {Array.from({ length: children }, (_, index) => (
          <View key={index} style={styles.tickerChild} />
        ))}
      </View>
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
  const [route, setRoute] = useState<'accueil' | 'ailleurs'>('accueil');

  // L'hôte reste monté au-dessus de cet écran, sinon la course confondrait la garantie 5 avec le
  // démontage de l'hôte, qui est une autre garantie.
  const navigate = () => {
    const next = route === 'accueil' ? 'ailleurs' : 'accueil';
    setRoute(next);
    void unstable_trace.tap(`route/${next}`);
  };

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
      <PictureInPicture
        autoEnter
        style={styles.slot}
        onStart={() => {
          void unstable_trace.mark('pip/onStart');
          setJournal('fenêtre ouverte — le sous-arbre est projeté');
        }}
        onStop={() => {
          void unstable_trace.mark('pip/onStop');
          setJournal('fenêtre fermée — la vue est revenue à sa place');
        }}
        onRestoreRequested={async () => {
          await unstable_trace.mark('pip/onRestoreRequested');
          setRoute('accueil');
          setJournal('retour demandé — l’app a rangé son UI');
        }}
      >
        <Ticker />
      </PictureInPicture>

      <View style={styles.readout}>
        <Text style={styles.state}>
          {route === 'accueil'
            ? `supporté ${oui(pip.isSupported)} · possible ${oui(pip.isPossible)} · actif ${oui(pip.isActive)}`
            : 'écran « ailleurs »'}
        </Text>
        <Text style={styles.reason}>
          {route === 'accueil'
            ? (pip.unavailabilityReason ?? 'disponible')
            : 'la fenêtre doit être restée ouverte'}
        </Text>
      </View>

      <View style={styles.commands}>
        <Command label="1 · préparer la trace" onPress={prepare} />
        <Command label="2 · démarrer la course" onPress={startRun} />
        <Command label="3 · terminer la course" onPress={endRun} />
        <Command
          label={route === 'accueil' ? '4 · naviguer ailleurs' : '4 · revenir à l’accueil'}
          onPress={navigate}
        />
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
  tickerChildren: { flexDirection: 'row', gap: 8, height: 12 },
  tickerChild: { backgroundColor: '#5b5be0', borderRadius: 6, height: 12, width: 12 },
  readout: { gap: 4 },
  state: { color: '#f5f5f7', fontSize: 15 },
  reason: { color: '#8e8e9a', fontSize: 13 },
  commands: { gap: 10 },
  command: { backgroundColor: '#2b2b36', borderRadius: 10, padding: 14 },
  commandLabel: { color: '#f5f5f7', fontSize: 15 },
  journal: { color: '#8e8e9a', fontSize: 12 },
});

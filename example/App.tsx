import { PictureInPicture, unstable_trace, usePictureInPicture } from 'expo-picture-in-picture';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';

const RUN = 'demo';

// Assez pour que la fenêtre soit ouverte et stable avant le démontage, et pour que l'hôte soit
// revenu avant le passage en arrière-plan suivant.
const CYCLE_MS = 3000;

const oui = (value: boolean) => (value ? 'oui' : 'non');

// Les deux formes extrêmes du relevé, plus le ratio imposé qui doit prendre le pas sur elles.
// **Les tailles sont données par leur ratio, jamais par leur échelle** : iOS ne retient que la
// forme et choisit lui-même la taille de la fenêtre, donc une vignette de 100 × 250 prouve
// exactement ce que 120 × 300 a prouvé — et laisse les commandes à portée sur un petit écran.
const SHAPES = [
  { name: 'slot par défaut', shape: null, aspectRatio: undefined },
  { name: 'barre plate', shape: { height: 72 }, aspectRatio: undefined },
  { name: 'vignette haute', shape: { height: 250, width: 100 }, aspectRatio: undefined },
  { name: 'ratio imposé', shape: null, aspectRatio: 2 },
] as const;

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

// La sonde de la pathologie `rAF`, montée **dans le contenu projeté** — c'est là qu'elle compte.
// Elle ne pilote aucune étape : elle *est* la variable mesurée, et son débit se lit dans la trace
// tandis que la course voisine, sonde éteinte, donne le CPU du même rendu sans boucle.
function RafProbe() {
  useEffect(() => {
    let frames = 0;
    let since = Date.now();
    let handle = requestAnimationFrame(function tick() {
      frames += 1;
      const now = Date.now();
      if (now - since >= 1000) {
        void unstable_trace.mark(`raf/${Math.round((frames * 1000) / (now - since))}`);
        frames = 0;
        since = now;
      }
      handle = requestAnimationFrame(tick);
    });

    return () => cancelAnimationFrame(handle);
  }, []);

  return null;
}

function Command({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      style={[styles.command, disabled && styles.commandDisabled]}
      onPress={onPress}
      disabled={disabled}
    >
      <Text style={[styles.commandLabel, disabled && styles.commandLabelDisabled]}>{label}</Text>
    </Pressable>
  );
}

export default function App() {
  const pip = usePictureInPicture();
  const [journal, setJournal] = useState('trace éteinte');
  const [route, setRoute] = useState<'accueil' | 'ailleurs'>('accueil');
  const [hostMounted, setHostMounted] = useState(true);
  const [unmountArmed, setUnmountArmed] = useState(false);
  const [armingWithoutHost, setArmingWithoutHost] = useState(false);
  const [pinned, setPinned] = useState(true);
  const [shapeIndex, setShapeIndex] = useState(0);
  const [rafProbe, setRafProbe] = useState(false);
  const shape = SHAPES[shapeIndex];

  // Ce que l'app **lit** de l'état, et non ce que le natif publie : le dépouillement confronte les
  // deux, et c'est de là que sort le verdict sur la chaîne KVO → événement → hook.
  useEffect(() => {
    void unstable_trace.mark(
      `etat/js/poss=${pip.isPossible ? 1 : 0}/act=${pip.isActive ? 1 : 0}`
    );
  }, [pip]);

  // L'hôte reste monté au-dessus de cet écran, sinon la course confondrait la garantie 5 avec le
  // démontage de l'hôte, qui est une autre garantie.
  const navigate = () => {
    const next = route === 'accueil' ? 'ailleurs' : 'accueil';
    setRoute(next);
    void unstable_trace.tap(`route/${next}`);
  };

  // Le geste que la course du désarmement mesure, et celui qui exerce l'armement impératif. Ce qui
  // se juge n'est pas ce qu'il fait à l'écran — **rien**, l'app étant au premier plan, et c'est
  // attendu — mais ce qui se produit, ou non, à la sortie suivante.
  const togglePin = () => {
    const next = !pinned;
    setPinned(next);
    void (async () => {
      await unstable_trace.tap(`epinglage/${next ? 'epingle' : 'depingle'}`);
      try {
        await (next ? PictureInPicture.start() : PictureInPicture.stop());
      } catch (error) {
        // Le préfixe compte : sans lui, une régression de cette course-ci se lirait comme une ligne
        // de journal ordinaire. L'hôte a pu être démonté entre-temps — la commande 5 le fait
        // pendant trois secondes —, mais rien ne dit que c'est la seule chose qui ait échoué.
        setJournal(`échec : ${(error as Error).message}`);
        return;
      }
      setJournal(
        next
          ? 'épinglé — rien ne s’ouvre au premier plan, la sortie suivante ouvrira la fenêtre'
          : 'dépinglé — repasser en arrière-plan : rien ne doit s’ouvrir'
      );
    })();
  };

  // La forme se change **fenêtre fermée** : le ratio est relu tant que la vue est chez l'app, et
  // c'est l'ouverture suivante qui montre ce qu'iOS en a fait.
  const cycleShape = () => {
    const next = (shapeIndex + 1) % SHAPES.length;
    setShapeIndex(next);
    void unstable_trace.tap(`forme/${next}`);
    setJournal(`forme « ${SHAPES[next].name} » — ressortir pour voir la fenêtre la prendre`);
  };

  const toggleRafProbe = () => {
    const next = !rafProbe;
    setRafProbe(next);
    void unstable_trace.tap(`raf/${next ? 'allume' : 'eteint'}`);
    setJournal(
      next
        ? 'boucle rAF allumée — sortir, laisser tourner, revenir : le CPU de cette course se compare à celui de la course sonde éteinte'
        : 'boucle rAF éteinte — c’est la course de référence'
    );
  };

  const toggleUnmount = () => {
    const next = !unmountArmed;
    setUnmountArmed(next);
    void unstable_trace.tap(`demontage/${next ? 'arme' : 'desarme'}`);
  };

  // Démonter l'hôte fenêtre ouverte demande d'être en arrière-plan, là où **aucun appui de
  // l'opérateur ne peut aller** : le geste s'arme avant de sortir de l'app, et c'est l'ouverture de
  // la fenêtre qui le déclenche. Le timer ne pilote pas la course, il *est* le geste mesuré — s'il
  // gèle, c'est que le PiP n'a pas tenu le processus, et le dépouillement le dira au lieu de le
  // taire. L'hôte revient ensuite, sans quoi l'app n'aurait plus d'ancre à armer.
  const unmountHost = () => {
    setHostMounted(false);
    setJournal('hôte démonté sous fenêtre ouverte — la garde a la main');
    setTimeout(() => {
      setHostMounted(true);
      setJournal('hôte remonté — repasser en arrière-plan pour un autre démontage');
    }, CYCLE_MS);
  };

  // L'erreur de développeur la plus facile à commettre : armer alors que l'hôte n'est pas là. Elle
  // se juge à l'écran, dans le journal — ce qui est mesuré est le message lui-même, qui doit nommer
  // la cause et le correctif.
  const armWithoutHost = () => {
    void unstable_trace.tap('armement/sans-hote');
    setHostMounted(false);
    setArmingWithoutHost(true);
  };

  // L'appel part d'un effet, et non du bouton : la transaction de démontage de Fabric est empilée
  // sur la main queue pendant le commit, et `start()` n'y arrive qu'après. Armer depuis le bouton
  // viserait un hôte que le natif tient encore.
  useEffect(() => {
    if (!armingWithoutHost) return;

    setArmingWithoutHost(false);
    void (async () => {
      try {
        await PictureInPicture.start();
        setJournal('armement sans hôte : la promesse a tenu — c’est le défaut que cherche la course');
      } catch (error) {
        setJournal((error as Error).message);
      }
      setHostMounted(true);
    })();
  }, [armingWithoutHost]);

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
      {hostMounted ? (
        <PictureInPicture
          autoEnter
          aspectRatio={shape.aspectRatio}
          placeholder={
            <View style={styles.placeholder}>
              <Text style={styles.placeholderLabel}>Lecture dans la fenêtre flottante…</Text>
            </View>
          }
          style={[styles.slot, shape.shape]}
          onStart={() => {
            void unstable_trace.mark('pip/onStart');
            setJournal('fenêtre ouverte — le sous-arbre est projeté');
            if (unmountArmed) setTimeout(unmountHost, CYCLE_MS);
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
          {rafProbe ? <RafProbe /> : null}
        </PictureInPicture>
      ) : (
        <View style={[styles.slot, shape.shape]} />
      )}

      <View style={styles.readout}>
        <Text style={styles.state}>
          {route === 'accueil'
            ? `supporté ${oui(pip.isSupported)} · possible ${oui(pip.isPossible)} · actif ${oui(pip.isActive)}`
            : 'écran « ailleurs »'}
        </Text>
        <Text style={styles.reason}>
          {route === 'accueil'
            ? `${pip.unavailabilityReason ?? 'disponible'} · ${shape.name}`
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
        <Command
          label={
            unmountArmed
              ? '5 · ne plus démonter l’hôte à l’ouverture'
              : '5 · démonter l’hôte à l’ouverture'
          }
          onPress={toggleUnmount}
        />
        <Command
          label={pinned ? '6 · dépingler' : '6 · épingler'}
          onPress={togglePin}
          disabled={!pip.isSupported}
        />
        <Command label="7 · changer la forme du slot" onPress={cycleShape} />
        <Command
          label={rafProbe ? '8 · éteindre la boucle rAF' : '8 · allumer la boucle rAF'}
          onPress={toggleRafProbe}
        />
        <Command label="9 · armer sans hôte" onPress={armWithoutHost} />
      </View>

      <Text style={styles.journal}>{journal}</Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: '#101014', flex: 1, gap: 16, padding: 20 },
  slot: { backgroundColor: '#1d1d24', borderRadius: 12, height: 120, overflow: 'hidden' },
  placeholder: {
    alignItems: 'center',
    backgroundColor: '#24242e',
    flex: 1,
    justifyContent: 'center',
    padding: 12,
  },
  placeholderLabel: { color: '#8e8e9a', fontSize: 13, textAlign: 'center' },
  tickerBody: { alignItems: 'center', flex: 1, gap: 4, justifyContent: 'center' },
  tickerValue: { color: '#f5f5f7', fontSize: 44, fontVariant: ['tabular-nums'], fontWeight: '700' },
  tickerChildren: { flexDirection: 'row', gap: 8, height: 12 },
  tickerChild: { backgroundColor: '#5b5be0', borderRadius: 6, height: 12, width: 12 },
  readout: { gap: 4 },
  state: { color: '#f5f5f7', fontSize: 15 },
  reason: { color: '#8e8e9a', fontSize: 13 },
  commands: { gap: 10 },
  command: { backgroundColor: '#2b2b36', borderRadius: 10, padding: 14 },
  commandDisabled: { backgroundColor: '#1d1d24' },
  commandLabel: { color: '#f5f5f7', fontSize: 15 },
  commandLabelDisabled: { color: '#55555f' },
  journal: { color: '#8e8e9a', fontSize: 12 },
});

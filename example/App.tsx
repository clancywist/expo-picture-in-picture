import { PictureInPicture, unstable_trace, usePictureInPicture } from 'expo-picture-in-picture';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';

const RUN = 'demo';

// Long enough for the window to settle before the unmount, and for the host to be back in time.
const CYCLE_MS = 3000;

const yesNo = (value: boolean) => (value ? 'yes' : 'no');

// Two extreme shapes, then an explicit ratio that must win over the slot's. iOS keeps only the ratio.
const SHAPES = [
  { name: 'default slot', shape: null, aspectRatio: undefined },
  { name: 'flat bar', shape: { height: 72 }, aspectRatio: undefined },
  { name: 'tall thumbnail', shape: { height: 250, width: 100 }, aspectRatio: undefined },
  { name: 'imposed ratio', shape: null, aspectRatio: 2 },
] as const;

// Mounts and unmounts children on its own, because nobody can tap while the app is in the background.
function Ticker() {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const children = tick % 4;

  useEffect(() => {
    void unstable_trace.mark(`content/${tick}/children=${children}`);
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

// Runs a requestAnimationFrame loop inside the projected content and records its rate, to compare the
// CPU use with and without it.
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
  const [journal, setJournal] = useState('trace off');
  const [route, setRoute] = useState<'home' | 'elsewhere'>('home');
  const [hostMounted, setHostMounted] = useState(true);
  const [unmountArmed, setUnmountArmed] = useState(false);
  const [armingWithoutHost, setArmingWithoutHost] = useState(false);
  const [pinned, setPinned] = useState(true);
  const [shapeIndex, setShapeIndex] = useState(0);
  const [rafProbe, setRafProbe] = useState(false);
  const shape = SHAPES[shapeIndex];

  // The analysis checks these reads against what the native side published.
  useEffect(() => {
    void unstable_trace.mark(
      `state/js/poss=${pip.isPossible ? 1 : 0}/act=${pip.isActive ? 1 : 0}`
    );
  }, [pip]);

  // The host stays mounted: this tests navigation, not unmounting.
  const navigate = () => {
    const next = route === 'home' ? 'elsewhere' : 'home';
    setRoute(next);
    void unstable_trace.tap(`route/${next}`);
  };

  // Nothing visible happens here. The result shows the next time the app goes to the background.
  const togglePin = () => {
    const next = !pinned;
    setPinned(next);
    void (async () => {
      await unstable_trace.tap(`pin/${next ? 'pinned' : 'unpinned'}`);
      try {
        await (next ? PictureInPicture.start() : PictureInPicture.stop());
      } catch (error) {
        // The prefix tells a failure apart from an ordinary journal line.
        setJournal(`failed: ${(error as Error).message}`);
        return;
      }
      setJournal(
        next
          ? 'pinned — nothing opens in the foreground, the next backgrounding will open the window'
          : 'unpinned — go to the background again: nothing must open'
      );
    })();
  };

  // Change the shape while the window is closed: the ratio is read again only then.
  const cycleShape = () => {
    const next = (shapeIndex + 1) % SHAPES.length;
    setShapeIndex(next);
    void unstable_trace.tap(`shape/${next}`);
    setJournal(`shape "${SHAPES[next].name}" — background the app to see the window take it`);
  };

  const toggleRafProbe = () => {
    const next = !rafProbe;
    setRafProbe(next);
    void unstable_trace.tap(`raf/${next ? 'on' : 'off'}`);
    setJournal(
      next
        ? 'rAF loop on — background the app, let it run, come back: this run’s CPU is compared with the probe-off run’s'
        : 'rAF loop off — this is the reference run'
    );
  };

  const toggleUnmount = () => {
    const next = !unmountArmed;
    setUnmountArmed(next);
    void unstable_trace.tap(`unmount/${next ? 'armed' : 'disarmed'}`);
  };

  // Nobody can tap while the app is in the background, so opening the window triggers the unmount. The
  // host then comes back, or there would be nothing left to arm.
  const unmountHost = () => {
    setHostMounted(false);
    setJournal('host unmounted with the window open — the guard has the floor');
    setTimeout(() => {
      setHostMounted(true);
      setJournal('host remounted — background the app again for another unmount');
    }, CYCLE_MS);
  };

  // Shows the error a developer gets when arming with no host mounted.
  const armWithoutHost = () => {
    void unstable_trace.tap('arm/without-host');
    setHostMounted(false);
    setArmingWithoutHost(true);
  };

  // Called from an effect so that it runs after Fabric has unmounted the host.
  useEffect(() => {
    if (!armingWithoutHost) return;

    setArmingWithoutHost(false);
    void (async () => {
      try {
        await PictureInPicture.start();
        setJournal('arming with no host: the promise held — that is the defect this run looks for');
      } catch (error) {
        setJournal((error as Error).message);
      }
      setHostMounted(true);
    })();
  }, [armingWithoutHost]);

  // Going to the background with the host removed must not open a window.
  const toggleHost = () => {
    const next = !hostMounted;
    setHostMounted(next);
    void unstable_trace.tap(`host/${next ? 'mounted' : 'removed'}`);
    setJournal(next ? 'host mounted' : 'host removed — background the app: nothing must open');
  };

  const prepare = () => {
    void (async () => {
      const path = await unstable_trace.enable();
      await unstable_trace.reset();
      await unstable_trace.tap('prepare');
      setJournal(path);
    })();
  };

  const startRun = () => {
    void (async () => {
      await unstable_trace.tap('start-run');
      await unstable_trace.startRun(RUN);
      setJournal(`run "${RUN}" open — background the app, then come back`);
    })();
  };

  const endRun = () => {
    void (async () => {
      await unstable_trace.tap('end-run');
      await unstable_trace.endRun(RUN);
      await unstable_trace.disable();
      setJournal('run closed — pull the trace: tools/pull-trace.sh');
    })();
  };

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.content}>
        <StatusBar style="light" />

        {/* Kept outside any scroll view: scrolling would move the anchor during a run. */}
        {hostMounted ? (
          <PictureInPicture
            autoEnter
            aspectRatio={shape.aspectRatio}
            placeholder={
              <View style={styles.placeholder}>
                <Text style={styles.placeholderLabel}>Playing in the floating window…</Text>
              </View>
            }
            style={[styles.slot, shape.shape]}
            onStart={() => {
              void unstable_trace.mark('pip/onStart');
              setJournal('window open — the subtree is projected');
              if (unmountArmed) setTimeout(unmountHost, CYCLE_MS);
            }}
            onStop={() => {
              void unstable_trace.mark('pip/onStop');
              setJournal('window closed — the view came back to its place');
            }}
            onRestoreRequested={async () => {
              await unstable_trace.mark('pip/onRestoreRequested');
              setRoute('home');
              setJournal('restore requested — the app put its UI away');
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
            {route === 'home'
              ? `supported ${yesNo(pip.isSupported)} · possible ${yesNo(pip.isPossible)} · active ${yesNo(pip.isActive)}`
              : '"elsewhere" screen'}
          </Text>
          <Text style={styles.reason}>
            {route === 'home'
              ? `${pip.unavailabilityReason ?? 'available'} · ${shape.name}`
              : 'the window must have stayed open'}
          </Text>
        </View>

        <View style={styles.commands}>
          <Command label="1 · prepare the trace" onPress={prepare} />
          <Command label="2 · start the run" onPress={startRun} />
          <Command label="3 · end the run" onPress={endRun} />
          <Command
            label={route === 'home' ? '4 · navigate elsewhere' : '4 · back to home'}
            onPress={navigate}
          />
          <Command
            label={
              unmountArmed
                ? '5 · stop unmounting the host on open'
                : '5 · unmount the host on open'
            }
            onPress={toggleUnmount}
          />
          <Command
            label={pinned ? '6 · unpin' : '6 · pin'}
            onPress={togglePin}
            disabled={!pip.isSupported}
          />
          <Command label="7 · change the slot shape" onPress={cycleShape} />
          <Command
            label={rafProbe ? '8 · turn the rAF loop off' : '8 · turn the rAF loop on'}
            onPress={toggleRafProbe}
          />
          <Command label="9 · arm with no host" onPress={armWithoutHost} />
          <Command
            label={hostMounted ? '10 · remove the host' : '10 · put the host back'}
            onPress={toggleHost}
          />
        </View>

        <Text style={styles.journal}>{journal}</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: '#101014', flex: 1 },
  content: { flex: 1, gap: 16, padding: 20 },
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

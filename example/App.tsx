import { PictureInPicture, unstable_trace, usePictureInPicture } from 'expo-picture-in-picture';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';

const RUN = 'demo';

// Enough for the window to be open and stable before the unmount, and for the host to be back before
// the next backgrounding.
const CYCLE_MS = 3000;

const yesNo = (value: boolean) => (value ? 'yes' : 'no');

// The two extreme shapes from the measurements, plus the imposed ratio that has to take precedence over
// them. **Sizes are given by their ratio, never by their scale**: iOS keeps only the shape and picks the
// window's size itself, so a 100 × 250 thumbnail proves exactly what 120 × 300 proved — and leaves the
// commands within reach on a small screen.
const SHAPES = [
  { name: 'default slot', shape: null, aspectRatio: undefined },
  { name: 'flat bar', shape: { height: 72 }, aspectRatio: undefined },
  { name: 'tall thumbnail', shape: { height: 250, width: 100 }, aspectRatio: undefined },
  { name: 'imposed ratio', shape: null, aspectRatio: 2 },
] as const;

// The content mounts and unmounts children every second because that is the only way to do it with the
// window open and the app in the background, where no tap from the operator can reach.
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

// The probe for the `rAF` pathology, mounted **inside the projected content** — that is where it counts.
// It drives no step: it *is* the variable being measured, and its rate is read from the trace while the
// neighbouring run, probe off, gives the CPU of the same rendering with no loop.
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

  // What the app **reads** of the state, and not what the native side publishes: the analysis matches the
  // two, and that is where the verdict on the KVO → event → hook chain comes from.
  useEffect(() => {
    void unstable_trace.mark(
      `state/js/poss=${pip.isPossible ? 1 : 0}/act=${pip.isActive ? 1 : 0}`
    );
  }, [pip]);

  // The host stays mounted above this screen, otherwise the run would confuse guarantee 5 with
  // unmounting the host, which is a different guarantee.
  const navigate = () => {
    const next = route === 'home' ? 'elsewhere' : 'home';
    setRoute(next);
    void unstable_trace.tap(`route/${next}`);
  };

  // The gesture the disarming run measures, and the one that exercises imperative arming. What is judged
  // is not what it does on screen — **nothing**, the app being in the foreground, and that is expected —
  // but what happens, or does not, on the next backgrounding.
  const togglePin = () => {
    const next = !pinned;
    setPinned(next);
    void (async () => {
      await unstable_trace.tap(`pin/${next ? 'pinned' : 'unpinned'}`);
      try {
        await (next ? PictureInPicture.start() : PictureInPicture.stop());
      } catch (error) {
        // The prefix matters: without it, a regression in this very run would read as an ordinary journal
        // line. The host may have been unmounted in the meantime — command 5 does that for three seconds
        // — but nothing says that is the only thing that could have failed.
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

  // The shape is changed **with the window closed**: the ratio is re-read while the view is with the app,
  // and it is the next opening that shows what iOS made of it.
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

  // Unmounting the host with the window open requires being in the background, where **no tap from the
  // operator can reach**: the gesture is armed before leaving the app, and the window opening is what
  // triggers it. The timer does not drive the run, it *is* the gesture being measured — if it freezes,
  // then PiP did not hold the process, and the analysis will say so instead of keeping quiet. The host
  // comes back afterwards, otherwise the app would have no anchor left to arm.
  const unmountHost = () => {
    setHostMounted(false);
    setJournal('host unmounted with the window open — the guard has the floor');
    setTimeout(() => {
      setHostMounted(true);
      setJournal('host remounted — background the app again for another unmount');
    }, CYCLE_MS);
  };

  // The easiest developer error to make: arming while the host is not there. It is judged on screen, in
  // the journal — what is measured is the message itself, which has to name the cause and the fix.
  const armWithoutHost = () => {
    void unstable_trace.tap('arm/without-host');
    setHostMounted(false);
    setArmingWithoutHost(true);
  };

  // The call comes from an effect and not from the button: Fabric's unmount transaction is queued on the
  // main queue during the commit, and `start()` only gets there afterwards. Arming from the button would
  // target a host the native side still holds.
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
      <StatusBar style="light" />

      {/* The anchor sits at a fixed place and never goes inside a scrolling view: reaching a command must
          not be able to move the variable being measured. Two of the prototype's runs measured "off
          screen" while believing they measured "on screen" for having forgotten this. */}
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

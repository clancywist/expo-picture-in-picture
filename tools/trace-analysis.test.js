const { analyse, formatReport, parseTrace } = require('./trace-analysis');

// Wall-clock/monotonic drift is zero by default — an awake device.
function buildTrace(events, { wallOffset = 0 } = {}) {
  const base = 50_523; // 14:02:03 in seconds since midnight
  return events
    .map((event, index) => {
      const seconds = base + event.mono + (event.mono > 0 ? wallOffset : 0);
      const hh = String(Math.floor(seconds / 3600) % 24).padStart(2, '0');
      const mm = String(Math.floor(seconds / 60) % 60).padStart(2, '0');
      const ss = (seconds % 60).toFixed(3).padStart(6, '0');
      return `${String(event.seq ?? index + 1).padStart(6, '0')} ${hh}:${mm}:${ss} ${event.mono
        .toFixed(3)
        .padStart(10)} ${event.origin ?? 'n'} ${event.msg}`;
    })
    .join('\n');
}

function sample(n, mono, fields = '') {
  return {
    mono,
    origin: 'n',
    msg: `s/n=${n}/lag=1/fps=60.0/cpu=4.0/cpuTotal=${(mono * 0.04).toFixed(2)}/mem=${(
      180 + mono * 0.01
    ).toFixed(1)}/therm=nominal/batt=90/frameAge=0.0/envAge=0.1${fields}`,
  };
}

const ANCHOR = '/awin=1/avis=1/ahid=0/aw=390/ah=72';

function healthyRun(seconds = 10) {
  const events = [{ mono: 0, msg: 'trace/open/pid=1234/app=com.example/os=26.5.2' }];
  events.push({ mono: 0.5, msg: 'run/start/nominal' });
  for (let i = 1; i <= seconds; i++) {
    events.push(sample(i, i, ANCHOR));
    events.push({ mono: i + 0.1, msg: `tick/${i}` });
    events.push({ mono: i + 0.2, origin: 'j', msg: `jstick/${i}` });
  }
  events.push({ mono: seconds + 0.5, msg: 'run/end/nominal' });
  return events;
}

describe('parseTrace', () => {
  it('reads line number, wall clock, monotonic clock, origin and message', () => {
    const { events, malformed } = parseTrace(buildTrace([{ mono: 1.25, origin: 'j', msg: 'tap/1/start-run' }]));

    expect(malformed).toBe(0);
    expect(events).toEqual([
      { seq: 1, wall: '14:02:04.250', mono: 1.25, origin: 'j', msg: 'tap/1/start-run' },
    ]);
  });

  it('counts unreadable lines instead of making them disappear', () => {
    const { events, malformed } = parseTrace('this is not a trace line\n');

    expect(events).toHaveLength(0);
    expect(malformed).toBe(1);
  });
});

describe('file integrity', () => {
  it('reports nothing on a nominal run', () => {
    const report = analyse(buildTrace(healthyRun()));

    expect(report.file.sequenceHoles).toEqual([]);
    expect(report.closed.ok).toBe(true);
    expect(report.silences).toEqual([]);
  });

  it('detects lost lines through a hole in the numbers', () => {
    const events = healthyRun(3);
    events.forEach((event, index) => {
      event.seq = index + 1 + (index >= 4 ? 5 : 0);
    });

    expect(analyse(buildTrace(events)).file.sequenceHoles).toEqual([{ after: 4, missing: 5 }]);
  });

  it('says a trace stops with no end marker — app killed, hung, or pulled mid-run', () => {
    const events = healthyRun(5);
    events.pop();

    const report = analyse(buildTrace(events));
    expect(report.closed.ok).toBe(false);
    expect(report.closed.detail).toMatch(/no end marker/);
  });
});

describe('liveness of the three instruments', () => {
  it('counts skipped numbers separately from time gaps', () => {
    const events = healthyRun(6).filter((event) => !/^jstick\/(3|4)$/.test(event.msg));

    const js = analyse(buildTrace(events)).instruments.jstick;
    expect(js.observed).toBe(4);
    expect(js.skipped).toEqual([3, 4]);
  });

  it('classifies a silence of all three instruments as a suspended process', () => {
    const before = healthyRun(3);
    before.pop();
    const after = [];
    for (let i = 4; i <= 6; i++) {
      const shifted = i + 60;
      after.push(sample(i, shifted, ANCHOR));
      after.push({ mono: shifted + 0.1, msg: `tick/${i}` });
      after.push({ mono: shifted + 0.2, origin: 'j', msg: `jstick/${i}` });
    }
    after.push({ mono: 67, msg: 'run/end/nominal' });

    const [silence] = analyse(buildTrace([...before, ...after])).silences;
    expect(silence.instruments).toEqual(['jstick', 's', 'tick']);
    expect(silence.label).toMatch(/process suspended/);
    expect(Math.round(silence.seconds)).toBe(61);
  });

  // The harness rule that cost the most: a starved sampler falls silent while leaving a normal-looking
  // trace. Two live instruments during its silence expose it.
  it('exposes a starved sampler while the other two instruments hold', () => {
    const events = healthyRun(10).filter((event) => !/^s\/n=(4|5|6|7)\//.test(event.msg));

    const [silence] = analyse(buildTrace(events)).silences;
    expect(silence.instruments).toEqual(['s']);
    expect(silence.label).toMatch(/STARVED INSTRUMENT/);
  });

  it('exposes an instrument that goes quiet until the end of the trace', () => {
    const events = healthyRun(20).filter((event) => !/^jstick\/(1[0-9]|20)$/.test(event.msg));

    const [silence] = analyse(buildTrace(events)).silences;
    expect(silence.instruments).toEqual(['jstick']);
    expect(silence.label).toMatch(/JS thread blocked/);
    expect(Math.round(silence.seconds)).toBe(11);
  });

  it('records the machine condition at the edge of a silence, rather than relying on testimony', () => {
    const before = healthyRun(3);
    before.pop();
    const after = [sample(4, 64, ANCHOR), { mono: 65, msg: 'run/end/nominal' }];

    const [silence] = analyse(buildTrace([...before, ...after])).silences;
    expect(silence.environment).toMatchObject({ therm: 'nominal', batt: 90 });
  });

  it('separates a blocked JS thread from a blocked main thread', () => {
    const jsFrozen = healthyRun(10).filter((event) => !/^jstick\/(4|5|6|7)$/.test(event.msg));
    const mainFrozen = healthyRun(10).filter((event) => !/^tick\/(4|5|6|7)$/.test(event.msg));

    expect(analyse(buildTrace(jsFrozen)).silences[0].label).toMatch(/JS thread blocked/);
    expect(analyse(buildTrace(mainFrozen)).silences[0].label).toMatch(/main thread blocked/);
  });
});

describe('liveness of the projected subtree', () => {
  function withContent(seconds, { children = (i) => i % 4, drop = () => false } = {}) {
    const events = healthyRun(seconds);
    const content = [];
    for (let i = 1; i <= seconds; i++) {
      if (drop(i)) continue;
      content.push({ mono: i + 0.3, origin: 'j', msg: `content/${i}/children=${children(i)}` });
    }
    return [...events, ...content].sort((a, b) => a.mono - b.mono);
  }

  it('counts the content renders and records the range of its structure', () => {
    const { projection } = analyse(buildTrace(withContent(8)));

    expect(projection.observed).toBe(8);
    expect(projection.skipped).toEqual([]);
    expect(projection.childCounts).toEqual([0, 1, 2, 3]);
  });

  it('reports missing renders — the subtree stopped ticking while nothing else went quiet', () => {
    const { projection } = analyse(buildTrace(withContent(8, { drop: (i) => i === 4 || i === 5 })));

    expect(projection.skipped).toEqual([4, 5]);
  });

  it('says a frozen structure does not exercise remounting children', () => {
    const { projection } = analyse(buildTrace(withContent(8, { children: () => 2 })));

    expect(projection.childCounts).toEqual([2]);
    expect(formatReport(analyse(buildTrace(withContent(8, { children: () => 2 }))))).toMatch(
      /subtree’s structure did not move/
    );
  });

  it('concludes nothing when the run did not instrument the content', () => {
    const report = analyse(buildTrace(healthyRun(5)));

    expect(report.projection.observed).toBe(0);
    expect(formatReport(report)).toMatch(/never recorded/);
  });
});

describe('window cycle', () => {
  function projected({ requested = true, stopped = true, restored = 'pip/restored/idx=3' } = {}) {
    const life = [{ mono: 2, msg: 'pip/didStart' }, { mono: 2.1, msg: 'pip/projected/idx=3/children=2' }];
    if (requested) {
      life.push({ mono: 9, msg: 'pip/restore/requested' });
      life.push({ mono: 9.2, msg: 'pip/restore/answered' });
    }
    if (stopped) life.push({ mono: 9.3, msg: 'pip/didStop' });
    if (stopped && restored) life.push({ mono: 9.4, msg: restored });
    return [...healthyRun(12), ...life].sort((a, b) => a.mono - b.mono);
  }

  it('records the restore at the original index and the time spent with no anchor', () => {
    const [episode] = analyse(buildTrace(projected())).window;

    expect(episode.restoredAt).toBe(3);
    expect(episode.restoreRequested).toBe(true);
    expect(episode.open).toBe(false);
    expect(episode.seconds).toBeCloseTo(7.2, 1);
  });

  // The prototype's failure mode: the window closed, the view stayed in the closed controller for
  // 2 min 24 s, and the React tree stayed holed the whole time without anything crying out.
  it('reports a view left orphaned in a closed controller', () => {
    const report = analyse(buildTrace(projected({ restored: null })));

    expect(report.window[0].restoredAt).toBeNull();
    expect(formatReport(report)).toMatch(/orphaned/);
  });

  it('reports a vanished React parent instead of mistaking it for a restore', () => {
    const report = analyse(buildTrace(projected({ restored: 'pip/restored/PARENT-GONE' })));

    expect(report.window[0].orphaned).toBe(true);
    expect(formatReport(report)).toMatch(/React parent had gone/);
  });

  it('reports a window closed without the user asking to come back', () => {
    const report = analyse(buildTrace(projected({ requested: false })));

    expect(report.window[0].restoreRequested).toBe(false);
    expect(formatReport(report)).toMatch(/closed on its own/);
  });

  it('counts a window still open at the end of the trace as held until then', () => {
    const [episode] = analyse(buildTrace(projected({ requested: false, stopped: false }))).window;

    expect(episode.open).toBe(true);
    expect(episode.seconds).toBeCloseTo(10.4, 1);
  });

  it('concludes nothing when the run never projected', () => {
    const report = analyse(buildTrace(healthyRun(5)));

    expect(report.window).toEqual([]);
    expect(formatReport(report)).toMatch(/no projection/);
  });
});

describe('unmount guard', () => {
  // The exact order the guard exists to produce: its entry, the view going home, then the Fabric
  // unmount. That order is the object of the measurement, not the presence of the lines.
  //
  // This unmount gets written, so this fixture is a **Release** build's: in Debug the assertion
  // precedes `removeFromSuperview` and takes the process before the unmount line.
  function unmountUnderWindow({ guard = true, restored = 'pip/restored/idx=3', survives = true } = {}) {
    const life = [
      { mono: 2, msg: 'pip/didStart' },
      { mono: 2.1, msg: 'pip/projected/idx=3/children=2' },
    ];
    if (guard) life.push({ mono: 6, msg: 'pip/unmount/guard' });
    if (guard && restored) {
      life.push({ mono: 6.01, msg: 'view/willMove/from=PipProjectionHost/to=RCTViewComponentView' });
      life.push({ mono: 6.02, msg: restored });
    }
    life.push({ mono: 6.03, msg: 'view/willMove/from=RCTViewComponentView/to=nil' });
    // AVKit only closes afterwards: the auto-inline source has just died. With no guard, the app is
    // already gone and this `didStop` never arrives.
    if (guard) life.push({ mono: 6.1, msg: 'pip/didStop' });

    const events = [...healthyRun(12), ...life].sort((a, b) => a.mono - b.mono);
    return survives ? events : events.filter((event) => event.mono <= 6.03);
  }

  it('counts a survival when the view came home before the unmount', () => {
    const report = analyse(buildTrace(unmountUnderWindow()));

    expect(report.window[0].unmounts).toEqual([
      expect.objectContaining({ restoredAt: 3, survived: true }),
    ]);
    expect(formatReport(report)).toMatch(/1 host unmount\(s\) with the window open → 1 survival/);
  });

  // The counter-test, Release arm: the assertion is compiled out of the binary, the unmount gets
  // written, and it carries its fault with it — the view had not come home. The analysis reads it in the
  // order of the lines, expecting nothing of the guard: the verdict holds on a library it was taken out of.
  it('reports the view not come home at unmount time, and both failure modes', () => {
    const report = analyse(buildTrace(unmountUnderWindow({ guard: false })));

    expect(report.window[0].unmounts[0].restoredAt).toBeNull();
    expect(formatReport(report)).toMatch(/Debug.*crashes the app here, in Release.*silently/);
  });

  // The counter-test, Debug arm — the one the device suite runs. The assertion takes the process before
  // `removeFromSuperview`, so **no unmount line is written at all**: the only signature left is the
  // trace stopping dead, view still projected.
  it('names the trace cut with the view still projected without pretending to settle it', () => {
    const events = [
      ...healthyRun(12).filter((event) => !/^run\/end/.test(event.msg) && event.mono <= 6),
      { mono: 2, msg: 'pip/didStart' },
      { mono: 2.1, msg: 'pip/projected/idx=3/children=2' },
    ].sort((a, b) => a.mono - b.mono);

    const report = analyse(buildTrace(events));
    expect(report.window[0].unmounts).toEqual([]);
    expect(formatReport(report)).toMatch(
      /signature of an unguarded unmount in Debug.*settle it on the crash, not here/s
    );
  });

  // A React parent that vanished during the projection leaves the view in the window just as much as a
  // missing guard: it is the same fault, and it is read on the same line.
  it('reports a view that was not put back, React parent gone', () => {
    const report = analyse(
      buildTrace(unmountUnderWindow({ restored: 'pip/restored/PARENT-GONE' }))
    );

    expect(report.window[0].unmounts[0].restoredAt).toBeNull();
    expect(formatReport(report)).toMatch(/the view had not come back to its place at unmount time/);
  });

  it('reads a trace that stops on the unmount as the signature of the crash', () => {
    const report = analyse(buildTrace(unmountUnderWindow({ survives: false })));

    expect(report.window[0].unmounts[0].survived).toBe(false);
    expect(formatReport(report)).toMatch(/the trace stops on this unmount/);
  });

  it('concludes nothing when the host was never unmounted with the window open', () => {
    const report = analyse(buildTrace(healthyRun(5)));

    expect(report.window).toEqual([]);
    expect(formatReport(report)).toMatch(/the unmount guard was not exercised/);
  });

  // Unmounting the host closes the window without anyone asking to come back. Read as a spontaneous
  // close, that would be a ✗ expected on every guarantee-4 run — and a verdict that cries wolf by
  // construction stops being read.
  it('does not mistake a window closed by the unmount for a spontaneous close', () => {
    const report = analyse(buildTrace(unmountUnderWindow()));

    expect(report.window[0].unmounts).toHaveLength(1);
    expect(formatReport(report)).toMatch(/closed by the host unmounting/);
  });

  it('does not mistake an unmount outside a projection for an exercise of the guarantee', () => {
    const events = [
      ...healthyRun(8),
      { mono: 3, msg: 'pip/unmount/guard' },
      { mono: 3.01, msg: 'view/willMove/from=RCTViewComponentView/to=nil' },
    ].sort((a, b) => a.mono - b.mono);

    expect(formatReport(analyse(buildTrace(events)))).toMatch(/was not exercised/);
  });
});

// Arming is a permanent subscription: one arming reopens the window on every backgrounding, and it
// survives a close requested by the user. What is measured here is therefore never the closing of a
// window — it is what happens on the **next** backgrounding.
describe('disarming', () => {
  function disarmed({ reopens = false, background = true, rearm = false } = {}) {
    const life = [
      { mono: 2, msg: 'pip/didStart' },
      { mono: 2.1, msg: 'pip/projected/idx=3/children=2' },
      { mono: 5, msg: 'pip/didStop' },
      { mono: 5.1, msg: 'pip/restored/idx=3' },
      { mono: 6, origin: 'j', msg: 'tap/1/pin/unpinned' },
      { mono: 6.1, msg: 'pip/disarmed' },
    ];
    if (rearm) life.push({ mono: 7, msg: 'pip/armed/slot=390x72/possible=1' });
    if (reopens) life.push({ mono: 8, msg: 'pip/didStart' });
    if (background) life.push({ mono: 8.2, origin: 'j', msg: 'app/background' });
    return [...healthyRun(12), ...life].sort((a, b) => a.mono - b.mono);
  }

  it('counts a backgrounding with no opening as a disarming that held', () => {
    const report = analyse(buildTrace(disarmed()));

    expect(report.disarm).toEqual([expect.objectContaining({ backgrounds: 1, starts: 0 })]);
    expect(formatReport(report)).toMatch(/1 backgrounding\(s\) with no opening at all/);
  });

  // The failure mode this verdict exists to catch: `stopPictureInPicture()` closes the window without
  // disarming anything, and it comes back on the next backgrounding — indefinitely, with no way for the
  // user to be rid of it.
  it('reports a window reopened after the disarming', () => {
    const report = analyse(buildTrace(disarmed({ reopens: true })));

    expect(report.disarm[0].starts).toBe(1);
    expect(formatReport(report)).toMatch(/permanent subscription.*was not undone/s);
  });

  it('says a disarming with no backgrounding afterwards was not exercised', () => {
    const report = analyse(buildTrace(disarmed({ background: false })));

    expect(report.disarm[0].backgrounds).toBe(0);
    expect(formatReport(report)).toMatch(/the window closing proves nothing by itself/);
  });

  // A run chains several. Judged on the sum of backgroundings, a mute cycle would pass green behind an
  // exercised one — and the mute cycle is the one that should have been redone.
  it('does not let an exercised cycle answer for a cycle that measured nothing', () => {
    const report = analyse(
      buildTrace([
        ...disarmed(),
        { mono: 9, msg: 'pip/armed/slot=390x72/possible=1' },
        { mono: 10, msg: 'pip/disarmed' },
      ])
    );

    expect(report.disarm).toHaveLength(2);
    expect(formatReport(report)).toMatch(/2 disarming\(s\), of which 1 followed/);
  });

  // A run that rearms to chain a second cycle will reopen the window, and that is its purpose. Without
  // bounding each disarming by the rearming that follows it, this verdict would cry wolf.
  it('does not mistake an opening after a rearming for an undone disarming', () => {
    const report = analyse(buildTrace(disarmed({ rearm: true, reopens: true })));

    expect(report.disarm[0].starts).toBe(0);
    expect(formatReport(report)).not.toMatch(/was not undone/);
  });

  // What bounds a disarming is an arming **in force**, and not any line that starts with the word. A
  // refused arming — incapable device — is not one: taking it as such would stop the measurement exactly
  // where there is nothing that could reopen anything.
  it('does not mistake a refused arming for a rearming', () => {
    const report = analyse(
      buildTrace([
        ...disarmed({ reopens: true }),
        { mono: 7, msg: 'pip/arm/UNSUPPORTED' },
      ])
    );

    expect(report.disarm[0].starts).toBe(1);
    expect(formatReport(report)).toMatch(/was not undone/);
  });

  it('concludes nothing when the run never disarmed', () => {
    const report = analyse(buildTrace(healthyRun(5)));

    expect(report.disarm).toEqual([]);
    expect(formatReport(report)).toMatch(/no disarming in this trace/);
  });
});

// The state is not measured by a run of its own: every run publishes some, and what is judged is that it
// reached the app's React tree — the native side changing on its own proves nothing.
describe('observable state', () => {
  function withState(published, { read = published } = {}) {
    const lines = [
      ...published.map((flags, index) => ({ mono: 2 + index, msg: `pip/state/${flags}` })),
      ...read.map((flags, index) => ({
        mono: 2.1 + index,
        origin: 'j',
        msg: `state/js/${flags}`,
      })),
    ];
    return [...healthyRun(12), ...lines].sort((a, b) => a.mono - b.mono);
  }

  it('matches every publication against the reads the app marked', () => {
    const report = analyse(buildTrace(withState(['poss=1/act=0', 'poss=1/act=1'])));

    expect(report.state.stale).toEqual([]);
    expect(formatReport(report)).toMatch(/state published 2 times and read all the way through/);
  });

  // The KVO → event → store → hook chain broken: the native side keeps up, the app stays behind. Without
  // this comparison, a state frozen on the app side is indistinguishable from a state that did not move.
  it('reports a last state the app never read', () => {
    const report = analyse(
      buildTrace(withState(['poss=1/act=0', 'poss=1/act=1'], { read: ['poss=1/act=0'] }))
    );

    expect(report.state.stale).toHaveLength(1);
    expect(formatReport(report)).toMatch(/is behind AVKit’s/);
  });

  // React coalesces into a single render two publications that fell in the same JS tick: the app then has
  // nothing to mark for the first one. A verdict that cried wolf about that would stop being read.
  it('does not mistake a publication caught up by the next one for lateness', () => {
    const report = analyse(
      buildTrace(
        [
          ...healthyRun(12),
          { mono: 2, msg: 'pip/state/poss=1/act=0' },
          { mono: 2.05, msg: 'pip/state/poss=1/act=1' },
          { mono: 2.1, origin: 'j', msg: 'state/js/poss=1/act=1' },
        ].sort((a, b) => a.mono - b.mono)
      )
    );

    expect(report.state.stale).toEqual([]);
    expect(formatReport(report)).toMatch(/of which 1 caught up by the next one/);
  });

  it('concludes nothing when the run published no state', () => {
    const report = analyse(buildTrace(healthyRun(5)));

    expect(report.state.published).toEqual([]);
    expect(formatReport(report)).toMatch(/the observable was not exercised/);
  });

  it('concludes nothing when the app did not mark what it reads', () => {
    const report = analyse(buildTrace(withState(['poss=1/act=0'], { read: [] })));

    expect(formatReport(report)).toMatch(/nothing here says it reached its React tree/);
  });
});

describe('wall-clock / monotonic drift', () => {
  it('reads a sleeping device in the gap between the two clocks', () => {
    const events = healthyRun(5);
    const report = analyse(buildTrace(events, { wallOffset: 120 }));

    expect(Math.round(report.span.drift)).toBe(120);
    expect(report.span.sleptDetail).toMatch(/went to sleep/);
  });

  it('does not cry out on zero drift', () => {
    expect(analyse(buildTrace(healthyRun(5))).span.sleptDetail).toBeNull();
  });
});

describe('anchor stability', () => {
  it('fails if the anchor geometry changes during a run', () => {
    const events = healthyRun(6).map((event) =>
      /^s\/n=(4|5|6)\//.test(event.msg)
        ? { ...event, msg: event.msg.replace(ANCHOR, '/awin=1/avis=0/ahid=0/aw=390/ah=72') }
        : event
    );

    const { changes } = analyse(buildTrace(events)).anchor;
    expect(changes).toHaveLength(1);
    expect(changes[0].field).toBe('avis');
    expect(changes[0].from).toBe(1);
    expect(changes[0].to).toBe(0);
  });

  it('reports nothing when the anchor does not move', () => {
    expect(analyse(buildTrace(healthyRun())).anchor.changes).toEqual([]);
  });

  // The anchor disappears from the readings as soon as the host is unmounted — that is all the
  // guarantee-4 run does. A disappearance is not a move, and reading it as one would drown rule 2 under
  // ten false lines per cycle.
  it('does not mistake the anchor disappearing for a move', () => {
    const events = healthyRun(6).map((event) =>
      /^s\/n=(4|5)\//.test(event.msg)
        ? { ...event, msg: event.msg.replace(ANCHOR, '/awin=-1') }
        : event
    );

    expect(analyse(buildTrace(events)).anchor.changes).toEqual([]);
  });

  // An anchor that still exists but has left its window is still a violation of rule 2: that is exactly
  // the case two of the prototype's runs measured without noticing.
  it('reports an anchor that still exists but has left its window', () => {
    const events = healthyRun(6).map((event) =>
      /^s\/n=(4|5|6)\//.test(event.msg)
        ? { ...event, msg: event.msg.replace(ANCHOR, '/awin=0') }
        : event
    );

    expect(analyse(buildTrace(events)).anchor.changes[0]).toMatchObject({
      field: 'awin',
      from: 1,
      to: 0,
    });
  });
});

describe('run steps', () => {
  it('keeps only taps as steps, never data markers', () => {
    const events = healthyRun(4);
    events.splice(3, 0, { mono: 1.4, origin: 'j', msg: 'tap/1/start-run' });
    events.splice(8, 0, { mono: 2.6, origin: 'j', msg: 'app/background' });

    expect(analyse(buildTrace(events)).steps).toEqual([
      { wall: '14:02:04.400', mono: 1.4, n: 1, name: 'start-run' },
    ]);
  });
});

describe('memory slope', () => {
  it('returns the slope per run, the measurement required before any conclusion about memory', () => {
    const [run] = analyse(buildTrace(healthyRun(120))).regimes;

    expect(run.label).toBe('nominal');
    expect(run.memorySlopePerMinute).toBeCloseTo(0.6, 1);
  });
});

describe('formatReport', () => {
  it('states the channel’s domain of validity and the verdict before the numbers', () => {
    const text = formatReport(analyse(buildTrace(healthyRun())));

    expect(text).toMatch(/local file/);
    expect(text.indexOf('=== verdict ===')).toBeLessThan(text.indexOf('=== regime ==='));
  });
});

// Offline analysis of a trace pulled from a device. Reports verdicts first, then numbers.

const LINE = /^(\d+) (\d{2}:\d{2}:\d{2}\.\d{3}) +([\d.]+) ([nj]) (.*)$/;

// The instruments run at 1 Hz; ordinary scheduling does not explain two missed periods.
const SILENCE_SECONDS = 2.5;

// A second of drift accumulates in ordinary timekeeping; a minute is sleep.
const DRIFT_SECONDS = 2;

const INSTRUMENTS = {
  s: { label: 'sampler (dedicated queue)', match: /^s\/n=(\d+)\// },
  tick: { label: 'native tick (main run loop)', match: /^tick\/(\d+)$/ },
  jstick: { label: 'JS tick (JS thread)', match: /^jstick\/(\d+)$/ },
};

const SILENCE_LABELS = {
  'jstick,s,tick': 'process suspended, or app killed — no instrument wrote anything',
  s: 'STARVED INSTRUMENT — the sampler fell silent while the other two held; the measurement over this window is not trustworthy',
  'jstick,tick': 'app hung — main thread and JS thread mute, the sampler held',
  tick: 'main thread blocked',
  jstick: 'JS thread blocked',
};

const ANCHOR_FIELDS = ['awin', 'avis', 'ahid', 'aw', 'ah'];

// `awin=-1` means that there is no host, `awin=0` that the host is outside a window.
const NO_ANCHOR = -1;

// Marks from the projected content. Kept apart from the instruments: their absence proves nothing.
const CONTENT = /^content\/(\d+)\/children=(\d+)$/;

const PROJECTED = /^pip\/projected\/idx=\d+\//;
const RESTORE_REQUESTED = /^pip\/restore\/requested$/;
const RESTORED = /^pip\/restored\/idx=(\d+)$/;
const ORPHANED = /^pip\/restored\/PARENT-GONE$/;
const DID_START = /^pip\/didStart$/;
const DID_STOP = /^pip\/didStop$/;
const HOST_UNMOUNTED = /^view\/willMove\/from=.+\/to=nil$/;
// Matches successful arming only. A refused one is logged as `pip/arm/`, one letter away.
const ARMED = /^pip\/armed\/slot=/;
const DISARMED = /^pip\/disarmed$/;
const BACKGROUND = /^app\/background$/;

const STATE_PUBLISHED = /^pip\/state\//;
const STATE_READ = /^state\/js\//;

function parseTrace(text) {
  const events = [];
  let malformed = 0;

  for (const raw of text.split('\n')) {
    if (!raw.trim()) continue;
    const match = LINE.exec(raw);
    if (!match) {
      malformed++;
      continue;
    }
    events.push({
      seq: Number(match[1]),
      wall: match[2],
      mono: Number(match[3]),
      origin: match[4],
      msg: match[5],
    });
  }

  return { events, malformed };
}

function fields(msg) {
  const out = {};
  for (const pair of msg.split('/')) {
    const at = pair.indexOf('=');
    if (at < 0) continue;
    const value = pair.slice(at + 1);
    out[pair.slice(0, at)] = Number.isNaN(Number(value)) ? value : Number(value);
  }
  return out;
}

function wallSeconds(wall) {
  const [hh, mm, ss] = wall.split(':');
  return Number(hh) * 3600 + Number(mm) * 60 + Number(ss);
}

function sequenceHoles(events) {
  const holes = [];
  for (let i = 1; i < events.length; i++) {
    const missing = events[i].seq - events[i - 1].seq - 1;
    if (missing > 0) holes.push({ after: events[i - 1].seq, missing });
  }
  return holes;
}

function instrumentSeries(events, matcher) {
  const series = [];
  for (const event of events) {
    const match = matcher.exec(event.msg);
    if (match) series.push({ n: Number(match[1]), mono: event.mono, wall: event.wall });
  }
  return series;
}

function skippedNumbers(series) {
  const skipped = [];
  for (let i = 1; i < series.length; i++) {
    for (let n = series[i - 1].n + 1; n < series[i].n; n++) skipped.push(n);
  }
  return skipped;
}

// Includes both ends of the trace, or an instrument that never comes back would leave no gap.
function gaps(series, bounds) {
  if (!series.length) return [];
  const points = [bounds.start, ...series, bounds.end];

  const found = [];
  for (let i = 1; i < points.length; i++) {
    const seconds = points[i].mono - points[i - 1].mono;
    if (seconds > SILENCE_SECONDS) {
      found.push({
        from: points[i - 1].mono,
        to: points[i].mono,
        fromWall: points[i - 1].wall,
        toWall: points[i].wall,
      });
    }
  }
  return found;
}

// Merges the gaps into silences labeled with the instruments that stopped, which exposes a starved
// sampler: it stops alone while the other two go on.
function silenceWindows(instruments, samples) {
  const all = [];
  for (const [name, data] of Object.entries(instruments)) {
    for (const gap of data.gaps) all.push({ ...gap, name });
  }
  all.sort((a, b) => a.from - b.from);

  const windows = [];
  for (const gap of all) {
    const last = windows[windows.length - 1];
    if (last && gap.from < last.to) {
      if (gap.to > last.to) {
        last.to = gap.to;
        last.toWall = gap.toWall;
      }
      last.names.add(gap.name);
      continue;
    }
    windows.push({ from: gap.from, to: gap.to, fromWall: gap.fromWall, toWall: gap.toWall, names: new Set([gap.name]) });
  }

  return windows.map((window) => {
    const names = [...window.names].sort();
    // Screen off, device locked or scene in the background may explain the silence.
    const last = [...samples].reverse().find((sample) => sample.mono <= window.from);
    return {
      from: window.from,
      to: window.to,
      fromWall: window.fromWall,
      toWall: window.toWall,
      seconds: window.to - window.from,
      instruments: names,
      environment: last ? last.data : null,
      label: SILENCE_LABELS[names.join(',')] ?? `silence from: ${names.join(', ')}`,
    };
  });
}

function projection(events) {
  const series = [];
  const childCounts = new Set();
  for (const event of events) {
    const match = CONTENT.exec(event.msg);
    if (!match) continue;
    series.push({ n: Number(match[1]), mono: event.mono, wall: event.wall });
    childCounts.add(Number(match[2]));
  }

  return {
    observed: series.length,
    first: series.length ? series[0].n : null,
    last: series.length ? series[series.length - 1].n : null,
    skipped: skippedNumbers(series),
    childCounts: [...childCounts].sort((a, b) => a - b),
  };
}

// One episode per open window. Projecting also removes the anchor, so an episode measures guarantee 5
// (the window survives without it), and its end measures guarantee 3 (the view came back).
function windowEpisodes(events, bounds) {
  const episodes = [];

  events.forEach((event, index) => {
    if (PROJECTED.test(event.msg)) {
      episodes.push({
        from: event.mono,
        to: null,
        restoreRequested: false,
        restoredAt: null,
        orphaned: false,
        unmounts: [],
      });
      return;
    }

    const episode = episodes[episodes.length - 1];
    if (!episode) return;
    if (RESTORE_REQUESTED.test(event.msg)) episode.restoreRequested = true;
    if (ORPHANED.test(event.msg)) episode.orphaned = true;
    if (DID_STOP.test(event.msg)) episode.to = event.mono;
    const restored = RESTORED.exec(event.msg);
    if (restored) episode.restoredAt = Number(restored[1]);

    // Guarantee 4: had the view already come back when the host was unmounted?
    if (episode.to === null && HOST_UNMOUNTED.test(event.msg)) {
      episode.unmounts.push({
        wall: event.wall,
        restoredAt: episode.restoredAt,
        // The trace ends here if the unmount crashed the app.
        survived: index < events.length - 1,
      });
    }
  });

  return episodes.map((episode) => ({
    ...episode,
    seconds: (episode.to ?? bounds.end.mono) - episode.from,
    open: episode.to === null,
  }));
}

// Closing the window proves nothing about disarming: only the next time in the background does. Each
// disarming is judged up to the next arming.
//
// An opening counts anywhere in that span, because `didStart` comes about 0.2 s before the
// `background` marker.
function disarmEpisodes(events) {
  const episodes = [];

  for (const event of events) {
    if (DISARMED.test(event.msg)) {
      episodes.push({ backgrounds: 0, starts: 0, rearmed: false });
      continue;
    }
    const episode = episodes[episodes.length - 1];
    if (!episode || episode.rearmed) continue;
    if (ARMED.test(event.msg)) episode.rearmed = true;
    else if (BACKGROUND.test(event.msg)) episode.backgrounds++;
    else if (DID_START.test(event.msg)) episode.starts++;
  }

  return episodes;
}

// Checks that each published state reached React before the next one. React may merge two that fall in
// the same tick, so a skipped state is a fault only if the app stayed behind.
function stateChanges(events) {
  const published = [];
  const read = [];

  for (const event of events) {
    if (STATE_PUBLISHED.test(event.msg)) {
      published.push({ wall: event.wall, mono: event.mono, ...fields(event.msg) });
    } else if (STATE_READ.test(event.msg)) {
      read.push({ mono: event.mono, ...fields(event.msg) });
    }
  }

  const stale = [];
  const coalesced = [];

  published.forEach((publication, index) => {
    const until = published[index + 1] ? published[index + 1].mono : Infinity;
    const during = read.filter((echo) => echo.mono >= publication.mono && echo.mono < until);

    if (!during.length) {
      if (until === Infinity) stale.push(publication);
      else coalesced.push(publication);
      return;
    }
    if (!during.some((echo) => echo.poss === publication.poss && echo.act === publication.act)) {
      stale.push(publication);
    }
  });

  return { published, read, stale, coalesced };
}

function runSegments(events) {
  const runs = [];
  for (const event of events) {
    const start = /^run\/start\/(.*)$/.exec(event.msg);
    if (start) {
      runs.push({ label: start[1], from: event.mono, to: Infinity, ended: false });
      continue;
    }
    if (/^run\/end/.test(event.msg) && runs.length) {
      const current = runs[runs.length - 1];
      current.to = event.mono;
      current.ended = true;
    }
  }
  for (let i = 0; i < runs.length - 1; i++) {
    if (!runs[i].ended) runs[i].to = runs[i + 1].from;
  }
  return runs;
}

// Moving the anchor invalidates a run. An anchor that disappears was unmounted, not moved.
function anchorChanges(samples, runs) {
  const changes = [];
  const inRun = (mono) => runs.some((run) => mono >= run.from && mono <= run.to);

  let previous = null;
  for (const sample of samples) {
    if (!inRun(sample.mono) || sample.data.awin === NO_ANCHOR) {
      previous = null;
      continue;
    }
    if (previous) {
      for (const field of ANCHOR_FIELDS) {
        if (sample.data[field] !== previous.data[field]) {
          changes.push({
            field,
            from: previous.data[field],
            to: sample.data[field],
            wall: sample.wall,
            mono: sample.mono,
          });
        }
      }
    }
    previous = sample;
  }
  return changes;
}

function slopePerMinute(points, key) {
  if (points.length < 10) return null;
  const n = points.length;
  const mx = points.reduce((a, p) => a + p.mono, 0) / n;
  const my = points.reduce((a, p) => a + p.data[key], 0) / n;
  const cov = points.reduce((a, p) => a + (p.mono - mx) * (p.data[key] - my), 0);
  const varx = points.reduce((a, p) => a + (p.mono - mx) ** 2, 0);
  return varx === 0 ? null : (cov / varx) * 60;
}

function regime(run, samples) {
  const group = samples.filter((s) => s.mono >= run.from && s.mono <= run.to);
  if (group.length < 2) return { label: run.label, samples: group.length };

  const span = group[group.length - 1].mono - group[0].mono;
  const cpu = group[group.length - 1].data.cpuTotal - group[0].data.cpuTotal;
  const fps = group.map((s) => s.data.fps).sort((a, b) => a - b);
  const mem = group.map((s) => s.data.mem);

  return {
    label: run.label,
    samples: group.length,
    seconds: span,
    fpsMedian: fps[Math.floor(fps.length / 2)],
    fpsMin: fps[0],
    cpuPercent: span > 0 ? (cpu / span) * 100 : null,
    memoryFrom: mem[0],
    memoryTo: mem[mem.length - 1],
    memorySlopePerMinute: slopePerMinute(group, 'mem'),
    lagMaxMs: Math.max(...group.map((s) => s.data.lag)),
    readingAgeMax: Math.max(...group.map((s) => s.data.envAge)),
    thermal: [...new Set(group.map((s) => s.data.therm))].join(', '),
  };
}

function analyse(text) {
  const { events, malformed } = parseTrace(text);
  if (!events.length) {
    throw new Error('empty or unreadable trace: no line in the expected format');
  }

  const first = events[0];
  const last = events[events.length - 1];
  const monoSeconds = last.mono - first.mono;
  let wallDelta = wallSeconds(last.wall) - wallSeconds(first.wall);
  if (wallDelta < 0) wallDelta += 86_400;
  const drift = wallDelta - monoSeconds;

  const bounds = {
    start: { mono: first.mono, wall: first.wall },
    end: { mono: last.mono, wall: last.wall },
  };

  const instruments = {};
  for (const [name, spec] of Object.entries(INSTRUMENTS)) {
    const series = instrumentSeries(events, spec.match);
    instruments[name] = {
      label: spec.label,
      observed: series.length,
      first: series.length ? series[0].n : null,
      last: series.length ? series[series.length - 1].n : null,
      skipped: skippedNumbers(series),
      gaps: gaps(series, bounds),
    };
  }

  const samples = events
    .filter((event) => event.msg.startsWith('s/'))
    .map((event) => ({ ...event, data: fields(event.msg) }));

  const runs = runSegments(events);
  const closedByRun = runs.length > 0 && runs[runs.length - 1].ended;
  const closedByTrace = /^trace\/close/.test(last.msg);

  return {
    file: { lines: events.length, malformed, sequenceHoles: sequenceHoles(events) },
    header: events.find((event) => event.msg.startsWith('trace/open'))?.msg ?? null,
    span: {
      firstWall: first.wall,
      lastWall: last.wall,
      monoSeconds,
      wallSeconds: wallDelta,
      drift,
      sleptDetail:
        drift > DRIFT_SECONDS
          ? `the wall clock advanced ${drift.toFixed(0)} s more than the monotonic clock: ` +
            'the device went to sleep, or the process was suspended, over that gap'
          : null,
    },
    closed: {
      ok: closedByRun || closedByTrace,
      detail:
        closedByRun || closedByTrace
          ? `last line: ${last.msg}`
          : 'the trace stops with no end marker — app killed, app hung, or file pulled mid-run: ' +
            'these three cases are indistinguishable here',
    },
    runs,
    instruments,
    projection: projection(events),
    window: windowEpisodes(events, bounds),
    disarm: disarmEpisodes(events),
    state: stateChanges(events),
    silences: silenceWindows(instruments, samples),
    anchor: {
      observed: samples.filter((s) => s.data.awin !== undefined).length,
      changes: anchorChanges(samples, runs),
    },
    steps: events
      .map((event) => ({ event, match: /^tap\/(\d+)\/(.*)$/.exec(event.msg) }))
      .filter(({ match }) => match)
      .map(({ event, match }) => ({
        wall: event.wall,
        mono: event.mono,
        n: Number(match[1]),
        name: match[2],
      })),
    regimes: runs.map((run) => regime(run, samples)),
  };
}

const ok = (yes) => (yes ? '✓' : '✗');
const num = (value, digits = 1) =>
  value === null || value === undefined ? '—' : value.toFixed(digits);

function sectionRun(report) {
  const lines = [
    '=== run ===',
    '  channel      local file on the device — losing the network does not affect it',
  ];
  if (report.header) lines.push(`  opened       ${report.header.replace('trace/open/', '')}`);
  lines.push(`  wall clock   ${report.span.firstWall} → ${report.span.lastWall}`);
  lines.push(
    `  duration     ${num(report.span.monoSeconds, 0)} s monotonic, ` +
      `${num(report.span.wallSeconds, 0)} s wall clock`
  );
  lines.push(`  lines        ${report.file.lines}${report.file.malformed ? ` (+${report.file.malformed} unreadable)` : ''}`);
  for (const run of report.runs) {
    lines.push(`  run          "${run.label}" ${num(run.from, 0)} → ${num(run.to, 0)} s${run.ended ? '' : ' (never closed)'}`);
  }
  return lines;
}

function verdictIntegrity(report) {
  const lines = [
    `  ${ok(report.closed.ok)} ${report.closed.detail}`,
    `  ${ok(report.file.sequenceHoles.length === 0)} ` +
      (report.file.sequenceHoles.length
        ? `${report.file.sequenceHoles.length} hole(s) in the line numbers — writes were lost`
        : 'no line lost: the line numbers follow on'),
  ];
  if (report.span.sleptDetail) lines.push(`  ! ${report.span.sleptDetail}`);
  return lines;
}

function verdictInstruments(report) {
  return Object.entries(report.instruments).map(([name, data]) =>
    data.observed
      ? `  ${ok(data.skipped.length === 0)} ${name} — ${data.label}: ${data.observed} readings, ` +
        `${data.first} → ${data.last}` +
        (data.skipped.length ? `, ${data.skipped.length} number(s) skipped: ${data.skipped.slice(0, 12).join(', ')}` : ', no number skipped')
      : `  ✗ ${name} — ${data.label}: no reading, instrument absent from the trace`
  );
}

function verdictSubtree(report) {
  const projected = report.projection;
  if (!projected.observed) {
    return [
      '  ! projected subtree never recorded — the run’s content did not mark itself, nothing here ' +
        'says whether it rendered',
    ];
  }
  return [
    `  ${ok(projected.skipped.length === 0)} projected subtree: ${projected.observed} renders, ` +
      `${projected.first} → ${projected.last}` +
      (projected.skipped.length
        ? `, ${projected.skipped.length} render(s) skipped: ${projected.skipped.slice(0, 12).join(', ')}`
        : ', no render skipped'),
    projected.childCounts.length > 1
      ? `  ✓ children mounted and unmounted during the run: ${projected.childCounts.join(', ')}`
      : `  ! children always ${projected.childCounts[0]} — the subtree’s structure did not move, ` +
        'remounting children was not exercised',
  ];
}

function closing(episode, withoutAnchor) {
  if (episode.unmounts.length) {
    return `  ✓ window held ${withoutAnchor}, closed by the host unmounting`;
  }
  if (episode.restoreRequested) return `  ✓ window held ${withoutAnchor}, closed on a restore request`;
  return `  ✗ window held ${withoutAnchor}, then closed on its own — nobody asked to come back`;
}

function verdictWindow(report) {
  if (!report.window.length) {
    return ['  ! no projection in this trace — nothing here says what became of the view'];
  }

  return report.window.flatMap((episode) => {
    const withoutAnchor = `${num(episode.seconds, 0)} s with no anchor in the app’s tree`;
    if (episode.open) return [`  ✓ window still open at the end of the trace: ${withoutAnchor}`];
    return [
      closing(episode, withoutAnchor),
      episode.restoredAt !== null
        ? `  ✓ the view came back to its place, index ${episode.restoredAt}`
        : '  ✗ the view did not come back — orphaned in a closed controller, React tree holed' +
          (episode.orphaned ? ': its React parent had gone' : ''),
    ];
  });
}

function fault(unmount) {
  if (unmount.restoredAt === null) {
    return (
      `      ✗ ${unmount.wall} the view had not come back to its place at unmount time — in Debug ` +
      'the Fabric assertion crashes the app here, in Release the window empties silently'
    );
  }
  if (!unmount.survived) {
    return (
      `      ✗ ${unmount.wall} view put back, then the trace stops on this unmount — app killed, ` +
      'app hung or file pulled right there: these three cases are indistinguishable here'
    );
  }
  return null;
}

// A missing unmount guard looks different in each build:
//
// - Release: the unmount is logged while the view is still projected.
// - Debug: Fabric's assertion crashes the app first, so the trace just stops. A trace pulled while the
//   window is open looks the same; only the crash tells them apart.
function verdictGuard(report) {
  const unmounts = report.window.flatMap((episode) => episode.unmounts);
  const faults = unmounts.map(fault).filter(Boolean);

  const lines = unmounts.length
    ? [
        `  ${ok(!faults.length)} ${unmounts.length} host unmount(s) with the window open → ` +
          `${unmounts.length - faults.length} survival(s)`,
        ...faults,
      ]
    : ['  ! the host was never unmounted with the window open — the unmount guard was not exercised'];

  if (!report.closed.ok && report.window.some((episode) => episode.open)) {
    lines.push(
      '  ! the trace stops with the view still projected — that is the signature of an unguarded ' +
        'unmount in Debug, where the Fabric assertion takes the process before writing a single ' +
        'unmount line. A file pulled with the window open looks like it: settle it on the crash, not here'
    );
  }

  return lines;
}

function verdictDisarming(report) {
  if (!report.disarm.length) {
    return ['  ! no disarming in this trace — nothing here says it undoes the arming'];
  }

  const backgroundings = report.disarm.reduce((total, episode) => total + episode.backgrounds, 0);
  const openings = report.disarm.reduce((total, episode) => total + episode.starts, 0);
  const disarmings = `${report.disarm.length} disarming(s)`;

  if (openings) {
    return [
      `  ✗ ${openings} opening(s) after a disarming — arming is a permanent subscription, and it was ` +
        'not undone: the window will come back on every backgrounding',
    ];
  }

  // Judged one by one: a total would hide a disarming that was never tested.
  const exercised = report.disarm.filter((episode) => episode.backgrounds > 0).length;
  if (exercised < report.disarm.length) {
    return [
      `  ! ${disarmings}, of which ${exercised} followed by a backgrounding — the others measured ` +
        'nothing, and the window closing proves nothing by itself',
    ];
  }

  return [`  ✓ ${disarmings}, then ${backgroundings} backgrounding(s) with no opening at all`];
}

function verdictState(report) {
  const { published, read, stale, coalesced } = report.state;

  if (!published.length) {
    return ['  ! the state was never published — the observable was not exercised'];
  }
  if (!read.length) {
    return [
      '  ! the app did not mark the state it reads — nothing here says it reached its React tree',
    ];
  }

  const state = (publication) => `poss=${publication.poss}/act=${publication.act}`;

  if (stale.length) {
    return [
      `  ✗ ${published.length} state publication(s), ${stale.length} the app never read — the state ` +
        'read in the React tree is behind AVKit’s',
      ...stale.slice(0, 12).map((publication) => `      ${publication.wall} ${state(publication)}`),
    ];
  }

  const caughtUp = coalesced.length
    ? `, of which ${coalesced.length} caught up by the next one before any render`
    : '';

  return [
    `  ✓ state published ${published.length} times${caughtUp} and read all the way through: ` +
      published.slice(0, 12).map(state).join(' → '),
  ];
}

function verdictSilences(report) {
  if (!report.silences.length) {
    return ['  ✓ no silence: the three instruments wrote without interruption'];
  }

  return report.silences.flatMap((silence) => {
    const lines = [
      `  ✗ ${silence.fromWall} → ${silence.toWall} (${num(silence.seconds, 0)} s) — ${silence.label}`,
    ];
    const env = silence.environment;
    if (env) {
      lines.push(
        `      at the edge: screen ${num(env.bright, 2)} · scene ${env.scene} · ` +
          `protected data ${env.pdata} · low power ${env.lpm} · thermal ${env.therm}`
      );
    }
    return lines;
  });
}

function verdictAnchor(report) {
  if (!report.anchor.observed) {
    return ['  ! anchor never recorded: no host mounted, or trace older than anchor recording'];
  }
  if (!report.anchor.changes.length) {
    return ['  ✓ the anchor did not move during the runs'];
  }
  return report.anchor.changes.map(
    (change) =>
      `  ✗ ${change.wall} the anchor changed during a run: ${change.field} ` +
      `${change.from} → ${change.to} — the run measured something other than what it thought`
  );
}

function sectionSteps(report) {
  const lines = ['=== steps (taps) ==='];
  if (!report.steps.length) lines.push('  no tap — the run was not driven from the app');
  for (const step of report.steps) lines.push(`  ${step.wall}  ${step.n}. ${step.name}`);
  return lines;
}

function sectionRegime(report) {
  const lines = ['=== regime ==='];
  for (const run of report.regimes) {
    if (!run.seconds) {
      lines.push(`  "${run.label}" — ${run.samples} sample(s), too few for a regime`);
      continue;
    }
    lines.push(
      `  "${run.label}" ${run.samples} samples over ${num(run.seconds, 0)} s\n` +
        `      frames     median ${num(run.fpsMedian)}/s, min ${num(run.fpsMin)}/s\n` +
        `      CPU        ${num(run.cpuPercent)} % mean, thermal ${run.thermal}\n` +
        `      main       max latency ${num(run.lagMaxMs, 0)} ms, ` +
        `UIKit readings stale by up to ${num(run.readingAgeMax)} s\n` +
        `      memory     ${num(run.memoryFrom)} → ${num(run.memoryTo)} MB, ` +
        `slope ${num(run.memorySlopePerMinute, 2)} MB/min`
    );
  }
  return lines;
}

// Each block is independent and returns its own lines.
function formatReport(report) {
  return [
    ...sectionRun(report),
    '',
    '=== verdict ===',
    ...verdictIntegrity(report),
    ...verdictInstruments(report),
    ...verdictSubtree(report),
    ...verdictWindow(report),
    ...verdictGuard(report),
    ...verdictDisarming(report),
    ...verdictState(report),
    ...verdictSilences(report),
    ...verdictAnchor(report),
    '',
    ...sectionSteps(report),
    '',
    ...sectionRegime(report),
  ].join('\n');
}

module.exports = { analyse, formatReport, parseTrace, SILENCE_SECONDS };

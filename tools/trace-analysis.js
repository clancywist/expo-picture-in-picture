// Dépouillement hors ligne d'une trace tirée du device. Le fichier fait foi : ce module ne parle
// jamais au device, ne suppose aucun réseau, et rend un verdict avant de rendre des chiffres.

const LINE = /^(\d+) (\d{2}:\d{2}:\d{2}\.\d{3}) +([\d.]+) ([nj]) (.*)$/;

// Les trois instruments tournent à 1 Hz. Deux périodes manquées est le premier signal qui ne
// s'explique pas par l'ordonnancement.
const SILENCE_SECONDS = 2.5;

// Une seconde de dérive s'accumule en horlogerie ordinaire ; une minute est une veille.
const DRIFT_SECONDS = 2;

const INSTRUMENTS = {
  s: { label: 'échantillonneur (queue dédiée)', match: /^s\/n=(\d+)\// },
  tick: { label: 'tick natif (run loop principal)', match: /^tick\/(\d+)$/ },
  jstick: { label: 'tick JS (thread JS)', match: /^jstick\/(\d+)$/ },
};

const SILENCE_LABELS = {
  'jstick,s,tick': 'processus suspendu, ou app tuée — aucun instrument n’a écrit',
  s: 'INSTRUMENT AFFAMÉ — l’échantillonneur s’est tu pendant que les deux autres tenaient ; la mesure de cette fenêtre n’est pas fiable',
  'jstick,tick': 'app bloquée — thread principal et thread JS muets, l’échantillonneur a tenu',
  tick: 'thread principal bloqué',
  jstick: 'thread JS bloqué',
};

const ANCHOR_FIELDS = ['awin', 'avis', 'ahid', 'aw', 'ah'];

// L'échantillonneur écrit `awin=-1` quand il n'y a plus d'hôte du tout, `awin=0` quand l'hôte est
// là mais hors fenêtre. Les deux ne se valent pas : le second est une ancre qui a bougé, le premier
// une ancre qui n'existe plus.
const NO_ANCHOR = -1;

// Le sous-arbre projeté se marque lui-même à chaque rendu. Il ne rejoint pas les trois instruments
// ci-dessus : eux mesurent la machine et se recoupent entre eux, celui-ci mesure ce que l'app a
// bien voulu instrumenter et son absence ne prouve rien.
const CONTENT = /^content\/(\d+)\/enfants=(\d+)$/;

const PROJECTED = /^pip\/projection\/idx=\d+\//;
const RESTORE_REQUESTED = /^pip\/restauration\/demandee$/;
const RESTITUTION = /^pip\/restitution\/idx=(\d+)$/;
const ORPHANED = /^pip\/restitution\/PARENT-ABSENT$/;
const DID_START = /^pip\/didStart$/;
const DID_STOP = /^pip\/didStop$/;
const HOST_UNMOUNTED = /^view\/willMove\/de=.+\/vers=nil$/;
// L'armement **abouti**, et lui seul : le marqueur de l'armement refusé ne s'en distingue
// aujourd'hui que par une lettre (`pip/arm/`), et corriger cette coquille suffirait sinon à faire
// borner un désarmement par un armement qui n'a jamais eu lieu.
const ARMED = /^pip\/arme\/slot=/;
const DISARMED = /^pip\/desarme$/;
const BACKGROUND = /^app\/background$/;

const STATE_PUBLISHED = /^pip\/etat\//;
const STATE_READ = /^etat\/js\//;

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

// La série est bornée aux deux bouts de la trace : un instrument qui meurt sans jamais revenir ne
// laisse aucun écart entre deux relevés, et c'est le silence le plus grave qui passerait inaperçu.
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

// Fusionne les trous de tous les instruments en fenêtres de silence, chacune étiquetée par
// l'ensemble exact des instruments muets. C'est ce recoupement qui démasque un échantillonneur
// affamé : muet seul pendant que les deux autres tiennent, il laisserait sans lui une trace
// d'apparence normale — un faux négatif parfait.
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
    // La condition machine au bord du silence vaut mieux que le témoignage de l'opérateur : écran
    // éteint, device verrouillé et scène en arrière-plan sont les candidats au gel, et ils se
    // lisent ici ou nulle part.
    const last = [...samples].reverse().find((sample) => sample.mono <= window.from);
    return {
      from: window.from,
      to: window.to,
      fromWall: window.fromWall,
      toWall: window.toWall,
      seconds: window.to - window.from,
      instruments: names,
      environment: last ? last.data : null,
      label: SILENCE_LABELS[names.join(',')] ?? `silence de : ${names.join(', ')}`,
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

// La vie de la fenêtre, épisode par épisode, depuis l'instant où la vue quitte l'arbre de l'app.
//
// **Cet instant est aussi celui où l'ancre disparaît** — l'hôte projeté *est* la vue source de
// l'auto-inline. Un épisode est donc, tel quel, la mesure de la garantie 5 : la fenêtre a tenu tout
// ce temps sans ancre. Et sa fin dit la garantie 3 : la vue est revenue, ou elle est restée
// orpheline dans un contrôleur fermé.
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
    const restored = RESTITUTION.exec(event.msg);
    if (restored) episode.restoredAt = Number(restored[1]);

    // **Le démontage de l'hôte fenêtre ouverte — la garantie 4.** Il n'a pas d'état à lui : ce qui
    // le juge est celui de l'épisode à cet instant précis, la vue était-elle déjà rentrée ? D'où sa
    // place ici plutôt que dans une seconde traversée, qui aurait dû reconstruire le même état pour
    // répondre à la même question.
    if (episode.to === null && HOST_UNMOUNTED.test(event.msg)) {
      episode.unmounts.push({
        wall: event.wall,
        restoredAt: episode.restoredAt,
        // Une trace qui s'arrête sur le démontage est la signature du crash : il emporte le
        // processus, et donc les lignes qui auraient suivi.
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

// Ce qu'un désarmement doit défaire est l'abonnement, pas la fenêtre : un armement rouvre la fenêtre
// à **chaque** passage en arrière-plan et survit à une fermeture demandée par l'utilisateur. Une
// fenêtre qui se ferme au désarmement ne prouve donc rien du tout — la mesure est la sortie
// suivante, et elle seule.
//
// Chaque désarmement est borné au réarmement qui le suit : une course qui réarme pour enchaîner un
// second cycle rouvrira la fenêtre, et c'est son objet.
//
// **L'ouverture se compte dans toute la fenêtre, jamais après la balise `background`** : `didStart`
// précède cette balise de 0,18 à 0,23 s, la fenêtre s'ouvrant *pendant* la transition. Une
// réouverture se lirait donc comme antérieure à la sortie qui l'a causée.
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

// Ce qui se juge n'est pas qu'AVKit ait changé d'état — c'est que **l'arbre React l'ait appris**.
// Chaque publication est donc confrontée aux lectures marquées pendant qu'elle était l'état en
// vigueur, c'est-à-dire jusqu'à la publication suivante.
//
// **Une publication qu'aucune lecture ne couvre n'est pas une faute tant qu'une autre lui succède**
// : React coalesce en un seul rendu deux publications tombées dans le même tick JS. Ce qui est une
// faute, c'est de rester en arrière — lire autre chose que l'état en vigueur, ou ne jamais lire le
// dernier.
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

// Règle 2 : les commandes de course ne doivent jamais déplacer l'ancre. Un changement de sa
// géométrie pendant une course invalide la course, il ne s'annote pas en note de bas de page.
//
// Seule la **disparition** de l'ancre est exclue de la comparaison : elle n'est pas un déplacement
// mais un démontage, et c'est la garantie 4 qui en juge. Une ancre qui existe et quitte sa fenêtre
// reste une violation de la règle 2, et se lit ici.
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
    throw new Error('trace vide ou illisible : aucune ligne au format attendu');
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
          ? `la montre a avancé de ${drift.toFixed(0)} s de plus que l’horloge monotone : ` +
            'le device a été mis en veille, ou le processus suspendu, pendant cet écart'
          : null,
    },
    closed: {
      ok: closedByRun || closedByTrace,
      detail:
        closedByRun || closedByTrace
          ? `dernière ligne : ${last.msg}`
          : 'la trace s’arrête sans marqueur de fin — app tuée, app bloquée, ou fichier tiré ' +
            'pendant la course : ces trois cas ne se distinguent pas ici',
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

function sectionCourse(report) {
  const lines = [
    '=== course ===',
    '  canal        fichier local sur le device — la perte du réseau ne l’affecte pas',
  ];
  if (report.header) lines.push(`  ouverture    ${report.header.replace('trace/open/', '')}`);
  lines.push(`  montre       ${report.span.firstWall} → ${report.span.lastWall}`);
  lines.push(
    `  durée        ${num(report.span.monoSeconds, 0)} s monotones, ` +
      `${num(report.span.wallSeconds, 0)} s de montre`
  );
  lines.push(`  lignes       ${report.file.lines}${report.file.malformed ? ` (+${report.file.malformed} illisibles)` : ''}`);
  for (const run of report.runs) {
    lines.push(`  course       « ${run.label} » ${num(run.from, 0)} → ${num(run.to, 0)} s${run.ended ? '' : ' (jamais close)'}`);
  }
  return lines;
}

function verdictIntegrite(report) {
  const lines = [
    `  ${ok(report.closed.ok)} ${report.closed.detail}`,
    `  ${ok(report.file.sequenceHoles.length === 0)} ` +
      (report.file.sequenceHoles.length
        ? `${report.file.sequenceHoles.length} trou(s) dans les numéros de ligne — des écritures ont été perdues`
        : 'aucune ligne perdue : les numéros de ligne se suivent'),
  ];
  if (report.span.sleptDetail) lines.push(`  ! ${report.span.sleptDetail}`);
  return lines;
}

function verdictInstruments(report) {
  return Object.entries(report.instruments).map(([name, data]) =>
    data.observed
      ? `  ${ok(data.skipped.length === 0)} ${name} — ${data.label} : ${data.observed} relevés, ` +
        `${data.first} → ${data.last}` +
        (data.skipped.length ? `, ${data.skipped.length} numéro(s) sauté(s) : ${data.skipped.slice(0, 12).join(', ')}` : ', aucun numéro sauté')
      : `  ✗ ${name} — ${data.label} : aucun relevé, instrument absent de la trace`
  );
}

function verdictSousArbre(report) {
  const projected = report.projection;
  if (!projected.observed) {
    return [
      '  ! sous-arbre projeté jamais relevé — le contenu de la course ne s’est pas marqué, ' +
        'rien ici ne dit s’il a rendu',
    ];
  }
  return [
    `  ${ok(projected.skipped.length === 0)} sous-arbre projeté : ${projected.observed} rendus, ` +
      `${projected.first} → ${projected.last}` +
      (projected.skipped.length
        ? `, ${projected.skipped.length} rendu(s) sauté(s) : ${projected.skipped.slice(0, 12).join(', ')}`
        : ', aucun rendu sauté'),
    projected.childCounts.length > 1
      ? `  ✓ enfants montés et démontés pendant la course : ${projected.childCounts.join(', ')}`
      : `  ! enfants toujours ${projected.childCounts[0]} — la structure du sous-arbre n’a pas ` +
        'bougé, le remontage d’enfants n’a pas été exercé',
  ];
}

function fermeture(episode, sansAncre) {
  if (episode.unmounts.length) {
    return `  ✓ fenêtre tenue ${sansAncre}, fermée par le démontage de l’hôte`;
  }
  if (episode.restoreRequested) return `  ✓ fenêtre tenue ${sansAncre}, fermée sur demande de retour`;
  return `  ✗ fenêtre tenue ${sansAncre}, puis fermée seule — personne n’a demandé à revenir`;
}

function verdictFenetre(report) {
  if (!report.window.length) {
    return ['  ! aucune projection dans cette trace — rien ici ne dit ce qu’est devenue la vue'];
  }

  return report.window.flatMap((episode) => {
    const sansAncre = `${num(episode.seconds, 0)} s sans ancre dans l’arbre de l’app`;
    if (episode.open) return [`  ✓ fenêtre encore ouverte à la fin de la trace : ${sansAncre}`];
    return [
      fermeture(episode, sansAncre),
      episode.restoredAt !== null
        ? `  ✓ la vue est revenue à sa place, index ${episode.restoredAt}`
        : '  ✗ la vue n’est pas revenue — orpheline dans un contrôleur fermé, arbre React troué' +
          (episode.orphaned ? ' : son parent React avait disparu' : ''),
    ];
  });
}

function faute(unmount) {
  if (unmount.restoredAt === null) {
    return (
      `      ✗ ${unmount.wall} la vue n’était pas revenue à sa place au démontage — en Debug ` +
      'l’assertion Fabric plante l’app ici, en Release la fenêtre se vide en silence'
    );
  }
  if (!unmount.survived) {
    return (
      `      ✗ ${unmount.wall} vue remise en place, puis la trace s’arrête sur ce démontage — ` +
      'app tuée, app bloquée ou fichier tiré là : ces trois cas ne se distinguent pas ici'
    );
  }
  return null;
}

// Les deux modes d'échec ne laissent pas la même trace, et c'est pour cela qu'ils se lisent
// séparément :
//
// - **Release** — l'assertion est compilée hors du binaire, `removeFromSuperview` s'exécute, et le
//   démontage s'écrit. Il porte alors sa faute avec lui : la vue n'était pas rentrée.
// - **Debug** — l'assertion précède `removeFromSuperview` (`RCTViewComponentView.mm:184` puis
//   `:202`) et emporte le processus **avant qu'aucune ligne de démontage ne soit écrite**. Sa
//   signature n'est donc pas un démontage mal ordonné : c'est une trace qui s'arrête net, vue
//   encore projetée. Un fichier tiré en cours de course fenêtre ouverte lui ressemble exactement,
//   et rien ici ne les départage — l'oracle de ce bras-là est le crash lui-même, pas ce fichier.
function verdictGarde(report) {
  const unmounts = report.window.flatMap((episode) => episode.unmounts);
  const fautes = unmounts.map(faute).filter(Boolean);

  const lines = unmounts.length
    ? [
        `  ${ok(!fautes.length)} ${unmounts.length} démontage(s) de l’hôte sous fenêtre ouverte → ` +
          `${unmounts.length - fautes.length} survie(s)`,
        ...fautes,
      ]
    : [
        '  ! l’hôte n’a jamais été démonté sous fenêtre ouverte — la garde de démontage n’a pas ' +
          'été exercée',
      ];

  if (!report.closed.ok && report.window.some((episode) => episode.open)) {
    lines.push(
      '  ! la trace s’arrête vue encore projetée — c’est la signature du démontage sans garde en ' +
        'Debug, où l’assertion Fabric emporte le processus avant d’écrire la moindre ligne de ' +
        'démontage. Un fichier tiré fenêtre ouverte lui ressemble : trancher sur le crash, pas ici'
    );
  }

  return lines;
}

function verdictDesarmement(report) {
  if (!report.disarm.length) {
    return ['  ! aucun désarmement dans cette trace — rien ici ne dit qu’il défait l’armement'];
  }

  const sorties = report.disarm.reduce((total, episode) => total + episode.backgrounds, 0);
  const ouvertures = report.disarm.reduce((total, episode) => total + episode.starts, 0);
  const desarmements = `${report.disarm.length} désarmement(s)`;

  if (ouvertures) {
    return [
      `  ✗ ${ouvertures} ouverture(s) après un désarmement — armer est un abonnement permanent, ` +
        'et il n’a pas été défait : la fenêtre reviendra à chaque sortie',
    ];
  }

  // Un désarmement se juge un par un, et non sur la somme des sorties : un seul qui n'a pas été
  // suivi d'un passage en arrière-plan n'a rien mesuré, et les cycles voisins ne répondent pas pour
  // lui. La somme, elle, laisserait un cycle muet passer en vert derrière un cycle exercé.
  const exerces = report.disarm.filter((episode) => episode.backgrounds > 0).length;
  if (exerces < report.disarm.length) {
    return [
      `  ! ${desarmements}, dont ${exerces} suivi(s) d’un passage en arrière-plan — les autres ` +
        'n’ont rien mesuré, et la fermeture de la fenêtre, elle, ne prouve rien',
    ];
  }

  return [`  ✓ ${desarmements}, puis ${sorties} passage(s) en arrière-plan sans aucune ouverture`];
}

function verdictEtat(report) {
  const { published, read, stale, coalesced } = report.state;

  if (!published.length) {
    return ['  ! l’état n’a jamais été publié — l’observable n’a pas été exercé'];
  }
  if (!read.length) {
    return [
      '  ! l’app n’a pas marqué l’état qu’elle lit — rien ici ne dit qu’il est arrivé jusqu’à ' +
        'son arbre React',
    ];
  }

  const etat = (publication) => `poss=${publication.poss}/act=${publication.act}`;

  if (stale.length) {
    return [
      `  ✗ ${published.length} publication(s) de l’état, ${stale.length} que l’app n’a jamais ` +
        'lue(s) — l’état lu dans l’arbre React est en retard sur celui d’AVKit',
      ...stale.slice(0, 12).map((publication) => `      ${publication.wall} ${etat(publication)}`),
    ];
  }

  const rattrapees = coalesced.length
    ? `, dont ${coalesced.length} rattrapée(s) par la suivante avant tout rendu`
    : '';

  return [
    `  ✓ état publié ${published.length} fois${rattrapees} et lu jusqu’au bout : ` +
      published.slice(0, 12).map(etat).join(' → '),
  ];
}

function verdictSilences(report) {
  if (!report.silences.length) {
    return ['  ✓ aucun silence : les trois instruments ont écrit sans interruption'];
  }

  return report.silences.flatMap((silence) => {
    const lines = [
      `  ✗ ${silence.fromWall} → ${silence.toWall} (${num(silence.seconds, 0)} s) — ${silence.label}`,
    ];
    const env = silence.environment;
    if (env) {
      lines.push(
        `      au bord : écran ${num(env.bright, 2)} · scène ${env.scene} · ` +
          `données protégées ${env.pdata} · éco d’énergie ${env.lpm} · thermique ${env.therm}`
      );
    }
    return lines;
  });
}

function verdictAncre(report) {
  if (!report.anchor.observed) {
    return ['  ! ancre jamais relevée : aucun hôte monté, ou trace antérieure au relevé d’ancre'];
  }
  if (!report.anchor.changes.length) {
    return ['  ✓ l’ancre n’a pas bougé pendant les courses'];
  }
  return report.anchor.changes.map(
    (change) =>
      `  ✗ ${change.wall} l’ancre a changé pendant une course : ${change.field} ` +
      `${change.from} → ${change.to} — la course a mesuré autre chose que ce qu’elle croyait`
  );
}

function sectionEtapes(report) {
  const lines = ['=== étapes (appuis) ==='];
  if (!report.steps.length) lines.push('  aucun appui — la course n’a pas été pilotée depuis l’app');
  for (const step of report.steps) lines.push(`  ${step.wall}  ${step.n}. ${step.name}`);
  return lines;
}

function sectionRegime(report) {
  const lines = ['=== régime ==='];
  for (const run of report.regimes) {
    if (!run.seconds) {
      lines.push(`  « ${run.label} » — ${run.samples} échantillon(s), trop peu pour un régime`);
      continue;
    }
    lines.push(
      `  « ${run.label} » ${run.samples} échantillons sur ${num(run.seconds, 0)} s\n` +
        `      images     médiane ${num(run.fpsMedian)}/s, min ${num(run.fpsMin)}/s\n` +
        `      CPU        ${num(run.cpuPercent)} % moyen, thermique ${run.thermal}\n` +
        `      principal  latence max ${num(run.lagMaxMs, 0)} ms, ` +
        `relevés UIKit vieillis de ${num(run.readingAgeMax)} s au pire\n` +
        `      mémoire    ${num(run.memoryFrom)} → ${num(run.memoryTo)} MB, ` +
        `pente ${num(run.memorySlopePerMinute, 2)} MB/min`
    );
  }
  return lines;
}

// Le verdict d'abord, les chiffres ensuite : chaque bloc est indépendant des autres et rend ses
// lignes, pour qu'un ticket qui ajoute un verdict n'ait pas à traverser les six déjà là.
function formatReport(report) {
  return [
    ...sectionCourse(report),
    '',
    '=== verdict ===',
    ...verdictIntegrite(report),
    ...verdictInstruments(report),
    ...verdictSousArbre(report),
    ...verdictFenetre(report),
    ...verdictGarde(report),
    ...verdictDesarmement(report),
    ...verdictEtat(report),
    ...verdictSilences(report),
    ...verdictAncre(report),
    '',
    ...sectionEtapes(report),
    '',
    ...sectionRegime(report),
  ].join('\n');
}

module.exports = { analyse, formatReport, parseTrace, SILENCE_SECONDS };

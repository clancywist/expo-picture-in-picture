const { analyse, formatReport, parseTrace } = require('./trace-analysis');

// Le décalage montre/monotone est nul par défaut — un device éveillé.
function buildTrace(events, { wallOffset = 0 } = {}) {
  const base = 50_523; // 14:02:03 en secondes depuis minuit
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
  const events = [{ mono: 0, msg: 'trace/open/pid=1234/app=com.exemple/os=26.5.2' }];
  events.push({ mono: 0.5, msg: 'run/start/nominale' });
  for (let i = 1; i <= seconds; i++) {
    events.push(sample(i, i, ANCHOR));
    events.push({ mono: i + 0.1, msg: `tick/${i}` });
    events.push({ mono: i + 0.2, origin: 'j', msg: `jstick/${i}` });
  }
  events.push({ mono: seconds + 0.5, msg: 'run/end/nominale' });
  return events;
}

describe('parseTrace', () => {
  it('lit numéro de ligne, montre, monotone, origine et message', () => {
    const { events, malformed } = parseTrace(buildTrace([{ mono: 1.25, origin: 'j', msg: 'tap/1/demarrer' }]));

    expect(malformed).toBe(0);
    expect(events).toEqual([
      { seq: 1, wall: '14:02:04.250', mono: 1.25, origin: 'j', msg: 'tap/1/demarrer' },
    ]);
  });

  it('compte les lignes illisibles au lieu de les faire disparaître', () => {
    const { events, malformed } = parseTrace('ceci n’est pas une ligne de trace\n');

    expect(events).toHaveLength(0);
    expect(malformed).toBe(1);
  });
});

describe('intégrité du fichier', () => {
  it('ne signale rien sur une course nominale', () => {
    const report = analyse(buildTrace(healthyRun()));

    expect(report.file.sequenceHoles).toEqual([]);
    expect(report.closed.ok).toBe(true);
    expect(report.silences).toEqual([]);
  });

  it('détecte les lignes perdues par un trou dans les numéros', () => {
    const events = healthyRun(3);
    events.forEach((event, index) => {
      event.seq = index + 1 + (index >= 4 ? 5 : 0);
    });

    expect(analyse(buildTrace(events)).file.sequenceHoles).toEqual([{ after: 4, missing: 5 }]);
  });

  it('dit qu’une trace s’arrête sans marqueur de fin — app tuée, bloquée, ou tirage à chaud', () => {
    const events = healthyRun(5);
    events.pop();

    const report = analyse(buildTrace(events));
    expect(report.closed.ok).toBe(false);
    expect(report.closed.detail).toMatch(/sans marqueur de fin/);
  });
});

describe('vivacité des trois instruments', () => {
  it('compte les numéros sautés séparément des trous de temps', () => {
    const events = healthyRun(6).filter((event) => !/^jstick\/(3|4)$/.test(event.msg));

    const js = analyse(buildTrace(events)).instruments.jstick;
    expect(js.observed).toBe(4);
    expect(js.skipped).toEqual([3, 4]);
  });

  it('classe un silence des trois instruments comme processus suspendu', () => {
    const before = healthyRun(3);
    before.pop();
    const after = [];
    for (let i = 4; i <= 6; i++) {
      const shifted = i + 60;
      after.push(sample(i, shifted, ANCHOR));
      after.push({ mono: shifted + 0.1, msg: `tick/${i}` });
      after.push({ mono: shifted + 0.2, origin: 'j', msg: `jstick/${i}` });
    }
    after.push({ mono: 67, msg: 'run/end/nominale' });

    const [silence] = analyse(buildTrace([...before, ...after])).silences;
    expect(silence.instruments).toEqual(['jstick', 's', 'tick']);
    expect(silence.label).toMatch(/processus suspendu/);
    expect(Math.round(silence.seconds)).toBe(61);
  });

  // La règle de harnais qui a coûté le plus cher : un échantillonneur affamé se tait en laissant
  // une trace d'apparence normale. Deux instruments vivants pendant son silence le démasquent.
  it('démasque un échantillonneur affamé quand les deux autres instruments tiennent', () => {
    const events = healthyRun(10).filter((event) => !/^s\/n=(4|5|6|7)\//.test(event.msg));

    const [silence] = analyse(buildTrace(events)).silences;
    expect(silence.instruments).toEqual(['s']);
    expect(silence.label).toMatch(/INSTRUMENT AFFAMÉ/);
  });

  // Un instrument qui meurt sans jamais revenir ne laisse aucun écart entre deux relevés : sans
  // borner les séries aux deux bouts de la trace, c'est le silence le plus grave qui passe inaperçu.
  it('démasque un instrument qui se tait jusqu’à la fin de la trace', () => {
    const events = healthyRun(20).filter((event) => !/^jstick\/(1[0-9]|20)$/.test(event.msg));

    const [silence] = analyse(buildTrace(events)).silences;
    expect(silence.instruments).toEqual(['jstick']);
    expect(silence.label).toMatch(/thread JS bloqué/);
    expect(Math.round(silence.seconds)).toBe(11);
  });

  it('relève la condition machine au bord d’un silence, pour ne pas s’en remettre au témoignage', () => {
    const before = healthyRun(3);
    before.pop();
    const after = [sample(4, 64, ANCHOR), { mono: 65, msg: 'run/end/nominale' }];

    const [silence] = analyse(buildTrace([...before, ...after])).silences;
    expect(silence.environment).toMatchObject({ therm: 'nominal', batt: 90 });
  });

  it('sépare un thread JS bloqué d’un thread principal bloqué', () => {
    const jsFrozen = healthyRun(10).filter((event) => !/^jstick\/(4|5|6|7)$/.test(event.msg));
    const mainFrozen = healthyRun(10).filter((event) => !/^tick\/(4|5|6|7)$/.test(event.msg));

    expect(analyse(buildTrace(jsFrozen)).silences[0].label).toMatch(/thread JS bloqué/);
    expect(analyse(buildTrace(mainFrozen)).silences[0].label).toMatch(/thread principal bloqué/);
  });
});

describe('vivacité du sous-arbre projeté', () => {
  function withContent(seconds, { children = (i) => i % 4, drop = () => false } = {}) {
    const events = healthyRun(seconds);
    const content = [];
    for (let i = 1; i <= seconds; i++) {
      if (drop(i)) continue;
      content.push({ mono: i + 0.3, origin: 'j', msg: `content/${i}/enfants=${children(i)}` });
    }
    return [...events, ...content].sort((a, b) => a.mono - b.mono);
  }

  it('compte les rendus du contenu et relève l’amplitude de sa structure', () => {
    const { projection } = analyse(buildTrace(withContent(8)));

    expect(projection.observed).toBe(8);
    expect(projection.skipped).toEqual([]);
    expect(projection.childCounts).toEqual([0, 1, 2, 3]);
  });

  it('signale les rendus manquants — le sous-arbre a cessé de ticker sans que rien d’autre se taise', () => {
    const { projection } = analyse(buildTrace(withContent(8, { drop: (i) => i === 4 || i === 5 })));

    expect(projection.skipped).toEqual([4, 5]);
  });

  it('dit qu’une structure figée n’exerce pas le remontage d’enfants', () => {
    const { projection } = analyse(buildTrace(withContent(8, { children: () => 2 })));

    expect(projection.childCounts).toEqual([2]);
    expect(formatReport(analyse(buildTrace(withContent(8, { children: () => 2 }))))).toMatch(
      /structure du sous-arbre n’a pas bougé/
    );
  });

  it('ne conclut rien quand la course n’a pas instrumenté le contenu', () => {
    const report = analyse(buildTrace(healthyRun(5)));

    expect(report.projection.observed).toBe(0);
    expect(formatReport(report)).toMatch(/jamais relevé/);
  });
});

describe('cycle de la fenêtre', () => {
  function projected({ requested = true, stopped = true, restitution = 'pip/restitution/idx=3' } = {}) {
    const life = [{ mono: 2, msg: 'pip/didStart' }, { mono: 2.1, msg: 'pip/projection/idx=3/enfants=2' }];
    if (requested) {
      life.push({ mono: 9, msg: 'pip/restauration/demandee' });
      life.push({ mono: 9.2, msg: 'pip/restauration/repondue' });
    }
    if (stopped) life.push({ mono: 9.3, msg: 'pip/didStop' });
    if (stopped && restitution) life.push({ mono: 9.4, msg: restitution });
    return [...healthyRun(12), ...life].sort((a, b) => a.mono - b.mono);
  }

  it('relève la restitution à l’index d’origine et la durée passée sans ancre', () => {
    const [episode] = analyse(buildTrace(projected())).window;

    expect(episode.restoredAt).toBe(3);
    expect(episode.restoreRequested).toBe(true);
    expect(episode.open).toBe(false);
    expect(episode.seconds).toBeCloseTo(7.2, 1);
  });

  // Le mode d'échec du prototype : la fenêtre s'est fermée, la vue est restée dans le contrôleur
  // fermé pendant 2 min 24 s, et l'arbre React est resté troué tout ce temps sans que rien crie.
  it('signale une vue restée orpheline dans un contrôleur fermé', () => {
    const report = analyse(buildTrace(projected({ restitution: null })));

    expect(report.window[0].restoredAt).toBeNull();
    expect(formatReport(report)).toMatch(/orpheline/);
  });

  it('signale un parent React disparu au lieu de le confondre avec une restitution', () => {
    const report = analyse(buildTrace(projected({ restitution: 'pip/restitution/PARENT-ABSENT' })));

    expect(report.window[0].orphaned).toBe(true);
    expect(formatReport(report)).toMatch(/parent React avait disparu/);
  });

  it('signale une fenêtre fermée sans que l’utilisateur ait demandé à revenir', () => {
    const report = analyse(buildTrace(projected({ requested: false })));

    expect(report.window[0].restoreRequested).toBe(false);
    expect(formatReport(report)).toMatch(/fermée seule/);
  });

  it('compte une fenêtre encore ouverte à la fin de la trace comme tenue jusque-là', () => {
    const [episode] = analyse(buildTrace(projected({ requested: false, stopped: false }))).window;

    expect(episode.open).toBe(true);
    expect(episode.seconds).toBeCloseTo(10.4, 1);
  });

  it('ne conclut rien quand la course n’a jamais projeté', () => {
    const report = analyse(buildTrace(healthyRun(5)));

    expect(report.window).toEqual([]);
    expect(formatReport(report)).toMatch(/aucune projection/);
  });
});

describe('dérive montre / monotone', () => {
  it('lit un device endormi dans l’écart entre les deux horloges', () => {
    const events = healthyRun(5);
    const report = analyse(buildTrace(events, { wallOffset: 120 }));

    expect(Math.round(report.span.drift)).toBe(120);
    expect(report.span.sleptDetail).toMatch(/veille/);
  });

  it('ne crie pas sur une dérive nulle', () => {
    expect(analyse(buildTrace(healthyRun(5))).span.sleptDetail).toBeNull();
  });
});

describe('stabilité de l’ancre', () => {
  it('échoue si la géométrie de l’ancre change pendant une course', () => {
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

  it('ne signale rien quand l’ancre ne bouge pas', () => {
    expect(analyse(buildTrace(healthyRun())).anchor.changes).toEqual([]);
  });
});

describe('étapes de la course', () => {
  it('ne retient comme étapes que les appuis, jamais les marqueurs de données', () => {
    const events = healthyRun(4);
    events.splice(3, 0, { mono: 1.4, origin: 'j', msg: 'tap/1/demarrer' });
    events.splice(8, 0, { mono: 2.6, origin: 'j', msg: 'app/background' });

    expect(analyse(buildTrace(events)).steps).toEqual([
      { wall: '14:02:04.400', mono: 1.4, n: 1, name: 'demarrer' },
    ]);
  });
});

describe('pente mémoire', () => {
  it('rend la pente par course, la mesure exigée avant toute conclusion sur la mémoire', () => {
    const [run] = analyse(buildTrace(healthyRun(120))).regimes;

    expect(run.label).toBe('nominale');
    expect(run.memorySlopePerMinute).toBeCloseTo(0.6, 1);
  });
});

describe('formatReport', () => {
  it('énonce le domaine de validité du canal et le verdict avant les chiffres', () => {
    const text = formatReport(analyse(buildTrace(healthyRun())));

    expect(text).toMatch(/fichier local/);
    expect(text.indexOf('=== verdict ===')).toBeLessThan(text.indexOf('=== régime ==='));
  });
});

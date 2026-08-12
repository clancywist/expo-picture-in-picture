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

describe('garde de démontage', () => {
  // L'ordre exact que la garde existe pour produire : son entrée, la remise en place, puis le
  // démontage Fabric. C'est cet ordre-là qui est l'objet de la mesure, pas la présence des lignes.
  //
  // Ce démontage-ci s'écrit, donc ce fixture est celui d'un build **Release** : en Debug
  // l'assertion précède `removeFromSuperview` et emporte le processus avant la ligne de démontage.
  function unmountUnderWindow({ guard = true, restitution = 'pip/restitution/idx=3', survives = true } = {}) {
    const life = [
      { mono: 2, msg: 'pip/didStart' },
      { mono: 2.1, msg: 'pip/projection/idx=3/enfants=2' },
    ];
    if (guard) life.push({ mono: 6, msg: 'pip/demontage/garde' });
    if (guard && restitution) {
      life.push({ mono: 6.01, msg: 'view/willMove/de=PipProjectionHost/vers=RCTViewComponentView' });
      life.push({ mono: 6.02, msg: restitution });
    }
    life.push({ mono: 6.03, msg: 'view/willMove/de=RCTViewComponentView/vers=nil' });
    // AVKit ne ferme qu'ensuite : la source de l'auto-inline vient de mourir. Sans garde, l'app est
    // déjà partie et ce `didStop` n'arrive jamais.
    if (guard) life.push({ mono: 6.1, msg: 'pip/didStop' });

    const events = [...healthyRun(12), ...life].sort((a, b) => a.mono - b.mono);
    return survives ? events : events.filter((event) => event.mono <= 6.03);
  }

  it('compte une survie quand la vue est rentrée avant le démontage', () => {
    const report = analyse(buildTrace(unmountUnderWindow()));

    expect(report.window[0].unmounts).toEqual([
      expect.objectContaining({ restoredAt: 3, survived: true }),
    ]);
    expect(formatReport(report)).toMatch(/1 démontage\(s\) de l’hôte sous fenêtre ouverte → 1 survie/);
  });

  // Le contre-test, bras Release : l'assertion est compilée hors du binaire, le démontage s'écrit,
  // et il porte sa faute avec lui — la vue n'était pas rentrée. Le dépouillement le lit dans
  // l'ordre des lignes, sans rien attendre de la garde : le verdict tient sur une lib dont elle a
  // été ôtée.
  it('signale la vue non rentrée au démontage, et les deux modes d’échec', () => {
    const report = analyse(buildTrace(unmountUnderWindow({ guard: false })));

    expect(report.window[0].unmounts[0].restoredAt).toBeNull();
    expect(formatReport(report)).toMatch(/Debug.*plante l’app ici, en Release.*silence/);
  });

  // Le contre-test, bras Debug — celui que la suite device tourne. L'assertion emporte le processus
  // avant `removeFromSuperview`, donc **aucune ligne de démontage n'est écrite** : la seule
  // signature qui reste est la trace coupée net, vue encore projetée.
  it('nomme la trace coupée vue encore projetée sans prétendre trancher', () => {
    const events = [
      ...healthyRun(12).filter((event) => !/^run\/end/.test(event.msg) && event.mono <= 6),
      { mono: 2, msg: 'pip/didStart' },
      { mono: 2.1, msg: 'pip/projection/idx=3/enfants=2' },
    ].sort((a, b) => a.mono - b.mono);

    const report = analyse(buildTrace(events));
    expect(report.window[0].unmounts).toEqual([]);
    expect(formatReport(report)).toMatch(
      /signature du démontage sans garde en Debug.*trancher sur le crash, pas ici/s
    );
  });

  // Le parent React disparu pendant la projection laisse la vue dans la fenêtre tout autant qu'une
  // garde absente : c'est la même faute, et elle se lit dans la même ligne.
  it('signale une remise en place qui n’a pas eu lieu, parent React disparu', () => {
    const report = analyse(
      buildTrace(unmountUnderWindow({ restitution: 'pip/restitution/PARENT-ABSENT' }))
    );

    expect(report.window[0].unmounts[0].restoredAt).toBeNull();
    expect(formatReport(report)).toMatch(/la vue n’était pas revenue à sa place au démontage/);
  });

  it('lit une trace qui s’arrête sur le démontage comme la signature du crash', () => {
    const report = analyse(buildTrace(unmountUnderWindow({ survives: false })));

    expect(report.window[0].unmounts[0].survived).toBe(false);
    expect(formatReport(report)).toMatch(/la trace s’arrête sur ce démontage/);
  });

  it('ne conclut rien quand l’hôte n’a jamais été démonté sous fenêtre ouverte', () => {
    const report = analyse(buildTrace(healthyRun(5)));

    expect(report.window).toEqual([]);
    expect(formatReport(report)).toMatch(/la garde de démontage n’a pas été exercée/);
  });

  // Démonter l'hôte ferme la fenêtre sans que personne ait demandé à revenir. Lu comme une
  // fermeture spontanée, ce serait un ✗ attendu à chaque course de la garantie 4 — et un verdict
  // qui crie au loup par construction ne se lit plus.
  it('ne prend pas une fenêtre fermée par le démontage pour une fermeture spontanée', () => {
    const report = analyse(buildTrace(unmountUnderWindow()));

    expect(report.window[0].unmounts).toHaveLength(1);
    expect(formatReport(report)).toMatch(/fermée par le démontage de l’hôte/);
  });

  it('ne prend pas un démontage hors projection pour un exercice de la garantie', () => {
    const events = [
      ...healthyRun(8),
      { mono: 3, msg: 'pip/demontage/garde' },
      { mono: 3.01, msg: 'view/willMove/de=RCTViewComponentView/vers=nil' },
    ].sort((a, b) => a.mono - b.mono);

    expect(formatReport(analyse(buildTrace(events)))).toMatch(/n’a pas été exercée/);
  });
});

// Armer est un abonnement permanent : un seul armement rouvre la fenêtre à chaque passage en
// arrière-plan, et il survit à une fermeture demandée par l'utilisateur. Ce qui se mesure ici n'est
// donc jamais la fermeture d'une fenêtre — c'est ce qui se passe à la sortie **suivante**.
describe('désarmement', () => {
  function disarmed({ reopens = false, background = true, rearm = false } = {}) {
    const life = [
      { mono: 2, msg: 'pip/didStart' },
      { mono: 2.1, msg: 'pip/projection/idx=3/enfants=2' },
      { mono: 5, msg: 'pip/didStop' },
      { mono: 5.1, msg: 'pip/restitution/idx=3' },
      { mono: 6, origin: 'j', msg: 'tap/1/armement/desarme' },
      { mono: 6.1, msg: 'pip/desarme' },
    ];
    if (rearm) life.push({ mono: 7, msg: 'pip/arme/slot=390x72/possible=1' });
    if (reopens) life.push({ mono: 8, msg: 'pip/didStart' });
    if (background) life.push({ mono: 8.2, origin: 'j', msg: 'app/background' });
    return [...healthyRun(12), ...life].sort((a, b) => a.mono - b.mono);
  }

  it('compte une sortie sans ouverture comme un désarmement tenu', () => {
    const report = analyse(buildTrace(disarmed()));

    expect(report.disarm).toEqual([expect.objectContaining({ backgrounds: 1, starts: 0 })]);
    expect(formatReport(report)).toMatch(/1 passage\(s\) en arrière-plan sans aucune ouverture/);
  });

  // Le mode d'échec que ce verdict existe pour attraper : `stopPictureInPicture()` ferme la fenêtre
  // sans rien désarmer, et elle revient à la sortie suivante — indéfiniment, sans que l'utilisateur
  // puisse s'en débarrasser.
  it('signale une fenêtre rouverte après le désarmement', () => {
    const report = analyse(buildTrace(disarmed({ reopens: true })));

    expect(report.disarm[0].starts).toBe(1);
    expect(formatReport(report)).toMatch(/abonnement permanent.*n’a pas été défait/s);
  });

  it('dit qu’un désarmement sans sortie ensuite n’a pas été exercé', () => {
    const report = analyse(buildTrace(disarmed({ background: false })));

    expect(report.disarm[0].backgrounds).toBe(0);
    expect(formatReport(report)).toMatch(/la fermeture de la fenêtre, elle, ne prouve rien/);
  });

  // Une course en enchaîne plusieurs. Jugés sur la somme des sorties, un cycle muet passerait en
  // vert derrière un cycle exercé — et c'est le cycle muet qui aurait dû être refait.
  it('ne laisse pas un cycle exercé répondre pour un cycle qui n’a rien mesuré', () => {
    const report = analyse(
      buildTrace([
        ...disarmed(),
        { mono: 9, msg: 'pip/arme/slot=390x72/possible=1' },
        { mono: 10, msg: 'pip/desarme' },
      ])
    );

    expect(report.disarm).toHaveLength(2);
    expect(formatReport(report)).toMatch(/2 désarmement\(s\), dont 1 suivi\(s\)/);
  });

  // Une course qui réarme pour enchaîner un second cycle rouvrira la fenêtre, et c'est son objet.
  // Sans borner chaque désarmement au réarmement qui le suit, ce verdict crierait au loup.
  it('ne prend pas une ouverture après réarmement pour un désarmement défait', () => {
    const report = analyse(buildTrace(disarmed({ rearm: true, reopens: true })));

    expect(report.disarm[0].starts).toBe(0);
    expect(formatReport(report)).not.toMatch(/n’a pas été défait/);
  });

  // Ce qui borne un désarmement est un armement **en vigueur**, et non toute ligne qui commence par
  // le mot. Un armement refusé — device incapable — n'en est pas un : le prendre pour tel arrêterait
  // la mesure là où il n'y a précisément rien qui puisse rouvrir.
  it('ne prend pas un armement refusé pour un réarmement', () => {
    const report = analyse(
      buildTrace([
        ...disarmed({ reopens: true }),
        { mono: 7, msg: 'pip/arm/NON-SUPPORTE' },
      ])
    );

    expect(report.disarm[0].starts).toBe(1);
    expect(formatReport(report)).toMatch(/n’a pas été défait/);
  });

  it('ne conclut rien quand la course n’a jamais désarmé', () => {
    const report = analyse(buildTrace(healthyRun(5)));

    expect(report.disarm).toEqual([]);
    expect(formatReport(report)).toMatch(/aucun désarmement dans cette trace/);
  });
});

// L'état ne se mesure pas dans une course à lui : chaque course en publie, et ce qui se juge est
// qu'il soit arrivé jusqu'à l'arbre React de l'app — le natif qui change tout seul ne prouve rien.
describe('état observable', () => {
  function withState(published, { read = published } = {}) {
    const lines = [
      ...published.map((flags, index) => ({ mono: 2 + index, msg: `pip/etat/${flags}` })),
      ...read.map((flags, index) => ({
        mono: 2.1 + index,
        origin: 'j',
        msg: `etat/js/${flags}`,
      })),
    ];
    return [...healthyRun(12), ...lines].sort((a, b) => a.mono - b.mono);
  }

  it('confronte chaque publication aux lectures que l’app a marquées', () => {
    const report = analyse(buildTrace(withState(['poss=1/act=0', 'poss=1/act=1'])));

    expect(report.state.stale).toEqual([]);
    expect(formatReport(report)).toMatch(/état publié 2 fois et lu jusqu’au bout/);
  });

  // La chaîne KVO → événement → magasin → hook rompue : le natif suit, l'app reste en arrière. Sans
  // cette confrontation, un état figé côté app ne se distingue pas d'un état qui n'a pas bougé.
  it('signale un dernier état que l’app n’a jamais lu', () => {
    const report = analyse(
      buildTrace(withState(['poss=1/act=0', 'poss=1/act=1'], { read: ['poss=1/act=0'] }))
    );

    expect(report.state.stale).toHaveLength(1);
    expect(formatReport(report)).toMatch(/est en retard sur celui d’AVKit/);
  });

  // React coalesce en un seul rendu deux publications tombées dans le même tick JS : l'app n'a alors
  // rien à marquer pour la première. Un verdict qui crierait au loup là-dessus ne se lirait plus.
  it('ne prend pas une publication rattrapée par la suivante pour un retard', () => {
    const report = analyse(
      buildTrace(
        [
          ...healthyRun(12),
          { mono: 2, msg: 'pip/etat/poss=1/act=0' },
          { mono: 2.05, msg: 'pip/etat/poss=1/act=1' },
          { mono: 2.1, origin: 'j', msg: 'etat/js/poss=1/act=1' },
        ].sort((a, b) => a.mono - b.mono)
      )
    );

    expect(report.state.stale).toEqual([]);
    expect(formatReport(report)).toMatch(/dont 1 rattrapée\(s\) par la suivante/);
  });

  it('ne conclut rien quand la course n’a publié aucun état', () => {
    const report = analyse(buildTrace(healthyRun(5)));

    expect(report.state.published).toEqual([]);
    expect(formatReport(report)).toMatch(/l’observable n’a pas été exercé/);
  });

  it('ne conclut rien quand l’app n’a pas marqué ce qu’elle lit', () => {
    const report = analyse(buildTrace(withState(['poss=1/act=0'], { read: [] })));

    expect(formatReport(report)).toMatch(/rien ici ne dit qu’il est arrivé jusqu’à son arbre React/);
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

  // L'ancre disparaît des relevés dès que l'hôte est démonté — la course de la garantie 4 ne fait
  // que ça. Une disparition n'est pas un déplacement, et la lire comme tel noierait la règle 2 sous
  // dix lignes fausses par cycle.
  it('ne prend pas la disparition de l’ancre pour un déplacement', () => {
    const events = healthyRun(6).map((event) =>
      /^s\/n=(4|5)\//.test(event.msg)
        ? { ...event, msg: event.msg.replace(ANCHOR, '/awin=-1') }
        : event
    );

    expect(analyse(buildTrace(events)).anchor.changes).toEqual([]);
  });

  // Une ancre qui existe encore mais a quitté sa fenêtre reste une violation de la règle 2 : c'est
  // exactement le cas que deux courses du prototype ont mesuré sans le voir.
  it('signale une ancre qui existe encore mais a quitté sa fenêtre', () => {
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

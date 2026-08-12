/**
 * Esquisse d'API — ticket 07. Code jetable, écrit pour être critiqué.
 *
 * On écrit l'API telle qu'on aimerait l'utiliser. Rien ici n'est implémenté.
 */

/* ==========================================================================
 * 1. Ce que le mécanisme impose — ce ne sont pas des choix d'API
 * ========================================================================== */

// a) Une vue native à nous doit exister dans l'arbre React. Le bras H déplace la
//    vue-composant elle-même, et c'est son `layoutSubviews` qui tient le cadrage
//    dans la fenêtre (PipProbeModule.swift:29-34). On ne peut donc pas projeter
//    la ref d'une <View> RN quelconque : `startPictureInPicture(ref)` sur un
//    élément arbitraire est hors d'atteinte. Un composant enveloppant est forcé.
//
// b) Un seul PiP sur tout le système (ticket 03).
//
// c) Le contenu n'est jamais interactif (ticket 01, cité d'Apple).
//
// d) La vue projetée quitte réellement l'arbre UIKit de l'app. Yoga continue de
//    lui calculer une place : l'app garde un trou aux bonnes dimensions.
//
// e) Démonter le composant projeté pendant la projection = le seul chemin non
//    prouvé de la carte (garantie 4, ticket 06).

/* ==========================================================================
 * 2. FORME A — un seul hôte, dont VOUS changez le contenu     [recommandée]
 * ========================================================================== */

// L'app monte UN hôte, une fois, au-dessus de la navigation. Ce qui s'affiche
// dedans est un sous-arbre React ordinaire, que vous changez comme n'importe
// quel état. La lib n'arbitre jamais entre plusieurs candidats : il n'y en a
// qu'un.

function App_FormeA() {
  const [pinned, setPinned] = useState<'timer' | 'map'>('timer');

  return (
    <>
      <PictureInPicture autoEnter style={styles.miniBar}>
        {pinned === 'timer' ? <Timer /> : <RouteMap />}
      </PictureInPicture>

      <NavigationContainer>{/* … */}</NavigationContainer>
    </>
  );
}

// Contrôle manuel : la cible est sans ambiguïté, donc l'API est un singleton.
async function pinNow() {
  await PictureInPicture.start();
}

// Lecture d'état, n'importe où dans l'arbre.
function PinButton() {
  const { isActive, isAvailable } = usePictureInPicture();
  return (
    <Button
      title={isActive ? 'Rendre à l’app' : 'Épingler'}
      disabled={!isAvailable}
      onPress={() => (isActive ? PictureInPicture.stop() : PictureInPicture.start())}
    />
  );
}

// ── Ce que la forme A achète ───────────────────────────────────────────────
// · La règle de conflit (versement 06.2) devient structurellement impossible
//   au lieu d'être arbitrée. Rien à trancher, rien à documenter.
// · Changer le contenu projeté passe par le re-render structurel du sous-arbre,
//   qui est la garantie 2 — DÉJÀ PROUVÉE, 11 démontages sans incident.
// · L'hôte étant monté au-dessus de la navigation, il ne se démonte jamais en
//   cours d'usage : naviguer ne ferme plus la fenêtre. Le « coût assumé, et il
//   est réel » du ticket 06 tombe, et la garantie 4 non prouvée cesse d'être le
//   chemin nominal pour redevenir le cas rare.
//
// ── Ce qu'elle coûte ───────────────────────────────────────────────────────
// · Le contenu projetable doit être hissé à la racine. Une carte qui vit
//   naturellement dans l'écran « carte » doit être remontée, avec son état.

/* ==========================================================================
 * 3. FORME B — plusieurs candidats, la lib arbitre
 * ========================================================================== */

function MapScreen_FormeB() {
  return (
    <PictureInPicture autoEnter priority={10}>
      <RouteMap />
    </PictureInPicture>
  );
}

function WorkoutScreen_FormeB() {
  const ref = useRef<PictureInPictureHandle>(null);
  return (
    <PictureInPicture ref={ref} autoEnter priority={5}>
      <Timer />
    </PictureInPicture>
  );
}

// ── Ce que la forme B coûte ────────────────────────────────────────────────
// · Il faut inventer et documenter une règle de conflit : deux écrans montés
//   se déclarent candidats, un seul PiP existe. Dernier monté ? `priority` ?
//   erreur ? Et que devient le perdant.
// · Le cas naturel de la forme B est le montage DANS un écran — que le contrat
//   06 interdit explicitement, puisque naviguer ailleurs ferme la fenêtre.
//   L'API inviterait donc au geste que la doc doit décourager.
// · Le contrôle manuel exige d'adresser une cible : refs, plus le singleton
//   ne suffit plus.
//
// ── Variante « portail » examinée et écartée ───────────────────────────────
// Déclarer le contenu depuis un écran et le téléporter vers un hôte racine
// (<Pip.Host> + <Pip.Content>) est la réponse React idiomatique. Elle ne
// résout rien ici : un portail ne survit pas au démontage de qui le déclare.
// Le contenu mourrait avec l'écran, exactement comme en forme B.

/* ==========================================================================
 * 4. Points restant ouverts quelle que soit la forme retenue
 * ========================================================================== */

// Q — La source doit-elle être visible en place dans l'app ?
//     « Projeter un élément existant » implique que la source EST une UI de
//     l'app. Si l'utilisateur veut un contenu conçu pour la seule fenêtre PiP,
//     il doit quand même le rendre quelque part dans l'app.
//     Et pendant la projection, l'app garde un trou (1.d) — placeholder ou pas.
type Ouverture_placeholder = {
  placeholder?: React.ReactNode;
};

// Q — Qui pilote la taille de la fenêtre ?
//     `preferredContentSize` du view controller est le seul levier (le VC est un
//     UIViewController nu). Le prototype le fixe en dur à 200×200.
//     C'est l'issue #1673 de react-native-webrtc, toujours contournée.
type Ouverture_taille = {
  aspectRatio?: number;
};

// Q — Quels événements, et que fait-on du bouton « restaurer » ?
//     AVKit expose SIX callbacks. Le prototype n'en implémente que trois.
//     `restoreUserInterfaceForPictureInPictureStop` reçoit un
//     completionHandler(restored: Bool) : c'est iOS qui demande à l'app de
//     revenir au premier plan. Non implémenté, non testé.
type Ouverture_evenements = {
  onStart?: () => void;
  onStop?: () => void;
  onStartFailed?: (error: Error) => void;
  onRestoreRequested?: () => void | Promise<void>;
};

// Q — Le type public des raisons d'indisponibilité (versement 06.3).
//     CORRECTION AU CONTRAT 06 : « démarrage auto désactivé dans les Réglages
//     iOS » y est listé comme condition lisible. Il n'existe AUCUN read public
//     de ce réglage dans AVKit (vérifié par grep sur les en-têtes du SDK 26.5).
//     Il ne peut donc pas figurer dans cette énumération : il se manifeste
//     seulement par un démarrage automatique qui n'arrive pas.
//
//     À l'inverse, un état lisible qu'aucun ticket n'a relevé :
//     `isPictureInPictureSuspended`.
type UnavailabilityReason =
  | 'unsupported-device'  // isPictureInPictureSupported() = false — simulateur inclus
  | 'not-possible'        // isPictureInPicturePossible = false — raison opaque
  | 'suspended';          // isPictureInPictureSuspended = true — jamais instruit

// Q — Nom du package. `expo-pip` est pris sur npm (ticket 03).

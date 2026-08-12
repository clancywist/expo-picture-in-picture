import { AppState } from 'react-native';

import { watchPipState } from './usePictureInPicture';

// **Cette sonde compte, elle ne recadence pas — décision motivée, à ne pas défaire en croyant
// réparer.** Recadencer la boucle sur l'affichage serait la « correction » évidente, et elle
// exigerait de patcher un global de l'app hôte pour tout son code, pas seulement pour le contenu
// projeté. La lib ne possède pas cette intervention. Motif complet en §4.7 de `SPEC.md`.

// Aucun écran ne dépasse 120 Hz, et l'emballement est trois ordres de grandeur plus haut : il n'y a
// rien entre les deux à départager, et ce seuil n'a donc pas à être ajusté finement.
const RUNAWAY_PER_SECOND = 400;

const WINDOW_MS = 1000;

let original: typeof globalThis.requestAnimationFrame | null = null;
let calls = 0;
let since = 0;

/** Une fois par exécution, jamais par épisode : répété à chaque ouverture il ne se lirait plus. */
let warned = false;

function warn(rate: number): void {
  warned = true;
  console.warn(
    `[expo-picture-in-picture] Une boucle requestAnimationFrame tourne à ~${Math.round(rate)} ` +
      'appels/s pendant que l’app est en arrière-plan. En arrière-plan, rAF n’est plus cadencé sur ' +
      'le vsync : il reboucle aussi vite que le thread JS le permet, et brûle la batterie sans rien ' +
      'afficher de plus — la fenêtre, elle, est rendue à 60 images/s quoi qu’il arrive. Le coût est ' +
      'celui de la boucle, pas celui du Picture in Picture. Animer par react-native-reanimated, qui ' +
      'ne passe pas par le thread JS, la supprime.'
  );
}

/** Compté à la *programmation* et non au rappel : une boucle en reprogramme un par tour. */
function countScheduling(): void {
  calls += 1;

  const now = Date.now();
  const elapsed = now - since;
  if (elapsed < WINDOW_MS) return;

  const rate = (calls * 1000) / elapsed;
  calls = 0;
  since = now;

  if (rate <= RUNAWAY_PER_SECOND) return;

  warn(rate);
  uninstall();
}

function install(): void {
  if (original || warned) return;

  // Capturé dans la fermeture, et non relu depuis le module : une boucle déjà lancée garde la
  // référence qu'elle avait au départ et continue d'appeler la sonde après sa dépose. Aller
  // chercher l'original par le module ferait alors trouver `null`, et la boucle mourrait sur une
  // sonde qui n'existe plus — un plantage causé par l'instrument, dans le seul cas qu'il observe.
  const scheduleFrame = globalThis.requestAnimationFrame;
  original = scheduleFrame;
  calls = 0;
  since = Date.now();

  globalThis.requestAnimationFrame = (callback) => {
    countScheduling();
    return scheduleFrame(callback);
  };
}

function uninstall(): void {
  if (!original) return;

  globalThis.requestAnimationFrame = original;
  original = null;
}

/**
 * Ne compte que pendant que la fenêtre est ouverte **et** l'app en arrière-plan : c'est la seule
 * conjonction où la pathologie existe. Au premier plan, rAF est cadencé normalement et compter
 * chacun de ses appels serait payer une sonde pour rien.
 */
export function watchRunawayAnimationFrames(): () => void {
  let projecting = false;
  let backgrounded = AppState.currentState !== 'active';

  const apply = () => (projecting && backgrounded ? install() : uninstall());

  const stopWatchingState = watchPipState((state) => {
    projecting = state.isActive;
    apply();
  });

  const appStateSubscription = AppState.addEventListener('change', (state) => {
    backgrounded = state !== 'active';
    apply();
  });

  return () => {
    stopWatchingState();
    appStateSubscription.remove();
    uninstall();
  };
}

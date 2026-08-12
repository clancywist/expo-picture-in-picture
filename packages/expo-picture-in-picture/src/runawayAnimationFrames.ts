import { AppState } from 'react-native';

import { watchPipState } from './usePictureInPicture';

// **La lib avertit, elle ne neutralise pas — et c'est l'arbitrage du ticket 11.**
//
// En arrière-plan, `requestAnimationFrame` n'est plus cadencé sur le vsync : il reboucle aussi vite
// que le thread JS le permet, ~119 000 tours/s relevés. Ce n'est atteignable *que* parce qu'une
// fenêtre PiP tient le thread JS vivant — sans elle le processus serait gelé — donc c'est bien cette
// lib qui ouvre la trappe, et elle doit quelque chose au développeur qui tombe dedans.
//
// Recadencer la boucle aurait été défendable : rAF promet « un rappel par image affichée », et
// l'arrière-plan rompt cette promesse. Mais il aurait fallu patcher un global de l'app hôte, pour
// tout son code et pas seulement pour le contenu projeté — une intervention que la lib ne possède
// pas. Avertir ne change aucun comportement, et laisse la décision là où elle appartient.
//
// La faiblesse assumée : l'avertissement se lit au retour au premier plan, pas au moment où la
// boucle brûle. C'est le prix de ne pas intervenir.

/**
 * Aucun écran ne dépasse 120 Hz, et l'emballement est trois ordres de grandeur plus haut : entre les
 * deux il n'y a rien à départager, et ce seuil n'a donc pas à être ajusté finement.
 */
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

  if (rate > RUNAWAY_PER_SECOND && !warned) warn(rate);
}

function install(): void {
  if (original) return;

  original = globalThis.requestAnimationFrame;
  calls = 0;
  since = Date.now();

  globalThis.requestAnimationFrame = (callback) => {
    countScheduling();
    return original!(callback);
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

import { AppState, type NativeEventSubscription } from 'react-native';

import ExpoPictureInPictureModule from './ExpoPictureInPictureModule';

// Harnais de trace device — surface de mainteneur, hors du contrat public de la lib. Elle sert à
// prouver les garanties de mécanisme sur device, où aucun test automatisé ne peut aller.
//
// Rien ici ne tourne tant que `enable()` n'a pas été appelé.

let heartbeat: ReturnType<typeof setInterval> | null = null;
let appStateSubscription: NativeEventSubscription | null = null;
let jsTicks = 0;

async function mark(message: string): Promise<void> {
  await ExpoPictureInPictureModule.traceMark(message);
}

/**
 * Ouvre le fichier de trace sur le device et démarre les trois instruments.
 *
 * Le battement JS est un `setInterval`, et c'est **le seul emploi légitime d'un timer JS dans ce
 * harnais** : ici son gel *est* la mesure — il dit que le thread JS s'est tu. Piloter une séquence
 * d'étapes avec le même timer serait l'erreur inverse, puisqu'il gèle avec le processus, dans le
 * cas exact que ces courses instruisent. Les étapes se pilotent par appuis, via {@link tap}.
 *
 * @returns le chemin du fichier de trace sur le device.
 */
async function enable(): Promise<string> {
  const path = await ExpoPictureInPictureModule.traceEnable();

  if (!heartbeat) {
    heartbeat = setInterval(() => {
      jsTicks += 1;
      void mark(`jstick/${jsTicks}`);
    }, 1000);
  }

  if (!appStateSubscription) {
    appStateSubscription = AppState.addEventListener('change', (state) => {
      void mark(`app/${state}`);
    });
  }

  return path;
}

async function disable(): Promise<void> {
  if (heartbeat) {
    clearInterval(heartbeat);
    heartbeat = null;
  }
  appStateSubscription?.remove();
  appStateSubscription = null;
  await ExpoPictureInPictureModule.traceDisable();
}

/** Vide le fichier et remet les compteurs à zéro. À faire avant une course, jamais pendant. */
async function reset(): Promise<void> {
  jsTicks = 0;
  await ExpoPictureInPictureModule.traceReset();
}

/** Marque un appui de l'opérateur. Seuls ces marqueurs comptent comme étapes au dépouillement. */
async function tap(name: string): Promise<void> {
  await ExpoPictureInPictureModule.traceTap(name);
}

async function startRun(label: string): Promise<void> {
  await mark(`run/start/${label}`);
}

async function endRun(label: string): Promise<void> {
  await mark(`run/end/${label}`);
}

export const unstable_trace = {
  enable,
  disable,
  reset,
  mark,
  tap,
  startRun,
  endRun,
  path: () => ExpoPictureInPictureModule.tracePath(),
};

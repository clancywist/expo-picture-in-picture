import { useSyncExternalStore } from 'react';

import ExpoPictureInPictureModule, { type NativePipFlags } from './ExpoPictureInPictureModule';
import { derivePipState } from './pipState';
import type { PipState } from './PictureInPicture.types';

const readers = new Set<() => void>();

let snapshot: PipState | null = null;
let isSupported: boolean | null = null;
let listening = false;

function toState(flags: NativePipFlags): PipState {
  // Une capacité de device, pas une condition passagère : elle se lit une fois.
  isSupported ??= ExpoPictureInPictureModule.isPictureInPictureSupported();
  return derivePipState({ isSupported, ...flags });
}

/**
 * L'instantané n'est remplacé que lorsque l'état a réellement changé, et pas seulement pour
 * épargner un rendu : `useSyncExternalStore` re-rend en boucle tant que deux lectures consécutives
 * ne rendent pas le *même* objet.
 */
function adopt(flags: NativePipFlags): void {
  const next = toState(flags);
  if (
    snapshot &&
    snapshot.isSupported === next.isSupported &&
    snapshot.isPossible === next.isPossible &&
    snapshot.isActive === next.isActive
  ) {
    return;
  }

  snapshot = next;
  for (const wake of [...readers]) wake();
}

function getSnapshot(): PipState {
  snapshot ??= toState(ExpoPictureInPictureModule.getState());
  return snapshot;
}

/**
 * **Un seul abonnement natif pour tout l'arbre, et il ne se défait jamais.** Il tient l'instantané à
 * jour même quand plus personne ne lit, de sorte qu'un lecteur monté plus tard ne reparte pas d'un
 * état périmé : le natif n'émet qu'aux transitions, et une publication manquée ne se rattrape pas.
 */
function subscribe(reader: () => void): () => void {
  readers.add(reader);

  if (!listening) {
    listening = true;
    ExpoPictureInPictureModule.addListener('onStateChange', adopt);
    // L'hôte a pu s'armer entre la première lecture et cet abonnement-ci.
    adopt(ExpoPictureInPictureModule.getState());
  }

  return () => {
    readers.delete(reader);
  };
}

/**
 * Le même état, hors de React. Son seul lecteur est la sonde de dev des boucles d'animation, qui n'a
 * pas d'arbre où vivre : elle partage ainsi l'abonnement natif unique au lieu d'en ouvrir un second.
 */
export function watchPipState(listener: (state: PipState) => void): () => void {
  const stop = subscribe(() => listener(getSnapshot()));
  listener(getSnapshot());
  return stop;
}

/**
 * L'état de la projection, lisible **n'importe où dans l'arbre** — l'hôte n'a pas à en être un
 * ancêtre. Il se met à jour tout seul, par KVO côté natif : **rien n'est sondé**.
 *
 * `unavailabilityReason` ne va jamais au-delà de ce qu'AVKit donne : `unsupported-device` quand le
 * device ne sait pas faire de PiP — c'est le cas du simulateur, où il ne fonctionne pas du tout — et
 * `not-currently-possible` sinon. Le premier ne se répare pas, et l'app peut cacher sa
 * fonctionnalité plutôt que la désactiver.
 *
 * **Réserve sur `isPossible` : il ne suit l'ancre qu'à l'état inactif.** Fenêtre ouverte, il reste
 * vrai alors que l'ancre a disparu — une fenêtre ouverte survit à cette disparition. Le lire comme
 * « l'ancre est projetable » n'est donc valide que fenêtre fermée.
 *
 * **C'est lui qui porte l'échec de l'ancre, parce que rien d'autre ne le porte.** Quand l'hôte ne
 * satisfait pas la contrainte géométrique — un rectangle non nul dans les bounds de sa fenêtre, et
 * non masqué — iOS n'ouvre rien **et ne signale rien** : ni ouverture, ni échec d'ouverture, donc
 * pas d'`onStartFailed`. La condition est relue à chaque ouverture et jamais à l'armement : un
 * armement refusé se rattrape dès que l'ancre revient, et aucun contrôleur n'est à reconstruire.
 *
 * **Une condition reste hors de portée** : le réglage iOS « démarrage automatique du PiP » n'a aucun
 * read public. Désactivé, il ne se manifeste que par une fenêtre qui ne s'ouvre pas — indiscernable
 * d'une ancre disqualifiée.
 */
export function usePictureInPicture(): PipState {
  return useSyncExternalStore(subscribe, getSnapshot);
}

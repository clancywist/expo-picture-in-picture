/**
 * API publique arrêtée — ticket 07, résolution du 5 août 2026.
 *
 * Package : `expo-picture-in-picture` (vérifié libre sur npm ce jour).
 * Les alternatives écartées sont dans la résolution du ticket ; la forme B
 * et la variante portail restent lisibles dans 07-api-esquisse.tsx.
 *
 * Amendé le 11 août 2026 : `isSuspended` retiré (sorti de l'API au ticket 12,
 * sans remplaçant au ticket 15).
 */

import type * as React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

/* ==========================================================================
 * Surface TypeScript
 * ========================================================================== */

export type PipState = {
  /** `isPictureInPictureSupported()` — faux sur simulateur et device non supporté. */
  isSupported: boolean;
  /** `isPictureInPicturePossible` — opaque ; couvre notamment « autre PiP actif ». */
  isPossible: boolean;
  isActive: boolean;
  /** Dérivée des booleans ci-dessus, jamais devinée au-delà de ce qu'AVKit donne.
   *  Le réglage iOS « démarrage auto » n'a aucun read public : il ne peut pas
   *  figurer ici et se manifeste par un auto-start qui n'arrive pas. */
  unavailabilityReason?: 'unsupported-device' | 'not-currently-possible';
};

export type PictureInPictureProps = {
  /** Le sous-arbre projeté. Vivant : le changer pendant la projection est légal
   *  (garantie 2, prouvée). Jamais interactif dans la fenêtre. */
  children: React.ReactNode;
  /** Démarrage automatique au passage en arrière-plan
   *  (`canStartPictureInPictureAutomaticallyFromInline`). Défaut : false. */
  autoEnter?: boolean;
  /** Rendu par-dessus l'emplacement libéré pendant la projection. Défaut : rien
   *  — l'app garde un trou aux dimensions de l'élément. Purement JS. */
  placeholder?: React.ReactNode;
  /** Ratio de la fenêtre PiP. Défaut : dérivé de la taille mesurée de l'élément
   *  dans l'app — même contenu, même forme. */
  aspectRatio?: number;
  style?: StyleProp<ViewStyle>;
  onStart?: () => void;
  onStop?: () => void;
  onStartFailed?: (error: Error) => void;
  /** L'utilisateur a tapé la fenêtre pour revenir à l'app — il n'y a pas de
   *  bouton, la fenêtre entière l'est (ticket 14). La lib répond toujours
   *  `restored = true` à iOS après ce callback (async admis), et la valeur est
   *  sans effet observable sur cette route (ticket 12) — l'app s'en sert pour
   *  naviguer, jamais pour répondre au système. */
  onRestoreRequested?: () => void | Promise<void>;
};

/** L'hôte. Un seul par app, monté au-dessus de la navigation — le démonter
 *  ferme le PiP (contrat 06). En monter deux est une erreur de développeur,
 *  bruyante. C'est un élément visible de l'app : ce qu'on voit en place est
 *  ce qui part dans la fenêtre. */
export declare function PictureInPicture(props: PictureInPictureProps): React.JSX.Element;

/** Armement manuel. Singleton : avec un hôte unique, la cible est sans
 *  ambiguïté. `start()` **arme et ne projette pas** — la fenêtre s'ouvre au
 *  prochain passage en arrière-plan, jamais au premier plan (ticket 14) ;
 *  `stop()` désarme et n'est pas un passe-plat vers `stopPictureInPicture()`,
 *  qui ne fait que fermer la fenêtre en cours (ticket 16). Même mécanisme
 *  natif que `autoEnter`. `start()` rejette sur erreur de développeur (Expo
 *  Go, hôte absent, config plugin manquant) ; les conditions d'environnement
 *  ne rejettent pas et se lisent dans l'état. */
export declare namespace PictureInPicture {
  function start(): Promise<void>;
  function stop(): Promise<void>;
}

/** État courant, lisible n'importe où dans l'arbre. Se met à jour par KVO
 *  côté natif. */
export declare function usePictureInPicture(): PipState;

/* ==========================================================================
 * Usage — le cas canonique : un élément visible, épinglable
 * ========================================================================== */

declare function useState<T>(init: T): [T, (v: T) => void];
declare const MiniPlayer: () => React.JSX.Element;
declare const RouteMap: () => React.JSX.Element;
declare const Text: (p: { children?: React.ReactNode }) => React.JSX.Element;
declare const Button: (p: { title: string; disabled?: boolean; onPress: () => void }) => React.JSX.Element;
declare const Navigation: () => React.JSX.Element;

export function App() {
  const [pinned] = useState<'player' | 'map'>('player');

  return (
    <>
      <PictureInPicture
        autoEnter
        placeholder={<Text>Lecture dans la fenêtre flottante…</Text>}
        style={{ height: 72 }}
        onRestoreRequested={() => {
          /* naviguer vers l'écran pertinent */
        }}
      >
        {pinned === 'player' ? <MiniPlayer /> : <RouteMap />}
      </PictureInPicture>

      <Navigation />
    </>
  );
}

export function PinButton() {
  const { isActive, isSupported, isPossible } = usePictureInPicture();
  return (
    <Button
      title={isActive ? 'Rendre à l’app' : 'Épingler'}
      disabled={!isSupported || (!isPossible && !isActive)}
      onPress={() => (isActive ? PictureInPicture.stop() : PictureInPicture.start())}
    />
  );
}

/* ==========================================================================
 * Hors surface, à dessein
 * ========================================================================== */
// · Pas de willStart/willStop en v1 — rien ne les a réclamés.
// · Pas d'onSuspend/onResume ni de champ de gel — ticket 15 : la suspension au
//   verrouillage est un fait de cycle de vie iOS, détectable en UIKit public,
//   sans usage actionnable identifié. Énoncée en prose dans la spec.
// · Pas de mode headless, de fenêtre invisible ou 1×1 — exclusion de contrat.
// · Pas de règle de conflit entre candidats — un seul hôte, le conflit est
//   structurellement impossible.
// · Aucune promesse sur le contenu (toucher, modales, mise en page) — la lib
//   garantit le mécanisme seul.

import { requireNativeViewManager } from 'expo-modules-core';
import { useEffect, useLayoutEffect, type ComponentType, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import ExpoPictureInPictureModule from './ExpoPictureInPictureModule';
import type { PictureInPictureProps } from './PictureInPicture.types';
import { watchRunawayAnimationFrames } from './runawayAnimationFrames';
import { usePictureInPicture } from './usePictureInPicture';

type NativeEventHandler = (event: { nativeEvent: Record<string, never> }) => void;

type NativeMessageHandler = (event: { nativeEvent: { message: string } }) => void;

type NativeViewProps = Pick<PictureInPictureProps, 'children' | 'style'> & {
  autoEnter: boolean;
  windowAspectRatio?: number;
  onStart: NativeEventHandler;
  onStop: NativeEventHandler;
  onStartFailed: NativeMessageHandler;
  onRestoreRequested: NativeEventHandler;
  onDeveloperError: NativeMessageHandler;
};

/**
 * **Répondre au système n'est jamais à la charge de l'app.** La lib prévient l'app, attend sa
 * réponse — asynchrone admise — puis répond toujours « restauré » à iOS, y compris quand l'app
 * n'écoute pas ou que son callback échoue. Tant qu'iOS n'a pas sa réponse il ne ferme pas la
 * fenêtre, et la vue projetée reste hors de l'arbre React.
 *
 * L'échec du callback de l'app n'est pas avalé pour autant : il ressort une fois le système servi.
 */
async function respondToRestoreRequest(
  request: PictureInPictureProps['onRestoreRequested']
): Promise<void> {
  try {
    await request?.();
  } finally {
    await ExpoPictureInPictureModule.finishRestore();
  }
}

/**
 * **La garde de démontage.** Démonter l'hôte pendant que la fenêtre est projetée laisserait Fabric
 * détruire une vue qui n'est plus chez le parent qu'il lui connaît. Les deux modes d'échec ne se
 * ressemblent pas et c'est ce qui rend cette garde indispensable : en **Debug** l'assertion de
 * `RCTViewComponentView` plante l'app en nommant les deux vues, en **Release** la fenêtre se vide
 * en silence — le bug est alors invisible en production. Le cleanup remet donc la vue en place
 * d'abord, et laisse ensuite le démontage se poursuivre.
 *
 * **`useLayoutEffect`, jamais `useEffect`, et l'`async` suffit** : le cleanup court dans
 * `commitMutationEffects`, *avant* que Fabric n'empile sa transaction de démontage sur la main
 * queue, donc un bloc posté depuis là y arrive encore avant — marge relevée sur device, 5 à 7 ms.
 * Un cleanup passif courrait après le démontage et ne garderait rien.
 *
 * Sans dépendances : elles feraient courir le cleanup au premier changement de prop, c'est-à-dire
 * rendraient la vue à l'app fenêtre encore ouverte.
 */
function useUnmountGuard(): void {
  useLayoutEffect(
    () => () => {
      void ExpoPictureInPictureModule.prepareUnmount();
    },
    []
  );
}

/** La sonde de dev des boucles `rAF` emballées — rien ne s'installe en production. */
function useRunawayAnimationFrameWarning(): void {
  useEffect(() => (__DEV__ ? watchRunawayAnimationFrames() : undefined), []);
}

let mountedHosts = 0;

/**
 * **Un seul hôte par app**, dont l'app change le contenu. En monter deux est une erreur de
 * développeur : les deux armeraient la même projection — il n'y a qu'un mécanisme natif dessous —
 * sur deux ancres différentes, et laquelle part dans la fenêtre ne serait plus une question que la
 * lib puisse trancher. Elle refuse le second plutôt que d'en désigner un.
 *
 * Le compte se tient à l'effet et non au rendu : un rendu peut être jeté puis refait, et compter là
 * ferait crier la lib sur un hôte qui n'a jamais été monté.
 *
 * **La garde est côté JS, et sa limite est là** : le natif, lui, s'ancre au dernier hôte passé en
 * layout, sans rien refuser. Une app qui rattrape cette erreur — une frontière d'erreur React — se
 * retrouve donc avec ses deux hôtes et l'ambiguïté que la règle refuse, sans bruit cette fois.
 */
function useSingleHost(): void {
  useLayoutEffect(() => {
    if (mountedHosts > 0) {
      throw new Error(
        'expo-picture-in-picture : deux hôtes <PictureInPicture> sont montés en même temps, alors ' +
          'qu’il n’y a qu’un seul hôte <PictureInPicture> par app. N’en garder qu’un, monté ' +
          'au-dessus de la navigation, et lui passer pour enfants le contenu à projeter — c’est ce ' +
          'contenu qui change, pas l’hôte.'
      );
    }

    mountedHosts += 1;
    return () => {
      mountedHosts -= 1;
    };
  }, []);
}

/**
 * Les erreurs de développeur que seul le natif voit ne rejettent aucune promesse : le délégué
 * d'AVKit d'où elles sortent n'est sur le chemin d'aucun appel de l'app. Les relancer hors bande est
 * ce qui leur rend le bruit dû à leur famille — LogBox en dev, échec fatal en prod — là où un
 * `console.error` se noierait et où une exception rendue au natif ne serait lue par personne.
 */
function reportDeveloperError(message: string): void {
  setTimeout(() => {
    throw new Error(message);
  });
}

const NativeView: ComponentType<NativeViewProps> =
  requireNativeViewManager<NativeViewProps>('ExpoPictureInPicture');

/**
 * Le remplacement est un composant à part, et ce n'est pas un découpage de confort : l'état de la
 * projection change à chaque ouverture et à chaque fermeture, et le lire depuis l'hôte ferait
 * re-rendre le **sous-arbre projeté** à chacune. Ici, rien n'est lu tant que l'app n'a pas donné de
 * remplacement, et quand elle en donne un, seul lui re-rend.
 */
function Placeholder({ children }: { children: ReactNode }) {
  const { isActive } = usePictureInPicture();

  return isActive ? <View style={StyleSheet.absoluteFill}>{children}</View> : null;
}

/**
 * L'hôte de la projection : ce qu'il enveloppe part vivant dans la fenêtre Picture in Picture.
 *
 * **Armer n'ouvre pas la fenêtre.** `autoEnter` pose un abonnement permanent ; la fenêtre s'ouvre
 * *pendant la transition* vers l'arrière-plan, jamais pendant que l'app est au premier plan. Un
 * armement qui ne « fait rien » à l'écran est le comportement attendu, pas une panne.
 *
 * **Et fermer la fenêtre ne désarme pas** : l'abonnement survit à une fermeture demandée par
 * l'utilisateur, et la fenêtre revient à chaque sortie de l'app. Repasser `autoEnter` à `false`, ou
 * appeler {@link PictureInPicture.stop}, est ce qui le défait pour de bon — la vue revient à sa
 * place, et la sortie suivante n'ouvre plus rien. Désarmer fenêtre fermée est légal et sans effet.
 *
 * **`autoEnter` et {@link PictureInPicture.start} posent la même intention**, tenue une seule fois
 * pour toute l'app : armer par la prop et désarmer par l'appel — ou l'inverse — est légal.
 *
 * **`onStop` ne répond pas du désarmement** : cet événement dit qu'iOS a fermé la fenêtre, alors que
 * désarmer est l'acte de l'app elle-même. Suivre l'état de la projection en comptant les événements
 * laisse donc une app en retard d'un désarmement — cet état se lit, il ne se compte pas.
 *
 * **Un seul hôte par app, dont l'app change le contenu** : en monter un second lève sur-le-champ.
 * L'hôte doit rester monté et occuper un rectangle non nul dans les bounds de sa fenêtre. La
 * condition est géométrique : il peut être d'opacité nulle ou recouvert par un écran opaque. Une
 * fenêtre déjà ouverte, elle, survit à la disparition de son ancre : naviguer ailleurs pendant la
 * projection ne la ferme pas.
 *
 * **`onStartFailed` dit qu'AVKit a tenté d'ouvrir et échoué — et sa limite est entière** : quand
 * c'est l'ancre qui disqualifie, iOS n'ouvre rien **et ne signale rien**, donc il ne se déclenche
 * pas. Sur ce chemin-là, c'est {@link usePictureInPicture} qui porte l'information, et lui seul. Il
 * ne dit rien non plus des conditions d'environnement, qui n'ouvrent pas de fenêtre sans être des
 * échecs : device incapable, autre PiP déjà actif sur le système.
 *
 * **`onRestoreRequested` n'est pas un bouton de la fenêtre — la fenêtre entière est ce bouton.**
 * Il se lit *l'utilisateur a tapé la fenêtre pour revenir dans l'app ; range ton UI*. La vue, elle,
 * revient à sa place quel que soit le chemin de fermeture, sans que l'app ait à s'en occuper.
 *
 * **`placeholder` remplit l'emplacement libéré tant que la fenêtre est ouverte** — l'espace, lui,
 * est réservé de toute façon : le layout est calculé sur l'arbre React, que la vue native ait été
 * déplacée ou non, donc il n'y a de saut de mise en page ni à l'ouverture ni à la fermeture. Le
 * défaut est le trou nu. Ce qui est passé ici **ne part pas dans la fenêtre** : c'est la seule
 * portion de l'hôte qui reste chez l'app pendant la projection.
 *
 * **La fenêtre prend la forme de l'élément tel qu'il apparaît dans l'app** : le ratio est dérivé du
 * slot mesuré, et `aspectRatio` prend le pas dessus quand l'app en impose un. Seule la *forme* est
 * transmise — iOS choisit librement l'échelle, de 145 à 418 px de large sur les relevés — mais il ne
 * clampe pas : une barre plate comme une vignette haute sont accordées, à ~0,5 % près.
 *
 * **Une animation JS pilotée par `requestAnimationFrame` dans le contenu projeté brûle la
 * batterie.** En arrière-plan, rAF n'est plus cadencé sur le vsync : il reboucle aussi vite que le
 * thread JS le permet, pour un affichage qui, lui, reste à 60 images/s. La lib **n'y touche pas** —
 * elle avertit en dev, une fois, quand elle en voit une. Animer par `react-native-reanimated`, qui
 * ne passe pas par le thread JS, supprime la boucle.
 *
 * **Réserve héritée, non résolue** : les enfants gardent les dimensions calculées pour la
 * géométrie d'origine, pas pour celle de la fenêtre. Un hôte de taille fixe est le seul cas testé.
 */
function PictureInPictureHost({
  children,
  style,
  autoEnter,
  aspectRatio,
  placeholder,
  onStart,
  onStop,
  onStartFailed,
  onRestoreRequested,
}: PictureInPictureProps) {
  useSingleHost();
  useUnmountGuard();
  useRunawayAnimationFrameWarning();

  return (
    <View style={style}>
      <NativeView
        autoEnter={autoEnter ?? false}
        windowAspectRatio={aspectRatio}
        onStart={() => onStart?.()}
        onStop={() => onStop?.()}
        onStartFailed={({ nativeEvent }) => onStartFailed?.(new Error(nativeEvent.message))}
        onRestoreRequested={() => respondToRestoreRequest(onRestoreRequested)}
        onDeveloperError={({ nativeEvent }) => reportDeveloperError(nativeEvent.message)}
        style={styles.slot}>
        {children}
      </NativeView>
      {placeholder ? <Placeholder>{placeholder}</Placeholder> : null}
    </View>
  );
}

// `flexGrow` et non `flex` : ce dernier pose une base de 0, et l'hôte dont l'app n'a pas fixé la
// hauteur — il se mesure alors sur son contenu — s'écraserait à rien.
const styles = StyleSheet.create({
  slot: { flexGrow: 1 },
});

/**
 * Arme la projection, plus tard et impérativement — l'hôte étant unique, la cible est sans
 * ambiguïté et il n'y a rien à lui passer.
 *
 * > **`start()` arme, il ne projette pas.** La fenêtre s'ouvre au prochain passage en arrière-plan,
 * > **jamais au premier plan** : un `start()` qui ne fait rien à l'écran a réussi.
 *
 * `autoEnter`, `start()` et `stop()` **désignent le même armement**, parce qu'il n'y a qu'un seul
 * mécanisme natif dessous : armer par l'un et désarmer par l'autre est légal, et armer deux fois de
 * suite est sans effet de bord.
 *
 * **Ce qui rejette et ce qui ne rejette pas** : l'erreur de développeur rejette — armer sans hôte
 * monté. Les conditions d'environnement ne rejettent **jamais** : un device incapable ou une ancre
 * disqualifiée laissent la promesse tenir, et se lisent dans {@link usePictureInPicture}. Un
 * armement qu'elles refusent se rattrape tout seul dès que la condition revient.
 */
async function start(): Promise<void> {
  await ExpoPictureInPictureModule.start();
}

/**
 * Désarme : la sortie suivante n'ouvre plus rien. Désarmer fenêtre fermée est légal et sans effet.
 *
 * **Ce n'est pas « fermer la fenêtre »**, et la distinction est celle qui compte : fermer laisse
 * l'abonnement en place, et la fenêtre revient au prochain passage en arrière-plan. C'est cet appel,
 * et lui seul, qui en débarrasse l'utilisateur qui dépingle.
 */
async function stop(): Promise<void> {
  await ExpoPictureInPictureModule.stop();
}

export const PictureInPicture = Object.assign(PictureInPictureHost, { start, stop });

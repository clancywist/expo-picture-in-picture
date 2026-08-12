# 01 — Squelette du package et app d'exemple sur device

**Parent :** [Écrire la lib `expo-picture-in-picture`](../../issues/01-ecrire-la-lib-expo-picture-in-picture.md) — et [`SPEC.md`](../../../SPEC.md), qui fait autorité.

**Ce qu'il faut construire :** un développeur installe `expo-picture-in-picture`, enveloppe un bout d'UI dans le composant hôte, lance l'app sur son iPhone, et **voit son contenu rendu en place**. Aucune projection PiP à ce stade — l'hôte est une vue qui rend ses enfants inline. C'est le chemin complet installation → composant → pixels à l'écran, sur device réel.

**Bloqué par :** aucun — peut démarrer immédiatement.

**Statut :** ready-for-agent

La surface TypeScript est arrêtée et typecheckée sous `--strict` par le prototype. Elle est déclarée en entier ici ; les tickets suivants la remplissent.

```ts
type PipState = {
  isSupported: boolean;
  isPossible: boolean;
  isActive: boolean;
  unavailabilityReason?: 'unsupported-device' | 'not-currently-possible';
};

type PictureInPictureProps = {
  children: React.ReactNode;
  autoEnter?: boolean;          // défaut : false
  placeholder?: React.ReactNode;
  aspectRatio?: number;         // défaut : dérivé du slot mesuré
  style?: StyleProp<ViewStyle>;
  onStart?: () => void;
  onStop?: () => void;
  onStartFailed?: (error: Error) => void;
  onRestoreRequested?: () => void | Promise<void>;
};

function PictureInPicture(props: PictureInPictureProps): JSX.Element;
namespace PictureInPicture {
  function start(): Promise<void>;   // arme
  function stop(): Promise<void>;    // désarme
}
function usePictureInPicture(): PipState;
```

- [ ] Le package s'appelle `expo-picture-in-picture` et déclare la plateforme Apple uniquement.
- [ ] La vue native de l'hôte est une `ExpoView` — donc *elle-même* la vue-composant Fabric. C'est ce que le bras H déplacera au ticket 03 ; aucun autre choix de classe de vue n'est acceptable.
- [ ] Le composant hôte rend ses enfants en place, avec sa prop de style respectée.
- [ ] Un config plugin est publié, **vide de contenu natif** — point d'ancrage et convention Expo.
- [ ] Aucune clé `Info.plist`, aucun entitlement, aucun background mode n'est ajouté à l'app hôte, et un test le vérifie.
- [ ] L'app d'exemple consomme le package **par son API publique**, jamais par un chemin interne.
- [ ] L'app d'exemple tourne sur device physique via dev client.
- [ ] **Seam B** : la surface publique typecheck sous `tsc --strict`, en CI, et le build casse sur toute régression de forme d'API.
- [ ] **Seam C** : Jest tourne en CI avec le module natif mocké, et porte au moins une assertion réelle.
- [ ] Le README de test note le piège : ajouter un module local ne relance pas `pod install`, l'autolinking ne voit alors jamais le module, **le build réussit** et l'app lève `Cannot find native module` à l'exécution.
- [ ] Plancher déclaré : Expo SDK 57 / RN 0.86 / iOS 16.4. Aucun chemin Paper.

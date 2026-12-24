# Anacode & Attenna

Vos agents de code dans le terminal, avec deux visages :

- **Anacode** (`anacode`) pour coder : les fonctions de [T3 Code](https://github.com/pingdotgg/t3code),
  les commandes et les raccourcis de Claude Code, et le look d'[opencode](https://github.com/anomalyco/opencode).
- **Attenna** (`atn`) pour discuter : un écran calme, une conversation, et une lumière qui bouge
  pendant que l'agent réfléchit.

![Anacode : une question, la réponse de l'agent, puis la commande pour y revenir après avoir quitté](./docs/media/anacode/demo.gif)

> [!IMPORTANT]
> **Projet personnel et non officiel.** Il est dérivé du code source de T3 Code, sans être affilié à
> T3 Tools Inc., Anthropic, opencode ou Nous Research, ni approuvé ou maintenu par eux.

*In English: an unofficial terminal client for a running T3 Code, with a coding face (`anacode`) and a
chat face (`atn`). The app speaks English and French; `/language` switches.*

## Installer

Il faut macOS ou Linux, [Git](https://git-scm.com/downloads), [Node.js](https://nodejs.org), et
l'application [T3 Code](https://t3.codes) avec au moins un compte connecté : Claude, Codex, Cursor,
OpenCode, etc.

```bash
curl -fsSL https://raw.githubusercontent.com/matthieuleconte1/anacode/main/install.sh | bash
```

Puis, avec T3 Code ouvert :

```bash
anacode --pair    # la première fois : relie Anacode et Attenna au T3 Code de cet ordinateur
anacode           # ensuite, depuis le dossier de votre projet
atn               # ou Attenna, depuis n'importe où
```

Le script télécharge Anacode dans `~/.local/share/anacode` et ajoute `anacode` et `atn` à
`~/.local/bin`. Il ne demande pas de mot de passe et ne change pas votre version de Node. Si vous
préférez le lire avant : [`install.sh`](./install.sh).

| Pour                 | Commande                                                 |
| -------------------- | -------------------------------------------------------- |
| Mettre à jour        | automatique, ou `anacode upgrade` tout de suite          |
| Désinstaller         | `bash ~/.local/share/anacode/install.sh --uninstall`     |
| Installer une copie  | `git clone`, puis `./install.sh` dans le dossier obtenu  |

Anacode cherche les nouvelles versions à l'ouverture et les installe au lancement suivant, jamais
pendant que vous l'utilisez. Si une installation échoue, la version précédente est remise. Pour être
seulement prévenu, ou ne rien recevoir : `/config`, puis « Mises à jour ».

Anacode affiche les mêmes projets et conversations que l'application T3 Code. Le fermer n'arrête pas
les agents : en quittant une conversation, le terminal affiche la commande qui la rouvre.

## Lancer

| Commande                          | Effet                                                             |
| --------------------------------- | ----------------------------------------------------------------- |
| `anacode "corrige les tests"`     | Ouvre et envoie ce message                                        |
| `anacode -c`                      | Reprend la dernière conversation de ce dossier                    |
| `anacode -r [mots]`               | Choisit une ancienne conversation                                 |
| `anacode -p "explique ce projet"` | Écrit la réponse et s'arrête. Lit aussi le texte reçu par un `\|` |
| `anacode --model haiku`           | Choisit le modèle                                                 |
| `anacode --permission-mode plan`  | `default`, `acceptEdits`, `plan`, `auto` ou `bypassPermissions`   |
| `anacode --help`                  | Toutes les options                                                |
| `atn`                             | Ouvre Attenna. Accepte les mêmes options                          |

## Attenna

`atn` ouvre la même application avec un autre visage, fait pour discuter et confier des tâches plutôt
que pour coder. Il n'y a pas de projet : chaque conversation a son propre dossier, et les étapes de
l'agent tiennent en une phrase grise à ouvrir d'un clic. Un fichier créé apparaît sous la réponse, et
un clic l'ouvre.

`F2`, `/attenna` et `/anacode` passent de l'un à l'autre et reviennent là où vous en étiez. Attenna ne
liste que les conversations sans projet, Anacode que celles de vos projets.

## Commandes

Tapez `/` dans le message. Les compétences (« skills ») de l'agent apparaissent dans la même liste.

| Commande                     | Effet                                                              |
| ---------------------------- | ------------------------------------------------------------------ |
| `/clear` (`/new`)            | Nouvelle conversation                                              |
| `/close`, `/tabs`            | Fermer l'onglet, afficher ou cacher les onglets                    |
| `/verbose`                   | Montrer toutes les commandes et leur résultat, ou les replier      |
| `/resume`                    | Ouvrir une ancienne conversation                                   |
| `/model`, `/effort`          | Changer de modèle ou de fournisseur, et de niveau de réflexion     |
| `/permissions`               | Choisir ce que l'agent peut faire sans demander                    |
| `/plan`, `/default`          | Préparer un plan avant de modifier, ou travailler normalement      |
| `/side`                      | Poser une question à part, sans interrompre l'agent                |
| `/rewind`                    | Revenir à un message précédent                                     |
| `/fork`                      | Continuer dans une copie de la conversation                        |
| `/diff`, `/copy`, `/rename`  | Voir les changements, copier la réponse, renommer                  |
| `/status`                    | Version, modèle, contexte utilisé et limites                       |
| `/usage`, `/cost`            | Ce qu'il reste sur chaque compte, tokens et prix API               |
| `/open`, `/run`              | Ouvrir le dossier dans une application, lancer une action          |
| `/cd`                        | Choisir le dossier de la nouvelle conversation, comme `/cd ~/site` |
| `/tasks`                     | Voir ce qui tourne en arrière-plan                                 |
| `/worktree`                  | Travailler dans une copie séparée du projet (Git)                  |
| `/git`, `/terminal`          | Enregistrer et envoyer le code, ouvrir un terminal                 |
| `/threads`, `/sidebar`       | Tous les projets et conversations, panneau de côté                 |
| `/machine`                   | Travailler sur un autre ordinateur, avec ses conversations         |
| `/language`                  | Français ou anglais, pour Anacode et Attenna                       |
| `/animation`                 | Lumière d'Attenna : liquide, flou, aurore, encre, reflets, ondes |
| `/update`                    | Chercher et préparer la dernière version                           |
| `/theme`, `/config`, `/help` | Couleurs, réglages et comptes, aide                                |
| `/transparent`               | Fond transparent, avec n'importe quel thème                        |
| `/cursor`                    | Forme du curseur : bloc, trait ou soulignement, fixe ou clignotant |
| `/exit`                      | Quitter                                                            |

## Raccourcis

| Touche                   | Effet                                                              |
| ------------------------ | ------------------------------------------------------------------ |
| `Entrée`                 | Envoyer. Pendant que l'agent travaille, le message attend son tour |
| `Maj+Entrée` ou `Ctrl+J` | Aller à la ligne                                                   |
| `Échap`                  | Interrompre l'agent                                                |
| `Échap` `Échap`          | Effacer le message ; s'il est vide, revenir à un message précédent |
| `Maj+Tab`                | Changer de mode : demander, accepter les modifications, plan, etc. |
| `!`                      | Lancer une commande du terminal                                    |
| `@`                      | Citer un fichier                                                   |
| `↑`                      | Reprendre un ancien message                                        |
| `Ctrl+R`                 | Chercher dans les anciens messages                                 |
| `Ctrl+O`                 | Lire la conversation en détail                                     |
| `Ctrl+G`                 | Écrire le message dans votre éditeur                               |
| `Ctrl+S`                 | Mettre le message de côté, puis le reprendre                       |
| `Alt+P`, `Alt+T`         | Modèle, niveau de réflexion                                        |
| `Ctrl+P`                 | Toutes les commandes                                               |
| `Alt+↓`, `Alt+↑`         | Onglet suivant, précédent                                          |
| `Alt+1` à `Alt+9`        | Aller à un onglet                                                  |
| `Alt+N`, `Alt+W`         | Nouvel onglet, fermer l'onglet (l'agent continue)                  |
| `Alt+Maj+W`              | Rouvrir le dernier onglet fermé                                    |
| `Fin`                    | Aller à la fin de la conversation, comme le bouton `Scroll to end` |
| `Ctrl+V`                 | Joindre l'image copiée                                             |
| `Alt+I`                  | Voir les images de la conversation en grand (ou cliquer dessus)    |
| `Ctrl+B`                 | Projets et conversations                                           |
| `Ctrl+T`                 | Panneau de côté ; `Expand` l'agrandit avec les fichiers modifiés   |
| `Ctrl+C` `Ctrl+C`        | Quitter                                                            |

`?` dans un message vide affiche la liste complète. Sur Mac, les raccourcis `Alt` demandent que la
touche Option serve de touche « Meta » dans les réglages du terminal ; sinon, utilisez `/model` et
`/effort`.

### Écrire le message

| Touche               | Effet                                              |
| -------------------- | -------------------------------------------------- |
| `Cmd+A`              | Tout sélectionner                                  |
| `Cmd+C`, `Cmd+X`     | Copier, couper la sélection (`Ctrl+C` copie aussi) |
| `Cmd+Z`, `Cmd+Maj+Z` | Annuler, rétablir                                  |
| `Maj` + flèches      | Sélectionner                                       |
| `Début`, `Fin`       | Début, fin de la ligne                             |
| `Cmd+Retour arrière` | Effacer jusqu'au début de la ligne                 |

Ghostty garde certaines touches `Cmd` pour lui. Pour les laisser passer, ajoutez à
`~/.config/ghostty/config` :

```ini
keybind = super+a=unbind
keybind = performable:super+c=copy_to_clipboard:mixed
keybind = super+z=unbind
keybind = super+shift+z=unbind
```

`Cmd+A` ne sélectionne alors plus tout le texte du terminal, et `Cmd+Z` ne rouvre plus un onglet de
Ghostty. Terminal.app ne transmet jamais les touches `Cmd`.

## Panneau de côté

`Ctrl+T` l'affiche ou le cache. Chaque ligne se clique :

- **Open in** ouvre le dossier dans le Finder ou un éditeur ; la flèche `▾` permet d'en choisir un
  autre, qui est retenu. Seulement si T3 Code tourne sur cet ordinateur.
- **Actions** lance une action du projet (serveur, tests, etc.) dans un terminal de la conversation.
  Les actions se créent dans T3 Code.
- **Branch**, **Changes** et **Git** changent de branche, montrent les différences et enregistrent.
- **Limits** ouvre l'utilisation de tous les comptes.

## Utilisation

`/usage` montre ce qu'il reste sur chaque compte. Le trait vertical dans la barre indique ce qu'il
resterait à un rythme régulier. `←` et `→` passent aux tokens et au coût, `1` à `4` changent la
période : 24 heures, 7, 30 ou 90 jours. Survolez une barre pour voir le détail du jour.

Le coût est le prix qu'aurait facturé l'API, pas ce que vous payez avec un abonnement. Pour compter,
T3 Code lit l'historique des agents : la première fois, il faut l'autoriser avec `A`.

## Un bord autour de la fenêtre dans Ghostty

Ce bord est la marge du terminal, qu'aucune application ne peut remplir. Dans la configuration de
Ghostty, cette ligne lui donne la couleur de l'application :

```
window-padding-color = extend
```

Rechargez ensuite la configuration, ou rouvrez Ghostty. `/transparent` fait aussi disparaître le bord.

## Images

Les images jointes et celles que l'agent montre depuis le projet s'affichent dans la conversation :
nettes dans Ghostty, kitty et les autres terminaux qui savent dessiner des images, en petits blocs de
couleur ailleurs. Formats : PNG, JPEG, WebP et GIF. Une image venant d'un site web reste un lien, pour
ne rien charger d'Internet à votre insu.

`Ctrl+V` lit l'image copiée sur l'ordinateur où tourne Anacode ; à travers SSH, glissez plutôt le
chemin d'un fichier.

## Travailler sur un autre ordinateur

Anacode montre les conversations d'un ordinateur à la fois. Pour passer à un autre, il faut que T3 Code
y soit ouvert, avec **T3 Connect** ou **Network access** allumé (Settings → Sharing & access).

**Sur le même réseau** : ouvrez `/machine` sur les deux ordinateurs, choisissez l'autre dans la liste,
puis acceptez sur son écran si les deux montrent le même code. Anacode n'utilise le réseau local que
pendant que ce menu est ouvert (port UDP 37733). Le lien échangé est chiffré.

**À distance** : lancez `anacode --share` sur l'autre machine, puis collez le lien dans `/machine`. Il
marche une fois, pendant 5 minutes, et donne accès à la machine : ne le partagez avec personne.

Avec Network access seul, les conversations passent sur le réseau local sans chiffrement ; T3 Connect les
chiffre et marche aussi hors de chez vous. Anacode le choisit quand il est allumé.

La machine reste ensuite dans `/machine`. Les conversations sans projet sont dans Attenna.

Un lien créé dans T3 Code (**Settings → Connections**) marche aussi. Les connexions sont enregistrées
dans `~/.t3-tui`, lisible par vous seul.

## Développer

L'application est dans [`apps/tui`](./apps/tui). Les dossiers de [`packages`](./packages) viennent de
T3 Code, sans leur partie serveur ni leurs tests.

```bash
./install.sh
cd apps/tui
npx -p node@26.4.0 -p pnpm@12.26.0 pnpm run typecheck
npx -p node@26.4.0 -p pnpm@12.26.0 pnpm run test
```

## Origine et licence

Anacode part de [t3tui](https://github.com/StevenMatchett/t3tui) de Steven Matchett, lui-même construit
sur [T3 Code](https://github.com/pingdotgg/t3code) de T3 Tools Inc. L'apparence, les animations et les
thèmes viennent d'opencode, et les couleurs par défaut de
[Hermes Agent](https://github.com/NousResearch/hermes-agent). Tous sont sous licence MIT ; voir [LICENSE](./LICENSE) et
[NOTICE](./NOTICE). Le fonctionnement de Claude Code est imité, sans reprendre son code.

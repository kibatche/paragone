## Intro

`paragone` analyse des fichiers JavaScript/TypeScript, en extrait des morceaux potentiellement vulnérables de code, et analyse ces derniers afin de découvrir la source d'un identifiant et estimer sa contrôlabilité. Il permet également de faire un inventaire des secrets, des utilisations d'outils navigateur tel que le `localStorage` et bien d'autres choses encore.

Exemple, un sink :

```js
t.innerHTML = '<div>' + r + '</div>'
```

Une fois l'analyse terminée, la source :

```js
const r = document.getElementById('name').value
```

C'est un exemple simple. `paragone` peut fonctionner sur des formes plus complexes. `paragone` est pratique sur des bases de code larges, minifiées, avec plusieurs centaines de milliers de lignes de code.

Le scan s'opère en général en moins d'une minute, tout en consommant peu de mémoire.

`paragone` prend en charge trois types de sources de fichiers :

- La base de données de jxscout (legacy), située en général à `~/.jxscout/<slug>/db/db.sql`
- Le fichier jsonl de `katana` lancé avec son option `-jsonl`
- N'importe quel dossier contenant des fichiers JavaScript

## Installer & compiler

### Globalement

```bash
./build.sh
```

Cela installera `paragone` dans `~/.local/bin/paragone` (vérifiez que votre variable d'environnement `PATH` prend bien en compte ce chemin). Si vous le souhaitez, vous pouvez également créer l'image `paragone:latest`.

### Pour développer

Les dépendances :

```bash
bun install && bun link paragone
```

## Environnement

Ce projet utilise une IA de type `System One` pour trier les leads.

Plutôt que de générer du texte, ce type d'IA donne une probabilité, avec un score de confiance, qu'une assertion soit plus probable qu'une autre, selon trois modalités différentes (`noul`, `choice`, `score`).

En l'occurrence, ce projet a été testé avec `jev`, développé par TypeSafe. `paragone` utilise le `choice` pour poser des questions à l'IA.

Plus d'infos [ici](https://docs.typesafe.ai/introduction).

Pour utiliser la partie "juge" de `paragone`, une clé est nécessaire si vous utilisez les modèles de TypesafeAI ou encore Clef de Cloudflare.

Vous pouvez cependant utiliser toute IA qui répond à la spécification TypeSafe API. Ce projet a par exemple été testé avec [strands decider](https://pypi.org/project/strands-decider/).

Exportez la clé suivante (via un fichier d'environnement par exemple) :

```bash
TYPESAFE_API_KEY=…
```

## Aide (`--help`)

```bash
Usage: paragone [options]

Projet :
  -p, --project-path <dir>     Dossier du projet (défaut : dossier courant)
  -n, --project-name <name>    Nom du projet (défaut : nom du dossier)

Analyse :
  -a, --analyze-dir <path...>  Dossier ou fichier JS à scanner. Répétable
  --analyze-jxscout <db...>    Base jxscout (db.sql) dont les JS sont scannés.
                               Répétable
  --analyze-katana <jsonl...>  Sortie JSONL de katana dont les JS sont scannés.
                               Répétable
  -c, --classes <classes...>   Classes de vulnérabilité à envoyer au juge, parmi
                               : CSPT, XSS, CODE_EXEC, OPEN_REDIRECT,
                               WEB_MESSAGE, ALL. Insensible à la casse,
                               répétable ou séparée par des virgules (défaut :
                               toutes)
  --no-scan                    Saute le scan du dossier

Jugement :
  -j, --judge                  Lance le juge pour ce run. Ne supprime aucune
                               donnée pré-existante
  -b, --batch <n>              Nombre de dossier(s) à envoyer au juge,
                               strictement entre 0 et 10 (défaut : 1)

Sortie :
  --jsonl <file>               Écrit la file de triage dans le fichier <file>,
                               au format jsonl.
  --export-select <select>     Leads écrits par --jsonl : all (tous, hors
                               doublons et littéraux), promising (source
                               atteinte ou jugé HIGH/MEDIUM), judged (jugé HIGH,
                               MEDIUM ou IN_DEPTH) (défaut : promising)
                               (choices: "all", "promising", "judged")

Serveur (host, port, cors et public n'ont d'effet qu'avec --serve) :
  -s, --serve                  Lance l'API. Utilisable seul
  -H, --host <ip>              Adresse d'écoute de l'API (défaut : 127.0.0.1)
  -P, --port <n>               Port d'écoute de l'API (défaut : 7331)
  --cors <origins...>          Origine(s) autorisée(s) à appeler l'API depuis un
                               autre site. Répétable ou séparée par des virgules
  --public <dir>               Dossier du frontend servi à la racine de l'API

Général :
  -r, --reset                  ATTENTION, destructif : détruit la base de
                               données et force un scan du corpus
  --noninteractive             Mode non-interactif : --reset et --project-path
                               s'utilisent sans TTY et sans confirmation

Options:
  -h, --help                   display help for command
```

## Démarrage rapide

1. Installez
2. Allez dans un dossier de travail.

3. Optionnel - Clonez le repo `paragone-front`

```bash
git clone git@github.com:kibatche/paragone-front.git
```

Cela vous permettra d'avoir un front qui n'existe pas dans ce projet de base.

4. Lancez `paragone` sur votre dossier :

```bash
paragone --analyze-dir auth.megacorp.com/ --judge --serve --classes all --project-name megacorpAnalysis --public ~/monfront/public
```

Cela lancera une analyse automatique sur tous les fichiers JavaScript du dossier. En ressortiront des leads, sous forme de `cases`, qui seront envoyés à `jev`.

## Accès aux données

Vous pouvez maintenant accéder aux données soit via la base de données directement, soit via le front.

Les sources se combinent et se répètent : un dossier (`-a`), la base d'un `jxscout` (`--analyze-jxscout <db.sql>`), la sortie JSONL d'un `katana` (`--analyze-katana <fichier>`). Une URL vue par deux sources reste un seul fichier.

```bash
paragone --analyze-jxscout ~/jxscout/megacorp/db.sql --analyze-katana crawl.jsonl --judge --serve
```

Chaque fichier est stocké en entier dans la base, compressé, avec sa provenance :

- `url`, `hostname`, `referrer`, `timestamp`, `source`.

L'API, l'éditeur et l'export lisent ce contenu : le fichier d'origine n'est jamais relu après le scan.

Un premier lancement configure le fichier `.paragone/paragone_config.json`, avec les valeurs spécifiées dans les options, ou celles par défaut si certaines ne sont pas spécifiées.

La configuration prend en compte les données dans cet ordre :

Configuration par défaut < Configuration `.paragone/paragone_config.json` < Options de la CLI.

## Qu'est-ce que c'est ?

`paragone` est un programme qui s'insère dans la phase de recon : il repère des formes syntaxiques dangereuses, l'utilisation de fonctions qu'on sait conduire à des vulnérabilités, inventorie les utilisations de fonctions tel que le localStorage, les cookies etc. Il permet de faire de nombreuses choses, que vous pouvez retrouver dans le code dans le dossier `srcs/analyze/ast_analyzers`.

<details>
<summary>Analyseurs</summary>

```bash
./srcs/analyze/ast_analyzers
├── code_exec
│   ├── angular_expression.ts
│   ├── call_sink.ts
│   ├── dynamic_import.ts
│   ├── eval.ts
│   ├── function_constructor.ts
│   ├── import_scripts.ts
│   ├── lodash_template.ts
│   ├── script_element.ts
│   ├── string_timer.ts
│   └── worker.ts
├── cspt
│   ├── cspt_utils.ts
│   ├── http_clients.ts
│   ├── path_attribute_assignment.ts
│   └── url_object_expression.ts
├── detect_sanitization
│   └── sanitize.ts
├── inventory
│   ├── cookie.ts
│   ├── document_domain.ts
│   ├── graphql.ts
│   ├── hostname.ts
│   ├── local_storage.ts
│   ├── robust_path.ts
│   ├── secrets
│   │   ├── regex_match.ts
│   │   ├── regex_pattern.ts
│   │   └── secrets.ts
│   ├── session_storage.ts
│   └── window_name.ts
├── located_node.ts
├── open_redirect
│   ├── location.ts
│   ├── navigation_sink.ts
│   ├── spa_navigation.ts
│   └── window_open.ts
├── sources
│   ├── check_sources.ts
│   ├── cookie.ts
│   ├── document_domain.ts
│   ├── local_storage.ts
│   ├── location.ts
│   ├── referrer.ts
│   ├── session_storage.ts
│   ├── url_search_params.ts
│   └── window_name.ts
├── web_message
│   ├── add_event_listener.ts
│   ├── onhashchange.ts
│   ├── onmessage.ts
│   └── postmessage.ts
└── xss
    ├── angular_bypass.ts
    ├── create_contextual_fragment.ts
    ├── create_object_url.ts
    ├── document_write.ts
    ├── html_property_call.ts
    ├── innerhtml_property.ts
    ├── inner_html.ts
    ├── insert_adjacent_html.ts
    ├── jquery.ts
    ├── outer_html.ts
    ├── parse_from_string.ts
    ├── react_dangerously_set_inner_html.ts
    ├── set_html_unsafe.ts
    ├── srcdoc.ts
    └── unsafe_html_wrapper.ts

10 directories, 59 files
```

</details>

### Remplacer les expressions régulières de la recon par l'analyse de l'AST

On peut voir `paragone` comme une tentative de remplacement de l'analyse par expressions régulières lors des phases de recon sur une cible : en seulement quelques secondes, les fichiers sont parsés et analysés,  et jugés. Le tout passe par l'AST des fichiers, un moyen puissant d'explorer le code de façon programmatique. Même sur plusieurs centaines de fichiers et plusieurs centaines voire millions de lignes de code, le programme reste très rapide et frugal en mémoire vive.

Autre intérêt : parser l'AST permet de récupérer les identifiants, et les teinter, c'est à dire remonter l'arbre qui conduit à son placement dans un sink, trouver sa source si possible, et jauger sa contrôlabilité et donc sa dangerosité. `paragone` n'est ni un SAST, ni un DAST, mais reprend l'idée du SAST appliqué à un but offensif, en étant bien plus léger que ces solutions.

### Un centre de triage des données

On peut voir aussi ce programme comme étant un centre de triage des leads. En effet, des centaines de leads peuvent être écrits et jugés, ce qui rend le tout assez conséquent à traiter.

Le programme propose donc une API OpenAPI qui permet de faire ce que fait la CLI, mais avec la possibilité de placer un jugement humain en plus. Ce n'est pas grand chose, et les jugements de `jev` peuvent suffire.


### LLM friendly

Le travail avec les LLM est maintenant incontournable. C'est peu de dire qu'il s'agit d'une évolution majeure dans nos vies, qu'on aime cela ou non, dès lors qu'on travaille dans l'informatique.

Si ce programme est avant tout pour les humains, il s'efforce de le rendre pratique pour des LLM également, afin qu'ils puissent avoir le même niveau d'information.

Cet aspect est voué à être amélioré, en réfléchissant à l'implémentation d'une API-CLI : faire ce qu'on peut faire avec l'API, mais en CLI, sans HTTP. Plus d'infos dans `## La suite`.


### Automatisation

`paragone` se veut également utilisable dans des processus d'automatisation. La possibilité de prendre en charge un format `katana` ou `jxscout` en entrée, et d'écrire les données créées par `paragone` en jsonl permet d'imaginer des workflows où la brique d'analyse JavaScript se fait de façon transparente et utile pour d'autres outils qui pourraient consommer les sorties de `paragone`.


## Les analyseurs : impacts, inventaires, et détecteur.

Ils sont de plusieurs sortes : les analyseurs avec impact (CSPT, XSS etc.), les analyseurs d'inventaire (`localStorage`, `secrets` etc) et les sources. Un dernier est un détecteur de désinfection simple (DOMPurify...).

Les sources ne sont pas analysées, c'est un résultat. Elles permettent juste de signifier lors d'une teinte que l'identifiant a une source nommée et connue. Idem pour la détection de la désinfection. Cela aide votre jugement, et le scoring de l'IA SystemOne.

Une bonne partie des analyseurs vient de `jxscout`, même s'ils ont été réécrits entièrement, améliorés, et portés sur Babel au lieu de oxc. De nombreux ajouts ont été faits, rendant `paragone` assez complet.


## API avec [Elysia](https://elysiajs.com/patterns/openapi)

`--serve` lance une API HTTP qui sert les données de `.paragone/findings.db` du dossier courant ou du projet choisi : leads, jugements, fichiers scannés, usage du juge.

L'api permet de faire ce qu'on peut faire avec la CLI, mais via HTTP.

### Lancer

Depuis le dossier qui contient `.paragone/` :

```bash
paragone --serve
paragone -a ./example.com --serve --port 8000
paragone --serve --public /votre/vue/public --cors http://localhost:5173
```

Le troisième exemple sert la page factice du dépôt ; remplacer `/votre/vue/public` par le dossier du front.

Vous pouvez trouver un front d'exemple là : https://github.com/kibatche/paragone-front

### Définitions OpenApi

Une fois l'API servie, vous pouvez accéder à `http://IP:PORT/openapi`. Les définitions de toutes les routes seront présentes. Vous pouvez également accéder `/openapi/json` pour la version JSON.

### Exporter la file de triage

`--jsonl <fichier>` écrit une ligne JSON par lead, après le scan et le juge.

`--export-select` choisit les leads écrits :

- `all` : toute la file, inventaire, rejetés et revus compris ;
- `promising` (défaut) : source atteinte (`SOURCE_REACHED`, `MIXED`) ou jugé HIGH ou MEDIUM ;
- `judged` : au moins un jugement HIGH, MEDIUM ou IN_DEPTH. REJECT est exclu.

Aucun mode n'écrit les doublons ni les littéraux.

## La suite

J'aimerais mettre en place plusieurs choses :

- Améliorer le traitement des inventaires afin que, ceux qui le permettent, puissent être teintés également. Cela permettrait de bien suivre par exemple ce qu'il y a dans le stockage local du navigateur, qui peut parfois amener à des dingueries en BB.
- Comme évoqué plus haut, avoir un générateur pour domlogger++. Ce n'est pas un travail simple. Mais pas infaisable non plus.
- Donner la possibilité de servir un fichier modifié afin de détecter pendant la navigation des leads exécutés.
- Filer un "dossier" à un LLM.
- Ajouter une commande "skill".
- Améliorer l'aspect sécuritaire du programme, protection des données et cie. Pour l'instant c'est inexistant.
- Factoriser le code, notamment une fonction de la partie teinte, dans [`set_identifier_value`](https://github.com/kibatche/paragone/blob/fa63f74e74fa5a5118104825e09bea4b17cdff40/srcs/analyze/taint/set_identifier_value.ts#L1349). C'est une fonction très complexe, et même en la relisant, j'ai du mal à comprendre ce que j'ai écrit : ce n'est jamais bon signe. Cette partie là est de base compliquée, mais je pense qu'il y a moyen de la séparer en plusieurs parties plutôt qu'un gros blob comme ça.
- Ecrire un article plus détaillé sur le code et son fonctionnement.
- Mieux attribuer les auteurs.
- Mieux commenter mon code.
- Améliorer les analyseurs, en rajouter d'autres (*in progress*).
- Faire en sorte de systématiser l'ajout d'une analyse : au lieu de programmer un analyseur, juste définir ce qu'on souhaite analyser. Je ne sais pas si c'est possible, c'est juste une idée.
- Teinte inter-module ? Très difficile.


## LLM & cie

Le coeur du projet a été écrit, pensé et structuré par un humain. `paragone` étant à mon avis maintenant assez solide, les ajouts supplémentaires avec peu d'intérêt intellectuel (API, ajout d'analyseurs) sont - en général - écrits par une IA à partir de la spécification propre à ce projet.


## Comment participer

Si vous souhaitez améliorer le programme, n'hésitez pas à faire une pull request.


## Sécurité

`paragone` ne possède pas de mécanisme de sécurité. DIY comme on dit, et surtout, agissez en connaissance de cause.


## Merci

Merci à Francisco Neves pour son énorme travail sur `jxscout`, c'est grâce à lui que j'ai pu explorer de façon aussi approfondie les AST JavaScript.


## Licence

[`MIT`](https://choosealicense.com/licenses/mit/).

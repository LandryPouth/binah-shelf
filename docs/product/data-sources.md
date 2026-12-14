# Sources de données externes

Chaque source de données ou d'images que Binah Shelf lit hors de chez lui, avec sa licence, ce
qu'elle nous oblige à afficher et ses limites d'usage. Règle du projet : sources ouvertes
seulement ; un titre n'est jamais traduit.

## Open Library : couvertures par ISBN (story 15-01)

- **Ce qu'on lit** : la couverture d'une édition, par son ISBN-13 seulement
  (`https://covers.openlibrary.org/b/isbn/<isbn>-L.jpg?default=false`). Jamais de recherche par
  titre.
- **Licence** : Open Library ne revendique aucun droit sur ses données (« no rights claimed »).
  Les couvertures restent sous le droit d'auteur de leurs éditeurs : on les montre en vignette,
  liées à une offre ou à la page d'un livre en vente, **jamais dans une publicité**, une affiche
  ou un visuel de campagne.
- **Attribution** : sous une couverture montrée sur la page d'un livre, « Couverture : Open
  Library » renvoie à l'édition sur openlibrary.org. Pas de mention sur les cartes (trop
  petites) : cette page en tient lieu.
- **Limites d'usage** : chaque requête s'identifie (`User-Agent: BinahShelf/<version>
  (+<contact>)`, contact dans `OPEN_LIBRARY_CONTACT`) ; 15 recherches par minute au plus pour
  le processus (75 par 5 minutes, sous la limite d'Open Library de 100 par 5 minutes et par IP) ;
  plusieurs processus derrière une même IP (Render) peuvent la dépasser : Open Library répond
  alors 403, compris comme « inconnu, réessayez », jamais « aucune couverture » ; chaque vendeur
  a en plus sa propre limite (10 recherches par minute) ; « aucune couverture » est redemandée
  au plus tous les 30 jours. Sans contact configuré, aucune requête ne part.
- **En arrière-plan (story 15-08)** : le vendeur n'attend jamais Open Library (30 à 40 s depuis
  Yaoundé). Une recherche met l'ISBN en file et répond « en cours » ; un travailleur la demande
  (60 s par tentative, une seconde tentative 2 min plus tard, puis « inconnu » jusqu'à la
  prochaine recherche), au plus une fois par ISBN même si plusieurs vendeurs la demandent. Le
  navigateur ne contacte jamais Open Library : l'aperçu passe par notre API.
- **Copiée seulement à la publication (propriétaire, 13/12)** : l'image trouvée attend dans notre
  base (jamais chez Cloudinary) ; elle n'est copiée sur notre Cloudinary et n'entre au catalogue
  (`EditionCover`) qu'une fois un exemplaire de cet ISBN publié avec « Utiliser cette
  couverture ». Ensuite, elle n'est plus jamais redemandée. Une image restée 7 jours sans
  exemplaire publié est effacée (redemandée à la recherche suivante).
- **Retrait** : sur demande d'un éditeur, un admin retire la couverture depuis la page du livre
  (« Retirer cette couverture ») : copie Cloudinary supprimée, l'édition n'est plus jamais
  recherchée, le journal d'audit nomme l'admin.

## Open Library : titres d'une édition dans d'autres langues (story 15-05)

- **Ce qu'on lit** : par l'ISBN-13 d'une édition du catalogue seulement, l'édition
  (`https://openlibrary.org/isbn/<isbn>.json`, qui redirige vers `/books/OL…M.json`), puis les
  éditions de son œuvre (`/works/OL…W/editions.json`, les 50 premières dans l'ordre d'Open
  Library). Jamais de recherche par titre. L'édition trouvée doit être ce livre (son titre est
  celui du livre, sous-titre admis) et d'une seule œuvre ; sinon rien n'est écrit.
- **Ce qu'on écrit** : un titre seulement quand il relie deux éditions précises, chacune avec sa
  clé, une seule langue (autre que celle du livre), un titre publié et un ISBN à elle ; deux
  titres par langue au plus, le plus fréquent d'abord. Le titre
  est copié tel que publié (rogné, 200 caractères au plus), jamais traduit ni recasé ; la clé de
  l'autre édition est gardée comme preuve (`sourceRef`).
- **Licence** : « no rights claimed », comme pour les couvertures.
- **Limites d'usage** : le même budget que les couvertures (15 requêtes par minute pour le
  processus, partagé ; la recherche des titres n'en prend que la moitié, 7) et la même identité
  (`User-Agent`, `OPEN_LIBRARY_CONTACT`) ; chaque requête HTTP en prend une. La recherche tourne
  en tâche de fond (toutes les 2 minutes, 2 éditions au plus, à tour de rôle entre les boutiques,
  sous le verrou des tâches planifiées), jamais pendant la requête d'un vendeur. Une édition
  trouvée n'est plus redemandée ; « aucun titre » est redemandé après 30 jours ; une source
  indisponible (budget épuisé, 403, 429, 5xx, délai, réponse illisible) est retentée au passage
  suivant, puis après 2^(échecs − 1) minutes, un jour au plus.
  Sans contact configuré, aucune requête ne part.

## Open Library : faits d'un livre par ISBN (story 15-07)

- **Ce qu'on lit** : à la saisie d'un ISBN dans le studio, quand le catalogue Binah ne le connaît
  pas, l'édition (`/isbn/<isbn>.json`) et ses auteurs (`/authors/OL…A.json`, 3 au plus), par le
  lecteur Open Library commun. Titre, auteur(s), éditeur, année, pages, langue ; sans titre ni
  auteur, rien n'est retenu. Jamais de recherche par titre, jamais d'autre source (ni ISBNdb, ni
  Google Books, ni Amazon, ni WorldCat).
- **Ce qu'on écrit** : la réponse par ISBN dans un cache à part (`IsbnFacts`) : « trouvé » n'est plus
  redemandé, « inconnu de la source » l'est après 30 jours, une source indisponible n'est pas
  gardée. Le catalogue (édition, œuvre) n'est écrit qu'à la **publication** d'une annonce, avec la
  source gardée sur l'édition (`factsSource`, `factsSourceId`) ; le vendeur suivant obtient alors
  les faits du catalogue, sans appel. Les titres sont copiés tels que publiés, jamais traduits.
- **Licence** : « no rights claimed » (CC0), sans devoir d'attribution ; le studio dit tout de
  même « D'après Open Library ».
- **Limites d'usage** : le budget et l'identité communs ci-dessus ; la recherche se fait pendant la
  requête du vendeur, avec une échéance de 8 s (« Recherche impossible pour l'instant », puis
  « Réessayer »), et 10 recherches par minute et par compte. Depuis certaines connexions, Open
  Library met 30 à 40 s à répondre : la story 15-08 reprend ce délai.

## Wikidata : titres d'une édition dans d'autres langues (story 15-05)

- **Ce qu'on lit** : une requête SPARQL sur `https://query.wikidata.org/sparql` par édition :
  l'élément de l'ISBN-13 (P212, demandé sous chacune de ses coupes à tirets), son œuvre (P629),
  les autres éditions de l'œuvre (P747) avec leur langue (P407, code ISO 639-1 P218) et leur
  titre (P1476), titre de l'édition trouvée compris.
- **Ce qu'on écrit** : comme pour Open Library (ce livre, une seule œuvre), seulement une édition
  avec une seule langue et un seul titre ; l'identifiant de l'élément (QID) est gardé comme preuve.
- **Licence** : CC0, aucune attribution exigée ; créditée ici quand même.
- **Limites d'usage** : une requête par seconde au plus pour le processus, même `User-Agent` que
  pour Open Library ; 429 ou 5xx compris comme « inconnu, réessayez ».
- **Retrait** : un titre retiré par un admin depuis la page du livre (story 15-03) n'est plus
  jamais réécrit, quelle que soit la source.

## À venir

- BnF (`data.bnf.fr`), même port que les titres ci-dessus.
- La source de la story 15-04, quand elle sera choisie.

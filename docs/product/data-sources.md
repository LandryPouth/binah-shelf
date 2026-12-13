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
  a en plus sa propre limite (10 recherches par minute) ; une couverture trouvée est copiée une fois sur notre Cloudinary et n'est plus
  jamais redemandée ; « aucune couverture » est redemandée au plus tous les 30 jours. Sans
  contact configuré, aucune requête ne part.
- **Retrait** : sur demande d'un éditeur, un admin retire la couverture depuis la page du livre
  (« Retirer cette couverture ») : copie Cloudinary supprimée, l'édition n'est plus jamais
  recherchée, le journal d'audit nomme l'admin.

## À venir

- Wikidata, pour relier les titres d'une même œuvre (story 15-03).
- La source de la story 15-04, quand elle sera choisie.

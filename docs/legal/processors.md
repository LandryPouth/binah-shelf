# Prestataires qui traitent des données

> Qui reçoit quoi, où, et sous quel contrat ; les régions et les contrats sont à compléter par le propriétaire

« À compléter » : pour chaque ligne, noter la région réelle du compte et accepter ou télécharger
l'accord de traitement des données (DPA) du prestataire, avec son lien. Rien n'est supposé ici :
une région n'est écrite que si le déploiement la fixe (`docs/deployment.md`) ou si une décision la
demande. La politique de confidentialité (`/fr/legal/privacy`) reprend cette liste.

| Prestataire | Rôle | Données reçues | Région | DPA (lien et date d'acceptation) |
|---|---|---|---|---|
| Vercel | Héberge le site | Requêtes des visiteurs, journaux | Francfort, fonctions `fra1` | À compléter |
| Render | Héberge l'API | Toutes les requêtes, journaux | Francfort | À compléter |
| Neon | Base de données | Toute la base | Francfort (projet UE) | À compléter |
| Cloudflare (R2) | Sauvegardes chiffrées (story 13-04) | Copies chiffrées de la base | Union européenne (à créer) | À compléter |
| GitHub (Actions) | Exécute la sauvegarde de chaque nuit et son essai de restauration mensuel (story 13-04) | Toute la base, le temps du passage, puis chiffrée | À compléter | À compléter |
| Cloudinary | Photos et couvertures | Photos envoyées | À compléter | À compléter |
| Resend | Emails | Adresse et contenu des emails | À compléter | À compléter |
| Meta (WhatsApp Cloud API) | Messages WhatsApp | Numéro et contenu des messages | À compléter | À compléter |
| Meta (Facebook Login) | Connexion | Demande de connexion, nom et email rendus | À compléter | À compléter |
| Google (OAuth) | Connexion | Demande de connexion, nom et email rendus | À compléter | À compléter |
| MMGate | Paiement Mobile Money (epic 08, pas encore ouvert : aucun envoi aujourd'hui) | Numéro qui paie, montant, référence du paiement ; numéro de versement d'une boutique, envoyé pour lire le nom de son titulaire (08-05) | À compléter | À compléter |
| DeepL | Traduction | Textes des boutiques et résumés de livres | À compléter | À compléter |
| Sentry | Rapports d'erreur | Erreurs techniques expurgées | Union européenne (projet à créer en UE) | À compléter |

Open Library (Internet Archive) reçoit des ISBN demandés par le serveur, avec l'adresse de contact
de l'éditeur (`OPEN_LIBRARY_CONTACT`) : aucune donnée de lecteur ni de boutique.

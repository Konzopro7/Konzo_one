# Plans et documents

## Plan Gratuit

Un nouvel espace choisit Gratuit, Pro ou Premium. Gratuit est actif dès la création du compte et ne demande aucune carte. Il autorise un utilisateur actif et 50 clients. La création directe d'un client et la conversion d'un prospect respectent la même limite. Les relances automatiques et les réponses WhatsApp automatiques sont désactivées.

Le passage d'un abonnement Stripe actif au plan Gratuit passe d'abord par l'annulation dans le portail Stripe et prend effet à la fin de la période payée. L'espace doit alors respecter les limites du plan Gratuit.

## Essai Pro et Premium

L'inscription Pro ou Premium crée l'espace sans accès métier immédiat. Après la double authentification, l'administrateur passe par Stripe Checkout pour enregistrer une carte. Stripe gère ensuite l'essai de 30 jours et le prélèvement mensuel automatique, sauf annulation. Le CRM n'enregistre jamais les coordonnées bancaires. Les événements Stripe signés et la confirmation du Checkout mettent à jour l'état de l'abonnement.

Un essai créé avant cette évolution conserve son état et sa date de fin. Un changement de plan ne réinitialise pas l'essai. Les prix Stripe Live doivent correspondre aux montants affichés par `PLAN_PRICE_PRO_MONTHLY` et `PLAN_PRICE_PREMIUM_MONTHLY`.

Les taxes du CRM sont configurables pour les documents, mais Stripe Tax n'est pas activé automatiquement pour l'abonnement SaaS. Il faut vérifier et configurer séparément la collecte des taxes de l'abonnement avant de la présenter comme active.

## Identité des documents

Dans Paramètres, l'administrateur choisit le logo, la couleur principale, la couleur d'accent et le texte de pied de page. Ces réglages sont propres à l'espace et utilisés dans les devis, factures et bons d'achat PDF. Le modèle existant reste en place. Si la couleur principale est trop claire pour un texte lisible, le PDF utilise la couleur foncée par défaut.

## Référencement et sécurité

Le site public possède un titre, une description, une URL canonique, des métadonnées sociales, un sitemap et un fichier robots. Les pages privées reçoivent une directive `noindex` côté client et sont exclues par `robots.txt`. Le rendu reste une SPA React : l'indexation et l'apparence dans les moteurs de recherche dépendent de leur prise en charge de JavaScript. Toutes les réponses API portent `Cache-Control: no-store`.

## Vérification en deux étapes

L'inscription demande une confirmation du mot de passe. Le choix du code de sécurité se fait après la création du compte, sur l'étape de protection du compte. L'application d'authentification reste le choix par défaut. Le SMS est proposé uniquement quand Twilio Verify est configuré avec `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` et `TWILIO_VERIFY_SERVICE_SID` sur le serveur. Créez un service Verify dans Twilio, puis renseignez ces trois valeurs dans l'environnement de production et redémarrez l'API. Ne placez jamais ces secrets dans le frontend ou le dépôt.

Le numéro doit être au format international E.164. Les codes sont envoyés et vérifiés par Twilio Verify ; le CRM ne stocke ni le code ni les identifiants Twilio en base. L'envoi est limité à trois fois par tentative de connexion, avec 60 secondes entre deux envois. Les cinq essais de code et les codes de secours existants restent en place. Les comptes déjà configurés avec une application conservent cette méthode.

## Cloudflare

Cloudflare Turnstile est prévu pour les formulaires de connexion et d'inscription. Créez un widget Turnstile autorisant `konzocrm.com`, puis configurez `TURNSTILE_SITE_KEY` et `TURNSTILE_SECRET_KEY` dans l'environnement serveur. Les deux valeurs sont nécessaires ; le navigateur ne reçoit que la clé publique. Le serveur valide chaque jeton auprès de Cloudflare et contrôle l'action et le nom d'hôte. Le widget reste désactivé tant que les clés ne sont pas renseignées.

Turnstile fonctionne sans changement des serveurs de noms. Pour activer également le CDN et le pare-feu Cloudflare, il faut importer et vérifier toute la zone DNS actuelle, notamment les MX, SPF, DKIM, DMARC et sous-domaines de messagerie, avant de changer les serveurs de noms chez le registraire. Cette migration DNS n'est pas effectuée par le déploiement du CRM.

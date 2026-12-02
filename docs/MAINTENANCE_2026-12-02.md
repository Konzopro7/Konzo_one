# Audit de maintenance — 2 décembre 2026

## Périmètre vérifié

- Application existante : React 18 et Vite côté client, Express/Node côté API, PostgreSQL, déploiement GitHub Actions vers le VPS.
- Parcours présents : connexion et MFA, espace d'entreprise, clients, prospects et pipeline, devis, factures, paiements et abonnements Stripe, achats, dépenses, stock, équipe, activité, portail client, newsletter et messages WhatsApp.
- Isolation des espaces, refus des essais expirés, signatures Stripe et WhatsApp, validation des documents et droits des lecteurs couverts par les tests existants.
- Service `konzocrm` actif et `https://konzocrm.com/api/health` répond HTTP 200 lors de ce contrôle. Cela ne remplace pas un test utilisateur de chaque parcours.

## Maintenance effectuée

- Dépendances de production corrigées : `body-parser`, `ip-address`, `zod`, `follow-redirects` et `react-router`. Les audits npm de production ne signalent plus de vulnérabilité connue au moment du contrôle.
- Migration de Zod 3 vers Zod 4 : les usages des schémas ont été inspectés et les tests serveur existants passent. La CI avec PostgreSQL reste le contrôle d'intégration avant déploiement.
- Documentation Stripe alignée sur le mode Live du VPS ; aucune clé n'est enregistrée dans le dépôt.
- Script local de configuration du secret de signature Meta WhatsApp : saisie masquée, sauvegarde du fichier serveur, remplacement atomique, contrôle de signature et restauration en cas d'échec. Le script ne connecte pas à lui seul le compte WhatsApp Business.
- Aucun changement d'interface, de modèle, de migration ou de données métier.

## Contrôles et limites

- Tests locaux : 89 tests serveur réussis, 8 tests PostgreSQL ignorés faute de base de test locale ; 49 tests client réussis. Build Vite réussi.
- Les dépendances de développement `nodemon/minimatch` et `Vite/esbuild` ont encore des avis npm. Elles ne sont pas installées dans le service de production ; leur mise à niveau demande une validation dédiée du développement et du build.
- Une transaction Stripe Live complète, l'envoi et la réception SMTP et une restauration de sauvegarde hors VPS restent à vérifier avant de déclarer la commercialisation entièrement prête.
- Les messages simulés dans l'interface ne prouvent pas une connexion Meta. Vérifier le webhook signé, les identifiants du canal et un échange réel avant de présenter WhatsApp comme actif.
- Les grandes listes ne sont pas toutes paginées côté serveur ; tâches, projets et tickets restent des modules à développer selon le cahier des charges.

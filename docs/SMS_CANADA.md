# Messagerie SMS canadienne

La page **Messages** utilise maintenant les SMS Twilio. Les conversations WhatsApp précédentes restent dans les tables et routes historiques ; aucune donnée n'est supprimée. Les nouveaux échanges SMS utilisent le même modèle de conversation, séparé par agence et par canal.

## Mise en service

1. Dans Twilio, disposer d'un numéro canadien compatible SMS entrant et sortant. Vérifier les exigences Twilio applicables à ce numéro et au type d'envoi.
2. Ajouter `TWILIO_ACCOUNT_SID` et `TWILIO_AUTH_TOKEN` dans `/etc/konzocrm/server.env` sur le VPS. Ces valeurs servent aussi à Twilio Verify si ce service est activé. Redémarrer `konzocrm.service` après modification. Ne jamais mettre ces secrets dans le frontend, le dépôt ou le formulaire CRM.
3. Dans la configuration du numéro Twilio, définir **A message comes in** sur `https://konzocrm.com/api/sms/webhook` avec la méthode **HTTP POST**. L'URL doit correspondre exactement à `API_URL` du serveur.
4. Dans **Messages → Connexion du numéro SMS**, saisir le numéro au format `+1XXXXXXXXXX` et activer le canal. Le serveur vérifie que le numéro appartient au compte Twilio et permet les SMS.
5. Envoyer un SMS depuis un autre téléphone canadien au numéro connecté. Le message entrant ouvre une conversation. Un admin ou un commercial peut y répondre depuis le CRM.

Le CRM n'envoie pas de premier SMS à un contact depuis cette page : il répond aux messages reçus. Il n'y a pas de conversation fictive ni d'envoi simulé. Le webhook vérifie la signature Twilio, puis associe le numéro destinataire à une seule agence active. La clé Twilio est globale au serveur ; la gestion de plusieurs agences exige un numéro distinct par agence dans ce compte.

Les SMS peuvent être facturés et filtrés par l'opérateur. Pour des messages commerciaux, obtenir le consentement requis et gérer les désabonnements. Ce module ne constitue pas une certification de conformité juridique.

Documentation officielle : [SMS au Canada](https://www.twilio.com/en-us/guidelines/ca/sms), [webhook Twilio](https://www.twilio.com/docs/messaging/guides/webhook-request).

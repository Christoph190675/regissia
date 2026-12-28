/**
 * Modèle de composant pour Regissia.
 *
 * Un composant apprend à Regissia à dialoguer avec une IA. Complétez ce fichier avec la documentation
 * de cette IA, puis installez-le depuis la page « Connecteurs ». L'IA d'exemple n'existe pas.
 *
 * Votre code s'exécute dans un espace fermé. Il dispose de JavaScript et de trois fonctions, c'est tout :
 *
 * - await http({ method, url, headers, json | text | form | file, saveAs })
 *   Appelle une adresse déclarée dans « hosts ». Rend { status, headers, text, json }.
 *   Écrivez {{cle}} dans un en-tête : Regissia le remplace par la clé, que votre code ne voit jamais.
 *   « form » envoie un formulaire, « file » un fichier joint. Avec « saveAs », la réponse est gardée
 *   comme un fichier de ce nom : { status, headers, file }.
 *   Un refus de l'IA lève une erreur, qui a un « status ». Regissia l'explique si vous ne la traitez pas.
 *
 * - await wait(millisecondes)
 *   Attend, une minute au maximum.
 *
 * - fail(raison)
 *   Arrête tout avec une raison que Regissia sait expliquer : 'invalid_key', 'no_credit', 'rate_limited',
 *   'model_unavailable', 'skill_missing', 'refused' ou 'too_long'.
 */

const API = 'https://api.exemple.test/v1'
const headers = { authorization: 'Bearer {{cle}}' }

export default {
  // Identifiant définitif : minuscules, chiffres et tirets. Le changer crée un autre composant.
  id: 'exemple',
  // Nom de l'IA, puis de la société qui reçoit les données et facture.
  app: 'Exemple',
  company: 'Exemple SA',
  // Facultatif : son icône, une image SVG carrée de 10 000 caractères au maximum.
  icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#2f7d6b"/></svg>',
  // Page où créer une clé d'API.
  keyUrl: 'https://exemple.test/cles',
  // Seuls domaines que ce code peut joindre, 5 au maximum. Un ADMIN les accepte à l'installation.
  hosts: ['api.exemple.test'],
  // Facultatif : une limite à signaler avant chaque lancement.
  notice: 'Exemple ne lit que les fichiers texte.',

  /** Modèles proposés avec la clé du connecteur. */
  async listModels() {
    const { json } = await http({ url: `${API}/modeles`, headers })
    return json.modeles.map(({ code, nom }) => ({ id: code, label: nom }))
  },

  /**
   * Un lancement, 30 minutes au maximum.
   * - model : identifiant choisi dans la liste ci-dessus.
   * - skill : l'assistant. « name » est son nom, « content » ses consignes, au format SKILL.md,
   *   avec toutes ses compétences à la suite.
   * - prompt : la demande de la personne.
   * - files : ses fichiers joints, [{ name, size, ref }]. Passez-les tels quels à http.
   */
  async run({ model, skill, prompt, files }) {
    const joints = []
    for (const file of files) {
      const { json } = await http({ method: 'POST', url: `${API}/fichiers`, headers, form: { fichier: file } })
      joints.push(json.code)
    }

    const travail = { modele: model, consignes: skill.content, demande: prompt, fichiers: joints }
    let { json } = await http({ method: 'POST', url: `${API}/travaux`, headers, json: travail })
    while (json.etat === 'en cours') {
      await wait(2000)
      json = (await http({ url: `${API}/travaux/${json.code}`, headers })).json
    }
    if (json.etat === 'refus') fail('refused')

    const produits = []
    for (const { code, nom } of json.fichiers) {
      const { file } = await http({ url: `${API}/fichiers/${code}`, headers, saveAs: nom })
      produits.push(file)
    }
    return { answer: json.reponse, files: produits }
  },

  // Si l'IA sait conserver un assistant, ajoutez ces deux fonctions. La personne l'enverra alors une
  // fois, et « run » recevra aussi skill.remoteId et skill.remoteVersion.
  //
  // async upload({ skill, remoteId }) {
  //   // remoteId est présent si l'assistant a déjà été envoyé : créez alors une nouvelle version.
  //   return { remoteId: '…', remoteVersion: '…' }
  // },
  // async exists({ remoteId }) {
  //   return true
  // },
}

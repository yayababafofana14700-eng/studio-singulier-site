/* Pousse les URL du sitemap vers IndexNow.
 *
 * Bing n'indexe rien pour ce domaine au 29/11/2026 : « Aucun resultat » sur
 * url:https://www.apexwebstudio.studio/ comme sur "apexwebstudio.studio".
 * Attendre une exploration spontanee peut prendre des semaines sur un site
 * neuf sans liens entrants. IndexNow previent le moteur en une requete.
 *
 * Le protocole est partage : Bing, Yandex, Seznam et Naver recoivent la meme
 * soumission via api.indexnow.org.
 *
 * La cle n'est pas un secret : le protocole exige qu'elle soit lisible a
 * https://www.apexwebstudio.studio/<cle>.txt, c'est ce qui prouve qu'on
 * possede le domaine. Elle a donc sa place dans le depot.
 *
 *   node scripts/indexnow.mjs            toutes les URL du sitemap
 *   node scripts/indexnow.mjs /outils.html /contact.html   seulement celles-la
 */

const HOTE = 'www.apexwebstudio.studio';
const CLE = 'b899d974449977cd14a1b913fcbb1ced';
const RACINE = `https://${HOTE}`;

async function urlsDuSitemap() {
  const r = await fetch(`${RACINE}/sitemap.xml`);
  if (!r.ok) throw new Error(`sitemap : HTTP ${r.status}`);
  const xml = await r.text();
  const u = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
  if (!u.length) throw new Error('sitemap vide : rien a soumettre');
  return u;
}

const args = process.argv.slice(2);
const urlList = args.length
  ? args.map((a) => (a.startsWith('http') ? a : RACINE + (a.startsWith('/') ? a : '/' + a)))
  : await urlsDuSitemap();

/* Verifier la cle avant de soumettre : sans elle, IndexNow repond 403 et on
   ne saurait pas pourquoi. */
const verif = await fetch(`${RACINE}/${CLE}.txt`);
const contenu = verif.ok ? (await verif.text()).trim() : '';
if (contenu !== CLE) {
  console.error(`Cle introuvable ou differente a ${RACINE}/${CLE}.txt (HTTP ${verif.status}).`);
  console.error('Deployez le fichier avant de relancer.');
  process.exit(1);
}

const reponse = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: HOTE, key: CLE, keyLocation: `${RACINE}/${CLE}.txt`, urlList }),
});

/* 200 et 202 valent tous deux acceptation : 202 signifie que la cle est en
   cours de verification cote moteur. */
const corps = await reponse.text().catch(() => '');
console.log(`${urlList.length} URL soumises -> HTTP ${reponse.status}${corps ? ' ' + corps.slice(0, 200) : ''}`);
urlList.forEach((u) => console.log('  ' + u));
process.exit(reponse.status === 200 || reponse.status === 202 ? 0 : 1);

// Service worker ClairDossier — volontairement MINIMAL.
// Il ne met en cache QUE la page « hors connexion » et son icône (ressources publiques).
// Jamais : une réponse d'API, un document, un rendu, une conversation, un lien signé, un retour OAuth ou de paiement.
// Les fichiers versionnés (/assets/*) restent gérés par le cache HTTP du navigateur.
// Désactivation à distance : /pwa.json { "actif": false } (voir src/lib/pwa.ts) ; ce fichier se désinscrit alors.
const CACHE = 'clairdossier-hors-connexion-v1';
const PUBLIC = ['/hors-connexion.html', '/icon-192.png'];
const PRIVE = /^\/(api|oauth|mcp|\.well-known)(\/|$)/;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PUBLIC)));
  // Pas de skipWaiting automatique : la nouvelle version attend l'accord de l'utilisateur (message ci-dessous).
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('clairdossier-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
  // Partage resté en attente depuis plus de 30 minutes : effacé (section « PARTAGE » en fin de fichier).
  e.waitUntil(partagePurger());
});

self.addEventListener('message', (e) => {
  if (e.data === 'ACTIVER') self.skipWaiting();
  if (e.data === 'DESACTIVER') e.waitUntil(caches.keys().then((ks) => Promise.all(ks.map((k) => caches.delete(k)))).then(() => self.registration.unregister()));
});

// Notifications poussées : texte générique envoyé par le serveur (jamais le détail d'un dossier), rien n'est mis en cache.
// Lien : uniquement un chemin interne du site ; tout le reste retombe sur l'espace client.
const lienInterne = (u) => {
  try {
    if (typeof u !== 'string' || !/^\/(?![/\\])/.test(u)) return '/compte';
    const x = new URL(u, self.location.origin);
    return x.origin === self.location.origin ? x.pathname + x.search : '/compte';
  } catch {
    return '/compte';
  }
};

self.addEventListener('push', (e) => {
  let d = {};
  try {
    d = (e.data && e.data.json()) || {};
  } catch {
    /* message illisible : texte générique ci-dessous */
  }
  e.waitUntil(
    self.registration.showNotification('ClairDossier', {
      body: typeof d.body === 'string' ? d.body.slice(0, 120) : 'Du nouveau dans votre espace.',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: typeof d.tag === 'string' ? d.tag.slice(0, 64) : undefined,
      data: { url: lienInterne(d.url) },
    }),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = self.location.origin + lienInterne(e.notification.data && e.notification.data.url);
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((fenetres) => {
      const f = fenetres.find((c) => new URL(c.url).origin === self.location.origin);
      // Fenêtre déjà ouverte : mise au premier plan puis ouverture du lien ; sinon nouvelle fenêtre.
      if (!f) return self.clients.openWindow(url);
      return f.focus().then((w) => (w && w.navigate ? w.navigate(url) : self.clients.openWindow(url))).catch(() => self.clients.openWindow(url));
    }),
  );
});

self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET' || r.mode !== 'navigate') return; // tout le reste passe par le réseau, sans intervention
  const u = new URL(r.url);
  if (u.origin !== self.location.origin || PRIVE.test(u.pathname)) return;
  // Navigation : toujours le réseau ; seulement en cas d'échec réseau, la page « hors connexion ».
  e.respondWith(fetch(r).catch(() => caches.match('/hors-connexion.html').then((p) => p || Response.error())));
});

// ───────────────────────── PARTAGE VERS L'APPLICATION (début) ─────────────────────────
// Android, application installée : « Partager → ClairDossier » envoie les fichiers en POST
// (multipart) vers /dossier/ajouter (voir « share_target » du manifeste).
// Les fichiers sont gardés dans IndexedDB juste le temps de la navigation : la page
// « Ajouter à un dossier » (src/lib/partage.ts) les lit puis les efface aussitôt.
// Jamais dans le cache hors connexion ; un seul partage à la fois (le nouveau remplace l'ancien).
// Un partage jamais ouvert (connexion abandonnée…) est effacé au bout de 30 minutes : à
// l'activation (écouteur « activate » en tête de fichier) et à chaque navigation. Nombre et taille bornés : n'importe quelle page peut
// envoyer ce POST, le stockage de l'origine ne doit pas pouvoir être rempli ainsi.
const PARTAGE_CHEMIN = '/dossier/ajouter';
const PARTAGE_CHAMP = 'fichiers';
const PARTAGE_BASE = 'clairdossier-partage';
const PARTAGE_MAGASIN = 'en-attente';
const PARTAGE_CLE = 'dernier';
const PARTAGE_VALIDITE_MS = 30 * 60 * 1000;
const PARTAGE_MAX_FICHIERS = 20;
const PARTAGE_MAX_OCTETS_FICHIER = 25 * 1024 * 1024;
const PARTAGE_MAX_OCTETS = 200 * 1024 * 1024;

// Ouvre le magasin, exécute l'action dans UNE transaction en écriture, puis referme.
function partageMagasin(action) {
  return new Promise((resolve, reject) => {
    const ouverture = indexedDB.open(PARTAGE_BASE, 1);
    ouverture.onupgradeneeded = () => ouverture.result.createObjectStore(PARTAGE_MAGASIN);
    ouverture.onerror = () => reject(ouverture.error);
    ouverture.onsuccess = () => {
      const base = ouverture.result;
      const t = base.transaction(PARTAGE_MAGASIN, 'readwrite');
      t.oncomplete = () => {
        base.close();
        resolve();
      };
      t.onerror = t.onabort = () => {
        base.close();
        reject(t.error);
      };
      action(t.objectStore(PARTAGE_MAGASIN));
    };
  });
}

function partageEcrire(valeur) {
  return partageMagasin((magasin) => {
    magasin.clear();
    magasin.add(valeur, PARTAGE_CLE);
  });
}

// Efface un partage périmé, futur ou mal formé. Jamais bloquant : une erreur est sans conséquence.
function partagePurger() {
  return partageMagasin((magasin) => {
    const lecture = magasin.get(PARTAGE_CLE);
    lecture.onsuccess = () => {
      const v = lecture.result;
      if (v === undefined) return;
      const age = v && typeof v.le === 'number' ? Date.now() - v.le : Infinity;
      if (age > PARTAGE_VALIDITE_MS || age < -60000) magasin.delete(PARTAGE_CLE);
    };
  }).catch(() => undefined);
}

// Fichiers gardés (non vides, 25 Mo au plus chacun, 20 fichiers et 200 Mo au plus) et nombre d'écartés.
function partageRetenir(recus) {
  const fichiers = [];
  let octets = 0;
  let ecartes = 0;
  for (const f of recus) {
    if (!(f instanceof File) || f.size <= 0) continue;
    if (fichiers.length >= PARTAGE_MAX_FICHIERS || f.size > PARTAGE_MAX_OCTETS_FICHIER || octets + f.size > PARTAGE_MAX_OCTETS) {
      ecartes++;
      continue;
    }
    octets += f.size;
    fichiers.push(f);
  }
  return { fichiers, ecartes };
}

async function partageRecevoir(requete) {
  let recu = 0;
  let ecartes = 0;
  try {
    // Envoi annoncé plus gros que la borne : refusé sans être lu.
    if (Number(requete.headers.get('content-length')) > PARTAGE_MAX_OCTETS + 1024 * 1024) {
      ecartes = 1;
    } else {
      const formulaire = await requete.formData();
      const retenus = partageRetenir(formulaire.getAll(PARTAGE_CHAMP));
      ecartes = retenus.ecartes;
      await partageEcrire({ le: Date.now(), fichiers: retenus.fichiers });
      recu = retenus.fichiers.length;
    }
  } catch (_) {
    // Lecture ou écriture impossible : la page l'expliquera (aucun fichier reçu).
  }
  const suite = ecartes ? `&ecartes=${ecartes}` : '';
  return Response.redirect(new URL(`${PARTAGE_CHEMIN}?partage=${recu}${suite}`, self.location.origin).href, 303);
}

self.addEventListener('fetch', (e) => {
  const r = e.request;
  // Réveil par une navigation : un partage resté en attente plus de 30 minutes est effacé.
  if (r.method === 'GET' && r.mode === 'navigate') e.waitUntil(partagePurger());
  if (r.method !== 'POST') return;
  const u = new URL(r.url);
  if (u.origin !== self.location.origin || u.pathname.replace(/\/+$/, '') !== PARTAGE_CHEMIN) return;
  e.respondWith(partageRecevoir(r));
});
// ───────────────────────── PARTAGE VERS L'APPLICATION (fin) ─────────────────────────

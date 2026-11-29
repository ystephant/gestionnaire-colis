// Partie partagée : la partie est gardée en ligne, tous les appareils la suivent et la modifient.
// Chaque appareil applique ses gestes tout de suite, puis les envoie. Quand deux appareils
// modifient en même temps, les deux changements sont réunis (voir « fusionner »).
import { useCallback, useEffect, useRef, useState } from "react";

export const MESSAGES = {
  config: "Partage non configuré : ajoutez les variables Supabase dans Vercel.",
  sql: "Base non préparée : exécutez le script partage.sql dans Supabase.",
  base: "La base de données a refusé la demande.",
  reseau: "Pas de connexion. Réessayez.",
};

export async function appel(action, donnees, signal) {
  let r;
  try {
    r = await fetch("/api/partie", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...donnees }), signal });
  } catch { throw new Error("reseau"); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || "reseau");
  return j.data;
}

const hasard = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => x.toString(16).padStart(2, "0")).join("");

export async function creerPartage(state, open) {
  const key = hasard(24);
  const code = await appel("create", { key, open, state });
  return { code, key, open, version: 1, base: state };
}

// Texte comparable : la base de données ne garde pas l'ordre des champs
export const texte = (v) => JSON.stringify(v, (_, x) =>
  x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x) ?? "null";

export const cle = (e) => e.u || texte(e);

// Réunit deux listes (historiques) à partir de leur version commune
function listes(base = [], moi = [], eux = [], k, debut = false, max = 500) {
  const avant = new Set(base.map(k)), ici = new Set(moi.map(k)), la = new Set(eux.map(k));
  const gardes = eux.filter((e) => !(avant.has(k(e)) && !ici.has(k(e))));       // retirés chez moi
  const miens = moi.filter((e) => !avant.has(k(e)) && !la.has(k(e)));           // ajoutés chez moi
  return debut ? [...miens, ...gardes].slice(0, max) : [...gardes, ...miens].slice(-max);
}

export function fusionner(base, moi, eux) {
  if (!base) return eux;
  if (moi.id !== base.id) return moi;                  // j'ai commencé ou chargé une autre partie
  if (eux.id !== base.id) return eux;                  // quelqu'un d'autre l'a fait
  const res = {};
  for (const k of new Set([...Object.keys(eux), ...Object.keys(moi)]))
    res[k] = texte(moi[k]) !== texte(base[k]) ? moi[k] : eux[k];

  const parId = (l) => new Map((l || []).map((p) => [p.id, p]));
  const B = parId(base.players), M = parId(moi.players), E = parId(eux.players);
  res.players = [];
  for (const e of eux.players) {
    const m = M.get(e.id), b = B.get(e.id);
    if (!m) { if (!b) res.players.push(e); continue; }                           // retiré chez moi, ou nouveau chez eux
    if (!b) { res.players.push(m); continue; }
    res.players.push({
      ...e,
      name: m.name !== b.name ? m.name : e.name,
      color: texte(m.color) !== texte(b.color) ? m.color : e.color,
      score: e.score + (m.score - b.score),                                      // les points des deux comptent
    });
  }
  for (const m of moi.players) if (!E.has(m.id) && !B.has(m.id)) res.players.push(m);

  res.history = listes(base.history, moi.history, eux.history, cle, false, 300);
  res.wheel = listes(base.wheel, moi.wheel, eux.wheel, (e) => e.id, true, 30);
  res.dice = listes(base.dice, moi.dice, eux.dice, (e) => e.id, true, 50);
  const ids = res.players.map((p) => p.id);
  const ordre = (res.order || []).filter((id) => ids.includes(id));
  res.order = [...ordre, ...ids.filter((id) => !ordre.includes(id))];
  return res;
}

/*
 * session : { code, key?, version?, base? }  (null = pas de partage)
 * ecrire  : cet appareil a le droit de modifier la partie
 * etat    : la partie affichée ;  appliquer(nouvel, ancien) : afficher ce qui vient des autres
 */
export function usePartage({ session, pret, ecrire, etat, appliquer, memoriser }) {
  const [statut, setStatut] = useState({ lien: "", open: false, host: false, recu: false });   // lien : "" | ok | erreur | fini | introuvable | message
  const ref = useRef({});
  ref.current = { ...ref.current, etat, appliquer, memoriser, ecrire };
  const moteur = useRef(null);

  useEffect(() => {
    if (!session || !pret) { setStatut({ lien: "", open: false, host: false, recu: false }); return; }
    let fini = false, envoi = false, minuterie = null, arret = null;
    let base = session.base || null, version = session.base ? session.version || 0 : 0;
    const noter = () => ref.current.memoriser?.(base, version);

    // Ce qui arrive des autres : réuni avec mes gestes pas encore envoyés
    const recevoir = (distant, v) => {
      if (v <= version) return;
      const moi = ref.current.etat;
      const nouvel = ref.current.ecrire && base ? fusionner(base, moi, distant) : distant;
      base = distant; version = v;
      if (texte(nouvel) !== texte(moi)) { ref.current.etat = nouvel; ref.current.appliquer(nouvel, moi); }
      noter();
    };

    const pousser = async () => {
      if (fini || envoi || !base || !ref.current.ecrire) return;
      const e = ref.current.etat;
      if (texte(e) === texte(base)) return;
      envoi = true;
      let encore = true;
      try {
        const r = await appel("push", { code: session.code, key: session.key || "", state: e, version });
        if (fini) return;
        if (r.ok) { if (r.version > version) { base = e; version = r.version; noter(); } }
        else if (r.reason === "conflict") recevoir(r.state, r.version);
        else encore = false;                             // interdit, partie terminée…
      } catch { encore = false; programmer(1500); }
      finally { envoi = false; }
      if (encore) programmer(0);
    };
    const programmer = (ms = 40) => { clearTimeout(minuterie); minuterie = setTimeout(pousser, ms); };

    // Écoute : le serveur répond dès que la partie change
    const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
    const ecouter = async () => {
      while (!fini) {
        if (document.hidden) { await dormir(300); continue; }          // en pause écran éteint
        arret = new AbortController();
        try {
          const d = await appel("get", { code: session.code, key: session.key || "", since: version, wait: version > 0 }, arret.signal);
          if (fini) return;
          if (!d) { setStatut((s) => ({ ...s, lien: s.recu ? "fini" : "introuvable" })); return; }
          if (d.state) recevoir(d.state, d.version);
          setStatut({ lien: "ok", open: d.open, host: d.host, recu: true });
          programmer(0);
        } catch (e) {
          if (fini) return;
          if (arret.signal.aborted) continue;
          setStatut((s) => ({ ...s, lien: e.message === "reseau" ? "erreur" : e.message }));
          await dormir(1500);
        }
      }
    };
    // Au retour sur l'application : on reprend sans attendre la réponse en cours
    const retour = () => { if (!document.hidden) { arret?.abort(); programmer(0); } };
    document.addEventListener("visibilitychange", retour);
    window.addEventListener("online", retour);
    moteur.current = programmer;
    ecouter();
    return () => {
      fini = true; clearTimeout(minuterie); arret?.abort(); moteur.current = null;
      document.removeEventListener("visibilitychange", retour);
      window.removeEventListener("online", retour);
    };
  }, [session, pret]);

  // Chaque geste est envoyé aussitôt
  const signature = texte(etat);
  useEffect(() => { moteur.current?.(); }, [signature]);

  return statut;
}

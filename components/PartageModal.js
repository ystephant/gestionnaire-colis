// Contenu de la popin « Partager la partie » (la feuille elle-même est fournie par la page).
import { useState } from "react";

export default function PartageContenu({ D, partage, statut, publique, invite, onCreer, onArreter, onRejoindre, onMode }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState("");
  const [copie, setCopie] = useState(false);
  const [adresse, setAdresse] = useState(() => {
    if (typeof window === "undefined") return "";
    if (publique) return window.location.origin;
    try { return localStorage.getItem("sgt_adresse_parties") || ""; } catch { return ""; }
  });

  const base = adresse.trim().replace(/\/+$/, "").replace(/^(?!https?:\/\/)(?=.)/, "https://");
  const lien = partage && base ? `${base}/?partie=${partage.code}` : "";

  const bouton = { width:"100%", minHeight:50, borderRadius:12, border:"none", fontWeight:800, fontSize:15, cursor:"pointer" };
  const champ = { width:"100%", padding:"12px 14px", borderRadius:11, border:`1px solid ${D.brd}`, background:"transparent", color:D.txt, fontSize:15, boxSizing:"border-box" };
  const titre = { fontSize:11, fontWeight:700, color:D.txt, opacity:.7, textTransform:"uppercase", letterSpacing:.8, marginBottom:8 };

  const creer = async () => {
    setOccupe(true); setErreur("");
    try { await onCreer(open); } catch (e) { setErreur(e.message); }
    setOccupe(false);
  };
  const changerAdresse = (v) => { setAdresse(v); try { localStorage.setItem("sgt_adresse_parties", v); } catch {} };
  const [mode, setMode] = useState("");           // message après un changement
  const changerMode = async (valeur) => {
    if (valeur === partage.open) return;
    setMode("");
    try { await onMode(valeur); } catch (e) { setMode(e.message); }
  };
  const copier = () => navigator.clipboard?.writeText(lien || partage.code).then(() => { setCopie(true); setTimeout(() => setCopie(false), 1800); });
  const envoyer = () => {
    if (navigator.share) navigator.share({ title:"Partie en cours", text:`Suivez la partie (code ${partage.code})`, url:lien }).catch(() => {});
    else copier();
  };

  if (partage) return (
    <div style={{ display:"flex", flexDirection:"column", gap:12, color:D.txt }}>
      <div style={{ background:"rgba(34,197,94,0.12)", border:"1px solid rgba(34,197,94,0.35)", borderRadius:12, padding:"14px 16px", textAlign:"center" }}>
        <div style={titre}>Code de la partie</div>
        <div data-code className="mono" style={{ fontSize:34, fontWeight:900, letterSpacing:6 }}>{partage.code}</div>
        <div style={{ fontSize:13, fontWeight:700, marginTop:6 }}>{partage.open ? "👥 Tout le monde peut modifier la partie" : invite ? "👑 Seul le chef de partie modifie" : "👑 Vous seul modifiez la partie"}</div>
        {statut === "erreur" && <div style={{ fontSize:12, color:"#ef4444", fontWeight:700, marginTop:6 }}>Connexion perdue, nouvel essai en cours…</div>}
      </div>
      {publique && !invite && (
        <div role="radiogroup" aria-label="Qui peut modifier la partie ?">
          <div style={titre}>Qui peut modifier la partie ?</div>
          <div style={{ display:"flex", gap:8 }}>
            {[[false, "👑 Moi seul"], [true, "👥 Tout le monde"]].map(([valeur, nom]) => (
              <button key={nom} type="button" role="radio" aria-checked={partage.open === valeur} onClick={() => changerMode(valeur)}
                style={{ flex:1, minHeight:48, borderRadius:12, cursor:"pointer", color:D.txt, fontWeight:800, fontSize:13,
                  border:partage.open === valeur ? "2px solid #16a34a" : `1px solid ${D.brd}`, background:partage.open === valeur ? "rgba(34,197,94,0.14)" : "transparent" }}>{nom}</button>
            ))}
          </div>
          {mode && <div role="alert" style={{ fontSize:13, color:"#ef4444", fontWeight:700, marginTop:6 }}>{mode}</div>}
        </div>
      )}
      {!publique && (
        <label style={{ fontSize:12, fontWeight:700 }}>
          Adresse de votre appli de parties
          <input value={adresse} onChange={(e) => changerAdresse(e.target.value)} placeholder="mes-parties.vercel.app" aria-label="Adresse de l’appli de parties" style={{ ...champ, marginTop:6 }}/>
        </label>
      )}
      {lien ? (
        <>
          <div data-lien style={{ fontSize:12, wordBreak:"break-all", opacity:.85 }}>{lien}</div>
          <button onClick={envoyer} style={{ ...bouton, background:"#16a34a", color:"#fff" }}>📤 Envoyer le lien</button>
        </>
      ) : (
        <div style={{ fontSize:12, opacity:.8, lineHeight:1.6 }}>Indiquez cette adresse pour obtenir un lien à envoyer. Sans elle, les invités saisissent le code dans l’appli de parties.</div>
      )}
      <button onClick={copier} style={{ ...bouton, background:"transparent", color:D.txt, border:`1px solid ${D.brd}` }}>{copie ? "✓ Copié" : lien ? "📋 Copier le lien" : "📋 Copier le code"}</button>
      <button onClick={onArreter} style={{ ...bouton, background:"rgba(239,68,68,0.15)", color:"#ef4444" }}>{invite ? "Quitter la partie" : publique ? "🔄 Changer de code (les invités sont déconnectés)" : "Arrêter le partage"}</button>
    </div>
  );

  const choix = (valeur, emoji, nom, detail) => (
    <button type="button" role="radio" aria-checked={open === valeur} onClick={() => setOpen(valeur)}
      style={{ display:"flex", gap:12, alignItems:"center", textAlign:"left", padding:"12px 14px", borderRadius:12, cursor:"pointer", color:D.txt,
        border:open === valeur ? "2px solid #16a34a" : `1px solid ${D.brd}`, background:open === valeur ? "rgba(34,197,94,0.14)" : "transparent" }}>
      <span style={{ fontSize:24 }}>{emoji}</span>
      <span><span style={{ display:"block", fontWeight:800, fontSize:14 }}>{nom}</span><span style={{ display:"block", fontSize:12, opacity:.75 }}>{detail}</span></span>
    </button>
  );

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:10, color:D.txt }}>
      <div style={titre}>Qui peut modifier la partie ?</div>
      <div role="radiogroup" style={{ display:"flex", flexDirection:"column", gap:8 }}>
        {choix(false, "👑", "Chef de partie uniquement", "Les autres suivent la partie en direct")}
        {choix(true, "👥", "Tout le monde", "Chacun peut saisir, lancer, tirer au sort")}
      </div>
      <button onClick={creer} disabled={occupe} style={{ ...bouton, background:"#16a34a", color:"#fff", opacity:occupe ? .6 : 1 }}>{occupe ? "Création…" : "🌐 Créer le partage"}</button>
      {erreur && <div role="alert" style={{ fontSize:13, color:"#ef4444", fontWeight:700 }}>{erreur}</div>}
      <div style={{ ...titre, marginTop:10 }}>Ou rejoindre une partie</div>
      <div style={{ display:"flex", gap:8 }}>
        <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))} placeholder="Code" aria-label="Code de partie" style={{ ...champ, flex:1, letterSpacing:3 }}/>
        <button onClick={() => code.length === 6 && onRejoindre(code)} disabled={code.length !== 6} style={{ ...bouton, width:"auto", padding:"0 16px", background:"#374151", color:"#fff", opacity:code.length === 6 ? 1 : .5 }}>Rejoindre</button>
      </div>
    </div>
  );
}

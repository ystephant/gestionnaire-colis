import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/router';
import { createClient } from '@supabase/supabase-js';
import { useTheme } from '../lib/ThemeContext';
import imageCompression from 'browser-image-compression';
import {
  Upload, Tag, Trash2, X, Check, ChevronDown, ChevronRight,
  Image as ImageIcon, Loader2, Sun, Moon, LogOut, ArrowLeft,
  Folder, FolderOpen, Download, ZoomIn, Clipboard, Search, Settings,
  RotateCcw, RotateCw, ChevronLeft, AlertTriangle,
  Package, Plus, FolderMinus, Merge,
} from 'lucide-react';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

const CLOUDINARY_CLOUD_NAME    = 'dfnwxqjey';
const CLOUDINARY_UPLOAD_PRESET = 'boardgames_upload';

const COLUMNS = [
  {
    id: 'pas_encore_en_vente', label: 'Pas encore en vente',
    lightBg: 'bg-rose-50', lightBorder: 'border-rose-200', lightHeader: 'bg-rose-100/70',
    darkRgba: 'rgba(159,18,57,0.12)', darkBorderRgba: 'rgba(159,18,57,0.35)', darkHeaderRgba: 'rgba(159,18,57,0.18)',
    dot: 'bg-rose-400',
    toastBg: '#f43f5e',
  },
  {
    id: 'en_vente', label: 'En vente',
    lightBg: 'bg-sky-50', lightBorder: 'border-sky-200', lightHeader: 'bg-sky-100/70',
    darkRgba: 'rgba(7,89,133,0.13)', darkBorderRgba: 'rgba(7,89,133,0.35)', darkHeaderRgba: 'rgba(7,89,133,0.20)',
    dot: 'bg-sky-400',
    toastBg: '#0ea5e9',
  },
  {
    id: 'en_attente_reception', label: 'En attente reception',
    lightBg: 'bg-violet-50', lightBorder: 'border-violet-200', lightHeader: 'bg-violet-100/70',
    darkRgba: 'rgba(76,29,149,0.13)', darkBorderRgba: 'rgba(76,29,149,0.35)', darkHeaderRgba: 'rgba(76,29,149,0.20)',
    dot: 'bg-violet-400',
    toastBg: '#8b5cf6',
  },
  {
    id: 'vendu', label: 'Vendu \u2713',
    lightBg: 'bg-red-50', lightBorder: 'border-red-200', lightHeader: 'bg-red-100/70',
    darkRgba: 'rgba(153,27,27,0.13)', darkBorderRgba: 'rgba(153,27,27,0.35)', darkHeaderRgba: 'rgba(153,27,27,0.20)',
    dot: 'bg-red-500',
    toastBg: '#ef4444',
  },
];

const formatTagTimestamp = () => {
  const n = new Date();
  return `${String(n.getDate()).padStart(2,'0')}/${String(n.getMonth()+1).padStart(2,'0')} ${String(n.getHours()).padStart(2,'0')}:${String(n.getMinutes()).padStart(2,'0')}`;
};
const baseGameName = (tag) => (tag ? tag.split(' \u2022 ')[0] : '');

const formatTagTimestampAt = (d) =>
  `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;

// ── Regroupement automatique des photos par heure de prise de vue ──

// Lit la date de prise de vue dans l'EXIF d'un JPEG (ms) — null si absente
const readExifDate = async (file) => {
  try {
    const buf = await file.slice(0, 131072).arrayBuffer();
    const v = new DataView(buf);
    if (v.getUint16(0) !== 0xFFD8) return null;
    let off = 2;
    while (off + 4 < v.byteLength) {
      const marker = v.getUint16(off);
      if (marker === 0xFFDA) break;
      const size = v.getUint16(off + 2);
      if (marker === 0xFFE1 && v.getUint32(off + 4) === 0x45786966) {
        const tiff = off + 10;
        const little = v.getUint16(tiff) === 0x4949;
        const u16 = (o) => v.getUint16(o, little);
        const u32 = (o) => v.getUint32(o, little);
        const findTag = (ifdOff, wanted) => {
          const count = u16(tiff + ifdOff);
          for (let i = 0; i < count; i++) {
            const e = tiff + ifdOff + 2 + i * 12;
            if (u16(e) === wanted) return { n: u32(e + 4), valOff: e + 8 };
          }
          return null;
        };
        const readAscii = (entry) => {
          const o = entry.n > 4 ? tiff + u32(entry.valOff) : entry.valOff;
          let str = '';
          for (let i = 0; i < entry.n - 1; i++) str += String.fromCharCode(v.getUint8(o + i));
          return str;
        };
        const ifd0 = u32(tiff + 4);
        const exifPtr = findTag(ifd0, 0x8769);
        let entry = null;
        if (exifPtr) {
          const exifIfd = u32(exifPtr.valOff);
          entry = findTag(exifIfd, 0x9003) || findTag(exifIfd, 0x9004);
        }
        if (!entry) entry = findTag(ifd0, 0x0132);
        if (!entry) return null;
        const m = readAscii(entry).match(/(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
        return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : null;
      }
      off += 2 + size;
    }
  } catch { /* ignore */ }
  return null;
};

// EXIF → date dans le nom du fichier (IMG_20241120_143201.jpg) → date du fichier
const getCaptureTime = async (file) => {
  const exif = await readExifDate(file);
  if (exif) return { time: exif, source: 'exif' };
  const m = file.name.match(/(20\d{2})[-_]?(\d{2})[-_]?(\d{2})[-_ T]?(\d{2})[-_]?(\d{2})[-_]?(\d{2})/);
  if (m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31 && +m[4] < 24) {
    return { time: new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime(), source: 'nom' };
  }
  return { time: file.lastModified || Date.now(), source: 'fichier' };
};

let _groupSeq = 0;
const nextGroupId = () => `g${++_groupSeq}`;

// items triés par heure → groupes : nouvelle série quand l'écart dépasse gapSec
const buildGroups = (items, gapSec) => {
  const groups = [];
  let cur = null;
  let last = null;
  items.forEach(it => {
    if (!cur || (it.time - last) / 1000 > gapSec) {
      cur = { id: nextGroupId(), name: '', itemIds: [] };
      groups.push(cur);
    }
    cur.itemIds.push(it.id);
    last = it.time;
  });
  return groups;
};

const formatClock = (ms) => new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

const runPool = async (tasks, limit, onDone) => {
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, tasks.length) }, async () => {
    while (i < tasks.length) {
      const idx = i++;
      await tasks[idx]();
      onDone();
    }
  });
  await Promise.all(workers);
};

// Horodatage court depuis le tag : "11/03 14:32" → "1103-1432"
const shortTs = (tag) => {
  if (!tag) return '';
  const ts = tag.split(' \u2022 ')[1]; // "11/03 14:32"
  if (!ts) return '';
  return ts.replace('/', '').replace(' ', '-').replace(':', ''); // "1103-1432"
};

// Nom de fichier propre : Catan_1103-1432_1.jpg
const makeFilename = (photo, index, ext) => {
  if (photo.game_tag) {
    const name = baseGameName(photo.game_tag).replace(/\s+/g, '_');
    const ts   = shortTs(photo.game_tag);
    const kind = photo.photo_type === 'colis' ? 'colis_' : '';
    return `${name}_${ts}_${kind}${index}.${ext}`;
  }
  return `photo_${index}.${ext}`;
};

// ─────────────────────────────────────────────────────────────
// PhotoCard défini EN DEHORS du composant principal — ne jamais
// redéfinir dans le render, sinon React démonte/remonte à chaque
// render et casse le drag, la lightbox, etc.
// ─────────────────────────────────────────────────────────────
const PhotoCard = ({
  photo, columnId, siblingPhotos,
  isSelected, isDragged, isOverItem, inFolder,
  onDragStart, onDragEnd, onDragOver,
  onToggleSelect, onCtrlSelect, onOpenLightbox, onDownloadSingle, onDeletePhoto, onCopyImage, onUntagPhoto,
}) => {
  const rot        = photo.rotation || 0;
  const blobCache  = React.useRef(null); // { url, file } — pré-chargé au survol

  // Pré-charger le blob dès le survol pour l'avoir prêt au dragstart
  const handleMouseEnter = async () => {
    if (blobCache.current?.url === photo.image_url) return;
    try {
      const res  = await fetch(photo.image_url);
      const blob = await res.blob();
      const ext  = blob.type.includes('png') ? 'png' : 'jpg';
      const name = makeFilename(photo, 1, ext);
      blobCache.current = { url: photo.image_url, file: new File([blob], name, { type: blob.type }) };
    } catch { /* ignore */ }
  };

  const handleDragStart = (e) => {
    // Si le blob est prêt, on l'injecte comme vrai fichier — LeBonCoin/Vinted le reconnaît
    if (blobCache.current?.file) {
      try { e.dataTransfer.items.add(blobCache.current.file); } catch { /* ignore */ }
    }
    // Fallbacks
    try {
      const ext  = photo.image_url.includes('.png') ? 'png' : 'jpg';
      const mime = ext === 'png' ? 'image/png' : 'image/jpeg';
      const name = makeFilename(photo, 1, ext);
      e.dataTransfer.setData('DownloadURL', `${mime}:${name}:${photo.image_url}`);
      e.dataTransfer.setData('text/uri-list', photo.image_url);
      e.dataTransfer.setData('text/plain', photo.image_url);
    } catch { /* ignore */ }
    e.dataTransfer.effectAllowed = 'copyMove';
    onDragStart(e, photo, columnId);
  };

  return (
    <div
      data-photoid={photo.id}
      data-colid={columnId}
      draggable
      onMouseEnter={handleMouseEnter}
      onDragStart={handleDragStart}
      onDragEnd={onDragEnd}
      onDragOver={e => onDragOver(e, photo.id)}
      onClick={e => {
        if (e.ctrlKey || e.metaKey) { e.stopPropagation(); onCtrlSelect(columnId, photo.id); return; }
        onToggleSelect(columnId, photo.id);
      }}
      className={[
        'relative rounded-xl overflow-hidden transition-all duration-150 group cursor-pointer',
        isDragged  ? 'opacity-30 scale-95'               : 'opacity-100',
        isOverItem ? 'ring-2 ring-blue-400'               : '',
        isSelected ? 'ring-2 ring-blue-500 scale-[0.96]' : '',
      ].join(' ')}
      style={{ aspectRatio: '1/1' }}
    >
      {/* Image */}
      <div className="w-full h-full overflow-hidden">
        <img
          src={photo.image_url}
          alt={photo.game_tag || 'photo'}
          className="w-full h-full object-cover transition-transform duration-300"
          style={{ transform: `rotate(${rot}deg)`, transformOrigin: 'center' }}
          draggable={false}
        />
      </div>

      {/* Hover actions — toujours visibles au survol */}
      <div className="absolute top-1.5 left-1.5 right-1.5 flex justify-between opacity-0 group-hover:opacity-100 transition-opacity duration-150 pointer-events-none group-hover:pointer-events-auto">
        <button
          onClick={e => { e.stopPropagation(); onOpenLightbox(photo, siblingPhotos || [photo]); }}
          className="w-7 h-7 rounded-lg bg-black/60 hover:bg-black/80 backdrop-blur-sm flex items-center justify-center text-white transition-colors"
          title="Agrandir"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <div className="flex gap-1">
          <button
            onClick={e => { e.stopPropagation(); onCopyImage(photo, siblingPhotos || [photo]); }}
            className="w-7 h-7 rounded-lg bg-black/60 hover:bg-black/80 backdrop-blur-sm flex items-center justify-center text-white transition-colors"
            title="Ouvrir dans une fenêtre (glisser vers LeBonCoin)"
          >
            <Clipboard className="w-3 h-3" />
          </button>
          <button
            onClick={e => { e.stopPropagation(); onDownloadSingle(photo); }}
            className="w-7 h-7 rounded-lg bg-black/60 hover:bg-black/80 backdrop-blur-sm flex items-center justify-center text-white transition-colors"
            title="Telecharger"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          {photo.game_tag && onUntagPhoto && (
            <button
              onClick={e => { e.stopPropagation(); onUntagPhoto(photo); }}
              className="w-7 h-7 rounded-lg bg-black/60 hover:bg-black/80 backdrop-blur-sm flex items-center justify-center text-white transition-colors"
              title="Sortir du dossier (sans supprimer la photo)"
            >
              <FolderMinus className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            onClick={e => { e.stopPropagation(); onDeletePhoto(photo); }}
            className="w-7 h-7 rounded-lg bg-red-500/80 hover:bg-red-600 backdrop-blur-sm flex items-center justify-center text-white transition-colors"
            title="Supprimer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Selection overlay — masqué dans les dossiers (la coche est sur le dossier) */}
      {!inFolder && (
        <div className={`absolute inset-0 pointer-events-none transition-colors ${isSelected ? 'bg-blue-500/30' : 'bg-black/0 group-hover:bg-black/10'}`}>
          <div className={`absolute bottom-1.5 right-1.5 w-5 h-5 rounded-full border-2 flex items-center justify-center shadow-sm
            ${isSelected ? 'bg-blue-500 border-blue-500' : 'bg-white/80 border-white'}`}>
            {isSelected && <Check className="w-3 h-3 text-white" />}
          </div>
        </div>
      )}

      {/* Tag badge */}
      {photo.game_tag && (() => {
        const [name, ts] = photo.game_tag.split(' \u2022 ');
        return (
          <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent px-1.5 pt-4 pb-1">
            <p className="text-white text-xs font-semibold truncate leading-tight">{photo.photo_type === 'colis' ? '📦 ' : ''}{name}</p>
            {ts && <p className="text-white/60 text-[9px] truncate leading-tight">{ts}</p>}
          </div>
        );
      })()}
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
// Composant principal
// ─────────────────────────────────────────────────────────────
export default function PhotosManager() {
  const router = useRouter();
  const { darkMode, toggleDarkMode } = useTheme();
  const [username, setUsername]     = useState('');
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [loading, setLoading]       = useState(true);

  const [photos, setPhotos] = useState({
    pas_encore_en_vente: [],
    en_vente: [], en_attente_reception: [], vendu: [],
  });

  // Upload depuis le bureau
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [uploading, setUploading]           = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const fileInputRef = useRef(null);
  const folderFileRef = useRef(null);      // sélecteur de fichiers pour un dossier précis
  const folderTargetRef = useRef(null);    // { colId, tagLabel, photoType }
  const [preparingBatch, setPreparingBatch] = useState(false);
  const [reviewSuggestFor, setReviewSuggestFor] = useState(null); // id du groupe dont le champ nom est actif
  const [reviewDrag, setReviewDrag]         = useState(null); // { itemId, over }
  const [reviewBatch, setReviewBatch]       = useState(null); // { items, gap, groups }
  const [dragOverFolderTag, setDragOverFolderTag] = useState(null);

  // Drag de photos entre colonnes
  const [draggingPhoto, setDraggingPhoto]     = useState(null);
  const [dragOverColumn, setDragOverColumn]   = useState(null);
  const [dragOverPhotoId, setDragOverPhotoId] = useState(null);

  // Drag de dossier entier entre colonnes
  const [draggingFolder, setDraggingFolder] = useState(null); // { tagLabel, fromColId, folderPhotos }
  const [dragOverFolderCol, setDragOverFolderCol] = useState(null);

  // Sélection multiple
  const [selectMode, setSelectMode]         = useState(true);
  const [selectedPhotos, setSelectedPhotos] = useState({});

  // Tagging
  const [gamesList, setGamesList]             = useState([]);
  const [showTagDropdown, setShowTagDropdown] = useState(false);
  const [tagSearch, setTagSearch]             = useState('');

  // Vue dossiers — active par défaut sur toutes les colonnes
  const [folderMode, setFolderMode]             = useState(new Set(COLUMNS.map(c => c.id)));
  const [collapsedFolders, setCollapsedFolders] = useState({});
  const [folderSearch, setFolderSearch]         = useState('');
  const [enVentePage, setEnVentePage]                     = useState(1);
  const [enAttenteReceptionPage, setEnAttenteReceptionPage] = useState(1);
  const [collapsedColumns, setCollapsedColumns] = useState(new Set());
  const [showFolderSuggestions, setShowFolderSuggestions] = useState(false);
  // Onglet colonne actif sur mobile
  const [mobileCol, setMobileCol] = useState('pas_encore_en_vente');

  // Filtre/surbrillance des jeux en attente depuis 20+ jours
  const [filterOldAttente, setFilterOldAttente] = useState(false); // false=surbrillance seulement, true=filtre
  const [filterNoColis, setFilterNoColis] = useState(false); // true = seulement les dossiers sans photos du colis

  // Retourne true si le tag correspond à un groupe entré en attente réception il y a 20 jours ou plus
  // Utilise le champ attente_since de la première photo du groupe
  const isOlderThan20Days = useCallback((tag, groupPhotos) => {
    if (!groupPhotos || groupPhotos.length === 0) return false;
    const since = groupPhotos[0].attente_since;
    if (!since) return false;
    const diffMs = Date.now() - new Date(since).getTime();
    return diffMs >= 20 * 24 * 60 * 60 * 1000;
  }, []);

  // Lightbox
  const [lightbox, setLightbox] = useState(null);

  // Download
  const [downloading, setDownloading] = useState(false);

  // Zoom molette par colonne — 1=très grand, 4=très petit
  const [colZoom, setColZoom] = useState(() => {
    const z = {};
    COLUMNS.forEach(c => { z[c.id] = 2; });
    return z;
  });
  const colRefs    = useRef({});
  const headerRefs = useRef({}); // wheel uniquement sur le header
  const photosRef  = useRef({});  // miroir de photos pour les handlers globaux
  const lassoRef   = useRef(null); // miroir de lasso pour les handlers globaux
  const swipeTouchX = useRef(null); // swipe lightbox mobile

  // Lasso — rectangle de sélection dessiné à la souris
  const [lasso, setLasso] = useState(null);
  // { colId, startX, startY, curX, curY }

  // Sync refs
  useEffect(() => { photosRef.current = photos; }, [photos]);
  useEffect(() => { lassoRef.current  = lasso;  }, [lasso]);
  useEffect(() => { setEnVentePage(1); setEnAttenteReceptionPage(1); }, [folderSearch]);

  // Handlers globaux mousemove / mouseup pour le lasso
  useEffect(() => {
    const onMove = (e) => {
      if (!lassoRef.current) return;
      setLasso(prev => prev ? { ...prev, curX: e.clientX, curY: e.clientY } : null);
    };

    const onUp = () => {
      const l = lassoRef.current;
      if (!l) return;

      const minX = Math.min(l.startX, l.curX);
      const maxX = Math.max(l.startX, l.curX);
      const minY = Math.min(l.startY, l.curY);
      const maxY = Math.max(l.startY, l.curY);

      // Seuil minimum pour ne pas déclencher sur un simple clic
      if (maxX - minX > 6 || maxY - minY > 6) {
        const colEl = colRefs.current[l.colId];
        if (colEl) {
          const hitPhotoIds = [];
          colEl.querySelectorAll('[data-photoid]').forEach(el => {
            const r = el.getBoundingClientRect();
            if (r.left < maxX && r.right > minX && r.top < maxY && r.bottom > minY) {
              hitPhotoIds.push(el.dataset.photoid);
            }
          });

          // En vue dossiers : sélectionner aussi les dossiers entiers
          const hitFolderTags = [];
          colEl.querySelectorAll('[data-folderid]').forEach(el => {
            const r = el.getBoundingClientRect();
            if (r.left < maxX && r.right > minX && r.top < maxY && r.bottom > minY) {
              hitFolderTags.push(el.dataset.folderid);
            }
          });

          const colPhotos = photosRef.current[l.colId] || [];
          hitFolderTags.forEach(tag => {
            colPhotos.filter(p => p.game_tag === tag).forEach(p => hitPhotoIds.push(p.id));
          });

          if (hitPhotoIds.length > 0) {
            setSelectedPhotos(prev => {
              const s = new Set(prev[l.colId] || []);
              hitPhotoIds.forEach(id => s.add(id));
              return { ...prev, [l.colId]: s };
            });
          }
        }
      } else {
        // Clic simple sur le fond → désélectionner tout
        setSelectedPhotos({});
      }
      setLasso(null);
    };

    // Clic hors de toute colonne → désélectionner
    const onGlobalDown = (e) => {
      if (e.target.closest('[data-photoid],[data-folderid],button,a,input,[role="dialog"],[data-noclr]')) return;
      setSelectedPhotos({});
    };

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    document.addEventListener('mousedown', onGlobalDown);
    return () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      document.removeEventListener('mousedown', onGlobalDown);
    };
  }, []); // stable — utilise les refs

  // ── Molette : replier/déplier les dossiers de la colonne ───
  // Ref vers collapsedFolders + folderMode + photos pour les handlers non-passifs
  const collapsedFoldersRef = useRef({});
  const folderModeRef       = useRef(new Set());
  const groupsRef           = useRef({});

  useEffect(() => { collapsedFoldersRef.current = collapsedFolders; }, [collapsedFolders]);
  useEffect(() => { folderModeRef.current       = folderMode;       }, [folderMode]);
  // groupsRef mis à jour dans le render — on le met ici via photos
  useEffect(() => {
    const g = {};
    COLUMNS.forEach(col => {
      const colPhotos = photos[col.id] || [];
      const grp = {};
      colPhotos.forEach(p => { if (p.game_tag) { if (!grp[p.game_tag]) grp[p.game_tag] = []; grp[p.game_tag].push(p); } });
      g[col.id] = grp;
    });
    groupsRef.current = g;
  }, [photos]);

  const onColWheel = useCallback((e, colId) => {
    e.preventDefault();
    e.stopPropagation();
    if (!folderModeRef.current.has(colId)) return;
    const taggedKeys = Object.keys(groupsRef.current[colId] || {});
    const hasUngrouped = (photosRef.current[colId] || []).some(p => !p.game_tag);
    const allKeys = [...taggedKeys, ...(hasUngrouped ? ['__ungrouped__'] : [])];
    if (!allKeys.length) return;
    if (e.deltaY > 0) {
      // Scroll bas → tout fermer → vider le Set (Set vide = tout fermé)
      setCollapsedFolders(prev => ({ ...prev, [colId]: new Set() }));
    } else {
      // Scroll haut → tout ouvrir → ajouter toutes les clés
      setCollapsedFolders(prev => ({ ...prev, [colId]: new Set(allKeys) }));
    }
  }, []);

  // Wheel non-passif sur le header de colonne — ré-attaché aussi quand les photos chargent
  useEffect(() => {
    if (!isLoggedIn) return;
    const handlers = {};
    let attached = 0;
    COLUMNS.forEach(col => {
      const el = headerRefs.current[col.id];
      if (!el) return;
      const h = (e) => onColWheel(e, col.id);
      handlers[col.id] = h;
      el.addEventListener('wheel', h, { passive: false });
      attached++;
    });
    // Si aucun header n'était encore rendu, on planifie un ré-essai
    if (attached === 0) return;
    return () => {
      COLUMNS.forEach(col => {
        const el = headerRefs.current[col.id];
        if (el && handlers[col.id]) el.removeEventListener('wheel', handlers[col.id]);
      });
    };
  // photos en dep pour ré-attacher après le premier render des colonnes
  }, [onColWheel, isLoggedIn, photos]);

  // Modale suppression / toast
  const [pendingDelete, setPendingDelete] = useState(null);

  // ── Option « En vente → En attente reception : créer la vente » (engrenage de la page) ──
  const [askSalePrice, setAskSalePrice] = useState(false);
  const [showOptions, setShowOptions]   = useState(false);
  const [salePrices, setSalePrices]     = useState({}); // { nomDuJeu: 'prix saisi' }
  const [savingSale, setSavingSale]     = useState(false);

  // Cache local (instantané) puis valeur Supabase (partagée entre appareils)
  useEffect(() => {
    if (!username) return;
    const key = `photos_vente_popup_${username}`;
    try { setAskSalePrice(localStorage.getItem(key) === '1'); } catch { /* ignore */ }
    supabase.from('user_preferences').select('photos_vente_popup').eq('user_id', username).maybeSingle()
      .then(({ data, error }) => {
        if (error || !data) return;
        setAskSalePrice(!!data.photos_vente_popup);
        try { localStorage.setItem(key, data.photos_vente_popup ? '1' : '0'); } catch { /* ignore */ }
      });
  }, [username]);

  const toggleAskSalePrice = async () => {
    const next = !askSalePrice;
    setAskSalePrice(next);
    try { localStorage.setItem(`photos_vente_popup_${username}`, next ? '1' : '0'); } catch { /* ignore */ }
    const { error } = await supabase.from('user_preferences')
      .upsert({ user_id: username, photos_vente_popup: next }, { onConflict: 'user_id' });
    if (error) console.error('Option non synchronisée entre appareils :', error.message);
  };

  const [pendingSale, setPendingSale] = useState(null); // { photos, games, move }
  const parseSalePrice = (v) => {
    const s = String(v || '').trim().replace(',', '.');
    if (!s) return null;                       // champ vide : pas de vente
    const n = Number(s);
    return Number.isFinite(n) && n > 0 ? n : NaN;
  };
  const [toast, setToast]                 = useState(null);

  // ── Auth ─────────────────────────────────────────────────────
  useEffect(() => {
    const u = localStorage.getItem('username');
    const p = localStorage.getItem('password');
    if (u && p) { setUsername(u); setIsLoggedIn(true); }
    else router.push('/');
    setLoading(false);
  }, []);

  useEffect(() => {
    if (isLoggedIn && username) { loadPhotos(); loadGames(); }
  }, [isLoggedIn, username]);

  // ── Realtime — synchronisation entre appareils ───────────────
  useEffect(() => {
    if (!isLoggedIn || !username) return;
    const channel = supabase
      .channel(`sale_photos:${username}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'sale_photos',
        filter: `user_id=eq.${username}`,
      }, () => {
        // Recharger silencieusement sans toast ni reset de sélection
        supabase
          .from('sale_photos').select('*')
          .eq('user_id', username).order('position', { ascending: true })
          .then(({ data }) => {
            if (!data) return;
            const next = { pas_encore_en_vente:[], en_vente:[], en_attente_reception:[], vendu:[] };
            data.forEach(p => { if (next[p.status]) next[p.status].push(p); });
            setPhotos(next);
          });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [isLoggedIn, username]);

  const loadPhotos = async () => {
    try {
      const { data, error } = await supabase
        .from('sale_photos').select('*')
        .eq('user_id', username).order('position', { ascending: true });
      if (error) throw error;
      const g = { pas_encore_en_vente:[], en_vente:[], en_attente_reception:[], vendu:[] };
      (data || []).forEach(p => { if (g[p.status]) g[p.status].push(p); });
      setPhotos(g);
      // Réinitialiser les dossiers ouverts — tout fermé par défaut (Set vide)
      setCollapsedFolders({});
    } catch { showToast('Erreur chargement photos', 'error'); }
  };

  const loadGames = async () => {
    try {
      const { data, error } = await supabase
        .from('transactions')
        .select('game_name')
        .eq('user_id', username)
        .not('game_name', 'is', null);
      if (error) throw error;
      const unique = [...new Set((data || []).map(t => t.game_name).filter(Boolean))].sort();
      setGamesList(unique);
    } catch (e) { console.error(e); }
  };

  const showToast = useCallback((message, type = 'default', color = null) => {
    setToast({ message, type, color });
    setTimeout(() => setToast(null), 3500);
  }, []);

  // ── Upload ───────────────────────────────────────────────────

  // Compression client-side via browser-image-compression (Web Worker, sans canvas DOM)
  // Gain typique : photo téléphone 5 Mo → ~400 Ko (10–15× plus léger)
  const compressImage = async (file) => {
    return await imageCompression(file, {
      maxSizeMB: 0.5,
      maxWidthOrHeight: 1920,
      useWebWorker: true,
      fileType: 'image/jpeg',
    });
  };

  const uploadToCloudinary = async (file) => {
    const compressed = await compressImage(file); // compression avant envoi
    const fd = new FormData();
    fd.append('file', compressed);
    fd.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);
    fd.append('folder', 'sale_photos');
    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`,
      { method: 'POST', body: fd }
    );
    if (!res.ok) throw new Error('Upload echoue');
    const data = await res.json();
    return { url: data.secure_url, publicId: data.public_id };
  };

  // Date d'entrée en "attente réception" d'un dossier (conservée pour y ajouter des photos)
  const folderAttenteSince = (colId, tagLabel) => {
    if (colId !== 'en_attente_reception') return null;
    const ref = (photosRef.current[colId] || []).find(p => p.game_tag === tagLabel && p.attente_since);
    return ref ? ref.attente_since : new Date().toISOString();
  };

  // Upload direct (sans classement) — photo isolée ou ajout à un dossier précis
  const uploadFilesDirect = useCallback(async (files, opts = {}) => {
    const { status = 'pas_encore_en_vente', tag = null, photoType = 'annonce', attenteSince = null } = opts;
    const valid = Array.from(files).filter(f => f.type.startsWith('image/'));
    if (!valid.length) return;
    setUploading(true); setUploadProgress(0);

    let done = 0;
    let ok = 0;
    let missingColumn = false;
    const base = Date.now();

    await Promise.all(
      valid.map(async (file, i) => {
        try {
          const { url, publicId } = await uploadToCloudinary(file);
          const row = {
            user_id: username, image_url: url, cloudinary_public_id: publicId,
            status, position: base + i, rotation: 0,
          };
          if (tag) row.game_tag = tag;
          if (photoType !== 'annonce') row.photo_type = photoType;
          if (attenteSince) row.attente_since = attenteSince;
          const { data, error } = await supabase.from('sale_photos').insert(row).select().single();
          if (error) { if (/photo_type/.test(error.message || '')) missingColumn = true; throw error; }
          setPhotos(prev => ({ ...prev, [status]: [...(prev[status] || []), data] }));
          ok++;
        } catch { if (!missingColumn) showToast(`Erreur upload: ${file.name}`, 'error'); }
        done++;
        setUploadProgress(Math.round((done / valid.length) * 100));
      })
    );

    setUploading(false); setUploadProgress(0);
    if (missingColumn) {
      showToast('Colonne photo_type manquante : lance le SQL fourni dans Supabase', 'error');
    } else if (ok > 0) {
      showToast(
        photoType === 'colis'
          ? `${ok} photo${ok > 1 ? 's' : ''} du colis ajoutée${ok > 1 ? 's' : ''}`
          : `${ok} photo${ok > 1 ? 's' : ''} ajoutée${ok > 1 ? 's' : ''}`,
        'success'
      );
    }
  }, [username]);

  // Dépôt de plusieurs photos : lecture de l'heure de prise de vue puis écran de vérification
  const handleFileDrop = useCallback(async (files) => {
    const valid = Array.from(files).filter(f => f.type.startsWith('image/'));
    if (!valid.length) return;
    if (valid.length === 1) { await uploadFilesDirect(valid); return; }

    setPreparingBatch(true);
    try {
      const items = await Promise.all(valid.map(async (file, i) => {
        const { time, source } = await getCaptureTime(file);
        return { id: `f${i}`, file, url: URL.createObjectURL(file), time, source };
      }));
      items.sort((x, y) => x.time - y.time || x.file.name.localeCompare(y.file.name));
      const gap = 180; // 3 minutes par défaut
      setReviewBatch({ items, gap, groups: buildGroups(items, gap) });
    } catch {
      showToast('Erreur de lecture des photos', 'error');
    } finally {
      setPreparingBatch(false);
    }
  }, [uploadFilesDirect]);

  // ── Écran de vérification du classement automatique ──
  const reviewCancel = () => {
    if (reviewBatch) reviewBatch.items.forEach(i => URL.revokeObjectURL(i.url));
    setReviewBatch(null);
    setReviewDrag(null);
  };
  const reviewSetGap = (gap) => setReviewBatch(prev => prev ? { ...prev, gap, groups: buildGroups(prev.items, gap) } : prev);
  const reviewSetName = (groupId, name) => setReviewBatch(prev => prev ? { ...prev, groups: prev.groups.map(g => g.id === groupId ? { ...g, name } : g) } : prev);
  // Glisser une photo vers un groupe existant (targetId) ou vers un nouveau groupe ('new')
  const reviewDropItem = (itemId, targetId) => {
    setReviewDrag(null);
    setReviewBatch(prev => {
      if (!prev) return prev;
      const src = prev.groups.find(g => g.itemIds.includes(itemId));
      if (!src || src.id === targetId) return prev;
      const times = Object.fromEntries(prev.items.map(i => [i.id, i.time]));
      let groups = prev.groups.map(g => ({ ...g, itemIds: g.itemIds.filter(id => id !== itemId) }));
      if (targetId === 'new') {
        const idx = groups.findIndex(g => g.id === src.id);
        groups.splice(idx + 1, 0, { id: nextGroupId(), name: '', itemIds: [itemId] });
      } else {
        groups = groups.map(g => g.id === targetId ? { ...g, itemIds: [...g.itemIds, itemId].sort((x, y) => times[x] - times[y]) } : g);
      }
      return { ...prev, groups: groups.filter(g => g.itemIds.length > 0) };
    });
  };
  const reviewRemoveItem = (itemId) => setReviewBatch(prev => {
    if (!prev) return prev;
    const it = prev.items.find(i => i.id === itemId);
    if (it) URL.revokeObjectURL(it.url);
    return {
      ...prev,
      items: prev.items.filter(i => i.id !== itemId),
      groups: prev.groups.map(g => ({ ...g, itemIds: g.itemIds.filter(id => id !== itemId) })).filter(g => g.itemIds.length > 0),
    };
  });

  // Enregistre un nouveau jeu dans l'autocomplétion (transactions / game_ref), comme le fait "Tagger"
  const registerGame = async (gameName) => {
    if (!gameName || gamesList.includes(gameName)) return;
    try {
      const { error } = await supabase.from('transactions').insert([{
        user_id: username, type: 'game_ref', game_name: gameName, price: 0, created_at: new Date().toISOString(),
      }]);
      if (!error) setGamesList(prev => (prev.includes(gameName) ? prev : [...prev, gameName].sort()));
    } catch { /* ignore */ }
  };

  // Validation : envoi des photos avec un tag par groupe nommé
  const validerBatch = async () => {
    const batch = reviewBatch;
    if (!batch || batch.items.length === 0) return;
    const itemById = Object.fromEntries(batch.items.map(i => [i.id, i]));
    const usedTags = new Set(
      COLUMNS.flatMap(col => (photos[col.id] || []).map(ph => ph.game_tag).filter(Boolean)).map(t => t.toLowerCase())
    );
    const names = new Set();
    const plan = [];
    batch.groups.filter(g => g.itemIds.length > 0).forEach(g => {
      const name = g.name.trim();
      let tag = null;
      if (name) {
        names.add(name);
        let when = new Date();
        tag = `${name} \u2022 ${formatTagTimestampAt(when)}`;
        while (usedTags.has(tag.toLowerCase())) {
          when = new Date(when.getTime() + 60000);
          tag = `${name} \u2022 ${formatTagTimestampAt(when)}`;
        }
        usedTags.add(tag.toLowerCase());
      }
      g.itemIds.forEach(id => plan.push({ item: itemById[id], tag }));
    });

    batch.items.forEach(i => URL.revokeObjectURL(i.url));
    setReviewBatch(null);
    setUploading(true); setUploadProgress(0);

    for (const n of names) await registerGame(n);

    const base = Date.now();
    let done = 0;
    let ok = 0;
    const tasks = plan.map((entry, idx) => async () => {
      try {
        const { url, publicId } = await uploadToCloudinary(entry.item.file);
        const row = {
          user_id: username, image_url: url, cloudinary_public_id: publicId,
          status: 'pas_encore_en_vente', position: base + idx, rotation: 0,
        };
        if (entry.tag) row.game_tag = entry.tag;
        const { data, error } = await supabase.from('sale_photos').insert(row).select().single();
        if (error) throw error;
        setPhotos(prev => ({ ...prev, pas_encore_en_vente: [...prev.pas_encore_en_vente, data] }));
        ok++;
      } catch { showToast(`Erreur upload: ${entry.item.file.name}`, 'error'); }
    });
    await runPool(tasks, 4, () => { done++; setUploadProgress(Math.round((done / plan.length) * 100)); });

    setUploading(false); setUploadProgress(0);
    showToast(
      `${ok} photo${ok > 1 ? 's' : ''} ajoutée${ok > 1 ? 's' : ''}${names.size ? ` dans ${names.size} dossier${names.size > 1 ? 's' : ''}` : ''}`,
      'success'
    );
  };

  // ── Ajout de photos dans un dossier précis (annonce ou colis) ──
  const startFolderUpload = (colId, tagLabel, photoType = 'annonce') => {
    folderTargetRef.current = { colId, tagLabel, photoType };
    if (folderFileRef.current) folderFileRef.current.click();
  };
  const onFolderFileChange = async (e) => {
    const target = folderTargetRef.current;
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!target || !files.length) return;
    await uploadFilesDirect(files, {
      status: target.colId, tag: target.tagLabel, photoType: target.photoType,
      attenteSince: folderAttenteSince(target.colId, target.tagLabel),
    });
  };
  const onDropZoneDragOver  = (e) => { e.preventDefault(); setIsDraggingFile(true); };
  const onDropZoneDragLeave = ()  => setIsDraggingFile(false);
  const onDropZoneDrop      = (e) => {
    e.preventDefault(); setIsDraggingFile(false);
    // Ne pas déclencher si c'est un drag interne (photo ou dossier)
    if (draggingPhoto || draggingFolder) return;
    handleFileDrop(e.dataTransfer.files);
  };

  // ── Drag de photos entre colonnes ───────────────────────────
  const onPhotoDragStart = useCallback((e, photo, fromColumn) => {
    e.stopPropagation();
    const sel = selectedPhotos[fromColumn];
    const isInSel = sel && sel.size > 0 && sel.has(photo.id);
    let ptm = (selectMode && isInSel)
      ? COLUMNS.flatMap(col => (photos[col.id] || []).filter(p => selectedPhotos[col.id]?.has(p.id)))
      : [photo];
    if (!ptm.length) ptm = [photo];
    setDraggingPhoto({ photos: ptm });
    e.dataTransfer.effectAllowed = 'copyMove';
  }, [selectMode, selectedPhotos, photos]);

  const onPhotoDragEnd = useCallback(() => {
    setDragOverFolderTag(null);
    setDraggingPhoto(null); setDragOverColumn(null); setDragOverPhotoId(null);
  }, []);

  const onPhotoDragOverItem = useCallback((e, photoId) => {
    e.preventDefault(); e.stopPropagation();
    setDragOverPhotoId(photoId);
  }, []);

  // ── Drag de DOSSIER entier entre colonnes ───────────────────
  const onFolderDragStart = useCallback((e, tagLabel, fromColId, folderPhotos) => {
    e.stopPropagation();
    setDraggingFolder({ tagLabel, fromColId, folderPhotos });
    e.dataTransfer.effectAllowed = 'move';
  }, []);

  const onFolderDragEnd = useCallback(() => {
    setDraggingFolder(null); setDragOverFolderCol(null);
  }, []);

  // ── Drop sur une colonne (photo OU dossier) ─────────────────
  const onColumnDragOver = (e, colId) => {
    e.preventDefault();
    if (draggingFolder) setDragOverFolderCol(colId);
    else setDragOverColumn(colId);
  };

  // Déplacement vers « En attente reception » : demander d'abord le prix si l'option est active
  const withSale = async (ptm, toColumn, move, tagLabel = null) => {
    if (askSalePrice && toColumn === 'en_attente_reception') {
      const sold = ptm.filter(p => p.status === 'en_vente' || p.status === 'pas_encore_en_vente');
      const games = [...new Set(sold.map(p => baseGameName(tagLabel || p.game_tag)).filter(Boolean))];
      if (games.length) { setSalePrices({}); setPendingSale({ photos: sold, games, move }); return; }
    }
    await move();
  };

  const confirmSale = async () => {
    if (!pendingSale || savingSale) return;
    const sales = pendingSale.games
      .map(name => ({ name, price: parseSalePrice(salePrices[name]) }))
      .filter(s => s.price !== null);               // prix vide : pas de vente
    if (sales.some(s => Number.isNaN(s.price))) { showToast('Prix de vente invalide', 'error'); return; }
    if (sales.length) {
      setSavingSale(true);
      const now = new Date().toISOString();
      const { error } = await supabase.from('transactions').insert(
        sales.map(s => ({ user_id: username, type: 'sell', game_name: s.name, price: s.price, created_at: now }))
      );
      setSavingSale(false);
      if (error) { showToast('Vente non enregistrée, jeu non déplacé', 'error'); return; }
    }
    const { move } = pendingSale;
    setPendingSale(null);
    await move();
    if (sales.length) showToast(sales.length > 1 ? `${sales.length} ventes enregistrées` : 'Vente enregistrée', 'success');
  };

  const onColumnDrop = async (e, toColumn) => {
    e.preventDefault();

    // Priorité : drag de dossier
    if (draggingFolder) {
      const { tagLabel, fromColId, folderPhotos } = draggingFolder;
      setDraggingFolder(null); setDragOverFolderCol(null);
      if (fromColId === toColumn) return;
      if (toColumn === 'vendu') { setPendingDelete({ photos: folderPhotos }); return; }
      await withSale(folderPhotos, toColumn, async () => {
        await movePhotos(folderPhotos, toColumn, null);
        // S'assurer que le dossier reste replié dans la colonne de destination
        // (collapsedFolders contient les dossiers OUVERTS — on supprime pour garder replié)
        setCollapsedFolders(prev => {
          const s = new Set(prev[toColumn] || []);
          s.delete(tagLabel);
          return { ...prev, [toColumn]: s };
        });
        const destCol  = COLUMNS.find(c => c.id === toColumn);
        const destLabel = destCol ? destCol.label : toColumn;
        const toastColor = destCol ? destCol.toastBg : null;
        showToast(`"${tagLabel === '__ungrouped__' ? 'Sans tag' : baseGameName(tagLabel)}" déplacé vers "${destLabel}"`, 'success', toastColor);
      });
      return;
    }

    // Drag de photo(s)
    if (!draggingPhoto) return;
    const { photos: ptm } = draggingPhoto;
    const capturedBeforeId = dragOverPhotoId;
    setDraggingPhoto(null); setDragOverColumn(null); setDragOverPhotoId(null);
    if (toColumn === 'vendu') { setPendingDelete({ photos: ptm }); return; }
    await withSale(ptm, toColumn, () => movePhotos(ptm, toColumn, capturedBeforeId));
  };

  const movePhotos = async (ptm, toColumn, beforePhotoId = null) => {
    const ids = ptm.map(p => p.id);
    setPhotos(prev => {
      const next = {};
      COLUMNS.forEach(col => { next[col.id] = (prev[col.id] || []).filter(p => !ids.includes(p.id)); });
      const to = [...next[toColumn]];
      const updated = ptm.map(p => ({ ...p, status: toColumn }));
      if (beforePhotoId) {
        const idx = to.findIndex(p => p.id === beforePhotoId);
        to.splice(idx >= 0 ? idx : to.length, 0, ...updated);
      } else {
        to.push(...updated);
      }
      next[toColumn] = to;
      return next;
    });
    setSelectedPhotos({});
    // Garder "__ungrouped__" replié dans la colonne de destination si des photos sans tag arrivent
    // (collapsedFolders contient les dossiers OUVERTS — on supprime pour garder replié)
    const hasUntaggedInMove = ptm.some(p => !p.game_tag);
    if (hasUntaggedInMove) {
      setCollapsedFolders(prev => {
        const s = new Set(prev[toColumn] || []);
        s.delete('__ungrouped__');
        return { ...prev, [toColumn]: s };
      });
    }
    try {
      const now = new Date().toISOString();
      await supabase.from('sale_photos')
        .update({
          status: toColumn,
          updated_at: now,
          attente_since: toColumn === 'en_attente_reception' ? now : null,
        })
        .in('id', ids);
    } catch { showToast('Erreur deplacement', 'error'); loadPhotos(); }
  };

  // ── Suppression ──────────────────────────────────────────────
  const handleDeletePhoto = useCallback((photo) => {
    setPendingDelete({ photos: [photo] });
  }, []);

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const { photos: toDelete } = pendingDelete;
    setPendingDelete(null);
    const ids = toDelete.map(p => p.id);
    setPhotos(prev => {
      const next = {};
      COLUMNS.forEach(col => { next[col.id] = (prev[col.id] || []).filter(p => !ids.includes(p.id)); });
      return next;
    });
    setSelectedPhotos({});
    if (lightbox && ids.includes(lightbox.photo.id)) setLightbox(null);
    try {
      await Promise.all(toDelete.map(ph =>
        fetch('/api/delete-cloudinary', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ publicId: ph.cloudinary_public_id }),
        })
      ));
      await supabase.from('sale_photos').delete().in('id', ids);
      showToast(
        ids.length > 1 ? `${ids.length} photos supprimees` : 'Photo supprimee',
        'success'
      );
    } catch { showToast('Erreur suppression', 'error'); loadPhotos(); }
  };

  const deleteSelected = () => {
    const all = COLUMNS.flatMap(col => (photos[col.id] || []).filter(p => selectedPhotos[col.id]?.has(p.id)));
    if (all.length) setPendingDelete({ photos: all });
  };

  // ── Sélection multiple ───────────────────────────────────────
  const toggleSelectPhoto = useCallback((colId, photoId) => {
    setShowTagDropdown(false);
    setSelectedPhotos(prev => {
      const s = new Set(prev[colId] || []);
      if (s.has(photoId)) s.delete(photoId); else s.add(photoId);
      return { ...prev, [colId]: s };
    });
  }, []);
  const onCtrlSelect = useCallback((colId, photoId) => {
    setShowTagDropdown(false);
    setSelectedPhotos(prev => {
      const s = new Set(prev[colId] || []);
      if (s.has(photoId)) s.delete(photoId); else s.add(photoId);
      return { ...prev, [colId]: s };
    });
  }, []);

  // Coche sur un dossier : sélectionne TOUTES ses photos (ou désélectionne si tout est déjà sélectionné)
  const toggleFolderSelection = useCallback((colId, folderPhotos) => {
    setShowTagDropdown(false);
    setSelectedPhotos(prev => {
      const s      = new Set(prev[colId] || []);
      const allIds = folderPhotos.map(p => p.id);
      const allSel = allIds.every(id => s.has(id));
      if (allSel) { allIds.forEach(id => s.delete(id)); }  // tout coché → tout décocher
      else        { allIds.forEach(id => s.add(id));    }  // partiel/vide → tout cocher
      return { ...prev, [colId]: s };
    });
  }, []);

  // Clic sur le fond (hors photo/dossier/bouton) → désélectionner tout
  const onZoneMouseDown = useCallback((e, colId) => {
    if (e.button !== 0) return;
    if (e.target.closest('[data-photoid],[data-folderid],button,a,input')) return;
    e.preventDefault();
    setSelectedPhotos({});
    setLasso({ colId, startX: e.clientX, startY: e.clientY, curX: e.clientX, curY: e.clientY });
  }, []);

  const selectAllInColumn = (colId) => setSelectedPhotos(prev => ({
    ...prev, [colId]: new Set((photos[colId] || []).map(p => p.id))
  }));
  const selectAll = () => {
    const n = {};
    COLUMNS.forEach(col => { n[col.id] = new Set((photos[col.id] || []).map(p => p.id)); });
    setSelectedPhotos(n);
  };
  const totalSelected = Object.values(selectedPhotos).reduce((acc, s) => acc + (s?.size || 0), 0);

  // ── Tagging ──────────────────────────────────────────────────
  const assignTag = async (gameName) => {
    if (totalSelected === 0) return;
    const tagLabel = `${gameName} \u2022 ${formatTagTimestamp()}`;
    setShowTagDropdown(false); setTagSearch('');

    // Si le jeu n'existe pas encore, l'enregistrer dans transactions (type game_ref)
    // → disponible dans l'autocomplétion de transactions.js sans créer de nouvelle table
    if (!gamesList.includes(gameName)) {
      try {
        const { error: insertError } = await supabase.from('transactions').insert([{
          user_id: username,
          type: 'game_ref',
          game_name: gameName,
          price: 0,
          created_at: new Date().toISOString(),
        }]);
        if (insertError) {
          console.error('Erreur enregistrement jeu:', insertError);
          showToast(`Jeu non sauvegardé : ${insertError.message}`, 'error');
        } else {
          setGamesList(prev => [...prev, gameName].sort());
        }
      } catch (e) {
        console.error('Erreur enregistrement jeu:', e);
        showToast('Erreur lors de la sauvegarde du jeu', 'error');
      }
    }

    const updates = Object.entries(selectedPhotos)
      .filter(([, s]) => s && s.size > 0)
      .map(([colId, s]) => ({ colId, ids: [...s] }));
    setPhotos(prev => {
      const next = { ...prev };
      updates.forEach(({ colId, ids }) => {
        next[colId] = next[colId].map(p => ids.includes(p.id) ? { ...p, game_tag: tagLabel } : p);
      });
      return next;
    });
    setSelectedPhotos({});
    try {
      const allIds = updates.flatMap(u => u.ids);
      await supabase.from('sale_photos')
        .update({ game_tag: tagLabel, updated_at: new Date().toISOString() })
        .in('id', allIds);
      showToast(`"${gameName}" taggué sur ${allIds.length} photo${allIds.length > 1 ? 's' : ''}`, 'success');
    } catch { showToast('Erreur tag', 'error'); loadPhotos(); }
  };

  // ── Dossiers ─────────────────────────────────────────────────
  const toggleFolderMode = (colId) => setFolderMode(prev => {
    const n = new Set(prev);
    if (n.has(colId)) n.delete(colId); else n.add(colId);
    return n;
  });
  // collapsedFolders contient désormais les dossiers OUVERTS (Set vide = tout fermé par défaut)
  const toggleFolder = (colId, tagLabel) => setCollapsedFolders(prev => {
    const s = new Set(prev[colId] || []);
    if (s.has(tagLabel)) s.delete(tagLabel); else s.add(tagLabel);
    return { ...prev, [colId]: s };
  });
  const groupByTag = (colPhotos) => {
    const raw = {}; const ungrouped = [];
    colPhotos.forEach(p => {
      if (p.game_tag) { if (!raw[p.game_tag]) raw[p.game_tag] = []; raw[p.game_tag].push(p); }
      else ungrouped.push(p);
    });
    // Tri alphabétique par nom de jeu (sans l'horodatage)
    const groups = Object.fromEntries(
      Object.entries(raw).sort(([a], [b]) =>
        baseGameName(a).localeCompare(baseGameName(b), 'fr', { sensitivity: 'base' })
      )
    );
    return { groups, ungrouped };
  };

  // ── Lightbox ─────────────────────────────────────────────────
  const openLightbox = useCallback((photo, siblingPhotos) => {
    const index = siblingPhotos.findIndex(p => p.id === photo.id);
    const rot = photo.rotation || 0;
    setLightbox({ photo, rotation: rot, displayRotation: rot, siblingPhotos, index });
  }, []);
  const closeLightbox = () => setLightbox(null);
  const lightboxNav = (dir) => {
    if (!lightbox) return;
    // Si des photos sont sélectionnées, naviguer dans la sélection globale
    const selPhotos = COLUMNS.flatMap(col => (photos[col.id] || []).filter(p => selectedPhotos[col.id]?.has(p.id)));
    const pool = selPhotos.length > 1 ? selPhotos : lightbox.siblingPhotos;
    const curIdx = pool.findIndex(p => p.id === lightbox.photo.id);
    const base = curIdx >= 0 ? curIdx : lightbox.index;
    const idx = ((base + dir) % pool.length + pool.length) % pool.length;
    const ph = pool[idx];
    setLightbox(prev => ({ ...prev, photo: ph, rotation: ph.rotation || 0, displayRotation: ph.rotation || 0, siblingPhotos: pool, index: idx }));
  };
  const rotateLightbox = async (dir) => {
    // displayRotation s'accumule sans modulo → la transition CSS ne revient jamais en arrière
    const newDisplay = (lightbox.displayRotation ?? lightbox.rotation ?? 0) + dir;
    const newRot = ((newDisplay % 360) + 360) % 360; // normalisé pour la DB
    setLightbox(prev => ({ ...prev, rotation: newRot, displayRotation: newDisplay }));
    const colId = lightbox.photo.status;
    setPhotos(prev => ({
      ...prev,
      [colId]: prev[colId].map(p => p.id === lightbox.photo.id ? { ...p, rotation: newRot } : p),
    }));
    try {
      await supabase.from('sale_photos')
        .update({ rotation: newRot, updated_at: new Date().toISOString() })
        .eq('id', lightbox.photo.id);
    } catch { showToast('Erreur rotation', 'error'); }
  };

  // ── Téléchargement ───────────────────────────────────────────
  const triggerDownload = (url, filename) => {
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
  };

  // ── Popup de glisser-déposer vers LeBonCoin/Vinted ─────────
  const openPhotoPopup = useCallback((photo, siblings) => {
    const allPhotos = siblings && siblings.length > 0 ? siblings : [photo];
    const startIdx  = allPhotos.findIndex(p => p.id === photo.id);
    const idx       = startIdx < 0 ? 0 : startIdx;

    const w = 580, h = 630;
    const left = Math.round(window.screenX + (window.outerWidth  - w) / 2);
    const top  = Math.round(window.screenY + (window.outerHeight - h) / 2);
    const popup = window.open('', '_blank',
      `width=${w},height=${h},left=${left},top=${top},resizable=yes,scrollbars=no,toolbar=no,menubar=no,location=no,status=no`
    );
    if (!popup) { showToast('Autorise les popups pour cette page', 'error'); return; }

    const photosJson = JSON.stringify(allPhotos.map(p => ({
      url: p.image_url,
      name: (baseGameName(p.game_tag) || 'photo'),
    })));

    popup.document.write(`<!DOCTYPE html><html><head>
      <title>Photos — LeBonCoin / Vinted</title>
      <style>
        *{margin:0;padding:0;box-sizing:border-box}
        body{background:#111;display:flex;flex-direction:column;height:100vh;font-family:sans-serif;overflow:hidden;user-select:none}
        #top{display:flex;align-items:center;gap:8px;padding:8px 12px;background:#1a1a1a;flex-shrink:0}
        #counter{color:#888;font-size:12px;white-space:nowrap}
        #name{color:#fff;font-size:13px;font-weight:600;flex:1;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;text-align:center}
        #imgWrap{flex:1;display:flex;align-items:center;justify-content:center;padding:10px;min-height:0}
        #mainImg{max-width:100%;max-height:100%;object-fit:contain;cursor:grab;border-radius:8px;display:block}
        #mainImg:active{cursor:grabbing}
        #bot{display:flex;align-items:center;gap:8px;padding:6px 12px;background:#1a1a1a;flex-shrink:0;border-top:1px solid #222}
        .navBtn{background:#2a2a2a;color:#ccc;border:1px solid #444;border-radius:8px;padding:5px 14px;font-size:13px;cursor:pointer;transition:background .15s;flex-shrink:0}
        .navBtn:hover:not(:disabled){background:#383838}
        .navBtn:disabled{opacity:.25;cursor:default}
        #hint{color:#555;font-size:11px;text-align:center;flex:1;line-height:1.4}
        #thumbsRow{display:flex;gap:5px;overflow-x:auto;padding:6px 10px;background:#161616;flex-shrink:0;border-top:1px solid #222;scrollbar-width:thin}
        .thumb{width:54px;height:54px;object-fit:cover;border-radius:6px;cursor:grab;border:2px solid transparent;flex-shrink:0;opacity:.5;transition:opacity .15s,border-color .15s}
        .thumb:hover{opacity:.85}
        .thumb:active{cursor:grabbing;opacity:1}
        .thumb.active{border-color:#3b82f6;opacity:1}
      </style>
    </head><body>
      <div id="top">
        <span id="counter"></span>
        <span id="name"></span>
      </div>
      <div id="imgWrap"><img id="mainImg" draggable="true" /></div>
      <div id="bot">
        <button class="navBtn" id="prev">&#8592;</button>
        <span id="hint">Glisse l'image principale<br>ou une miniature vers LeBonCoin · molette · ← →</span>
        <button class="navBtn" id="next">&#8594;</button>
      </div>
      <div id="thumbsRow"></div>
      <script>
        const photos = ${photosJson};
        let cur = ${idx};

        const mainImg  = document.getElementById('mainImg');
        const nameEl   = document.getElementById('name');
        const cntEl    = document.getElementById('counter');
        const prevBtn  = document.getElementById('prev');
        const nextBtn  = document.getElementById('next');
        const thumbsRow= document.getElementById('thumbsRow');

        function dragData(e, url, name) {
          const ext  = url.toLowerCase().includes('.png') ? 'png' : 'jpg';
          const mime = ext === 'png' ? 'image/png' : 'image/jpeg';
          e.dataTransfer.effectAllowed = 'copy';
          try { e.dataTransfer.setData('DownloadURL', mime+':'+name+'.'+ext+':'+url); } catch(_){}
          try { e.dataTransfer.setData('text/uri-list', url); } catch(_){}
          try { e.dataTransfer.setData('text/plain',    url); } catch(_){}
        }

        function show(i) {
          cur = ((i % photos.length) + photos.length) % photos.length;
          const p = photos[cur];
          mainImg.src = p.url;
          mainImg.alt = p.name;
          nameEl.textContent = p.name;
          cntEl.textContent  = photos.length > 1 ? (cur+1)+' / '+photos.length : '';
          prevBtn.disabled   = photos.length <= 1;
          nextBtn.disabled   = photos.length <= 1;
          document.querySelectorAll('.thumb').forEach((t,j) => t.classList.toggle('active', j===cur));
          const active = thumbsRow.children[cur];
          if (active) active.scrollIntoView({block:'nearest',inline:'center'});
        }

        // Image principale
        mainImg.addEventListener('dragstart', e => dragData(e, photos[cur].url, photos[cur].name));

        // Miniatures — draggables et cliquables
        photos.forEach((p, i) => {
          const t = document.createElement('img');
          t.src = p.url; t.className = 'thumb'; t.draggable = true; t.title = p.name;
          t.addEventListener('click',     () => show(i));
          t.addEventListener('dragstart', e => { e.stopPropagation(); dragData(e, p.url, p.name); });
          thumbsRow.appendChild(t);
        });

        // Navigation clavier
        document.addEventListener('keydown', e => {
          if (e.key === 'ArrowLeft')  show(cur - 1);
          if (e.key === 'ArrowRight') show(cur + 1);
        });

        // Navigation molette
        document.addEventListener('wheel', e => {
          e.preventDefault();
          show(e.deltaY > 0 ? cur + 1 : cur - 1);
        }, { passive: false });

        prevBtn.addEventListener('click', () => show(cur - 1));
        nextBtn.addEventListener('click', () => show(cur + 1));

        show(cur);
      <\/script>
    </body></html>`);
    popup.document.close();
  }, [showToast]);

  const downloadSingle = useCallback(async (photo) => {
    try {
      const res  = await fetch(photo.image_url);
      const blob = await res.blob();
      const ext  = blob.type.includes('png') ? 'png' : 'jpg';
      const url  = URL.createObjectURL(blob);
      triggerDownload(url, makeFilename(photo, 1, ext));
      URL.revokeObjectURL(url);
    } catch { showToast('Erreur telechargement', 'error'); }
  }, []);

  const downloadMultiple = async (photosArr) => {
    if (!photosArr.length) return;
    if (photosArr.length === 1) { await downloadSingle(photosArr[0]); return; }
    setDownloading(true);
    for (let i = 0; i < photosArr.length; i++) {
      const ph = photosArr[i];
      try {
        const res  = await fetch(ph.image_url);
        const blob = await res.blob();
        const ext  = blob.type.includes('png') ? 'png' : 'jpg';
        const url  = URL.createObjectURL(blob);
        triggerDownload(url, makeFilename(ph, i + 1, ext));
        URL.revokeObjectURL(url);
        await new Promise(r => setTimeout(r, 300));
      } catch { /* skip */ }
    }
    setDownloading(false);
    showToast(`${photosArr.length} photos telechargees`, 'success');
  };
  const downloadSelected = () => {
    const all = COLUMNS.flatMap(col => (photos[col.id] || []).filter(p => selectedPhotos[col.id]?.has(p.id)));
    downloadMultiple(all);
  };

  const removeTag = async () => {
    if (totalSelected === 0) return;
    const updates = Object.entries(selectedPhotos)
      .filter(([, s]) => s && s.size > 0)
      .map(([colId, s]) => ({ colId, ids: [...s] }));
    setPhotos(prev => {
      const next = { ...prev };
      updates.forEach(({ colId, ids }) => {
        next[colId] = (prev[colId] || []).map(p => ids.includes(p.id) ? { ...p, game_tag: null } : p);
      });
      return next;
    });
    setSelectedPhotos({});
    try {
      const allIds = updates.flatMap(u => u.ids);
      await supabase.from('sale_photos').update({ game_tag: null, updated_at: new Date().toISOString() }).in('id', allIds);
      showToast('Tag retiré', 'success');
    } catch { showToast('Erreur retrait tag', 'error'); }
  };
  // Sortir une photo de son dossier (sans la supprimer)
  const untagPhoto = useCallback(async (photo) => {
    const colId = photo.status;
    setPhotos(prev => ({ ...prev, [colId]: (prev[colId] || []).map(p => p.id === photo.id ? { ...p, game_tag: null } : p) }));
    try {
      const { error } = await supabase.from('sale_photos')
        .update({ game_tag: null, updated_at: new Date().toISOString() }).eq('id', photo.id);
      if (error) throw error;
      showToast('Photo sortie du dossier', 'success');
    } catch { showToast('Erreur', 'error'); loadPhotos(); }
  }, [showToast, username]);

  // Ajoute des photos à un dossier existant (et les place dans sa colonne)
  const applyTagToPhotos = async (ptm, tagLabel, destColId) => {
    const ids = ptm.map(p => p.id);
    const attenteSince = folderAttenteSince(destColId, tagLabel);
    setPhotos(prev => {
      const next = {};
      COLUMNS.forEach(col => { next[col.id] = (prev[col.id] || []).filter(p => !ids.includes(p.id)); });
      next[destColId] = [...next[destColId], ...ptm.map(p => ({ ...p, status: destColId, game_tag: tagLabel, attente_since: attenteSince }))];
      return next;
    });
    setSelectedPhotos({});
    try {
      const { error } = await supabase.from('sale_photos')
        .update({ game_tag: tagLabel, status: destColId, attente_since: attenteSince, updated_at: new Date().toISOString() })
        .in('id', ids);
      if (error) throw error;
    } catch { showToast('Erreur ajout au dossier', 'error'); loadPhotos(); }
  };

  const assignExistingTag = async (tagLabel, colId) => {
    const sel = COLUMNS.flatMap(col => (photos[col.id] || []).filter(p => selectedPhotos[col.id]?.has(p.id)));
    setShowTagDropdown(false); setTagSearch('');
    if (!sel.length) return;
    await withSale(sel, colId, async () => {
      await applyTagToPhotos(sel, tagLabel, colId);
      showToast(`${sel.length} photo${sel.length > 1 ? 's' : ''} ajoutée${sel.length > 1 ? 's' : ''} à « ${baseGameName(tagLabel)} »`, 'success');
    }, tagLabel);
  };

  // Glisser des photos (ou des fichiers du bureau) sur un dossier
  const onFolderZoneDragOverCapture = (e, tagLabel) => {
    if (draggingFolder) return;
    const hasFiles = Array.from(e.dataTransfer?.types || []).includes('Files');
    if (!draggingPhoto && !hasFiles) return;
    if (dragOverFolderTag !== tagLabel) setDragOverFolderTag(tagLabel);
  };
  const onFolderZoneDragLeave = (e) => {
    if (!e.currentTarget.contains(e.relatedTarget)) setDragOverFolderTag(null);
  };
  const onFolderZoneDrop = async (e, tagLabel, colId) => {
    if (draggingFolder) return;
    if (colId === 'vendu') return;
    const files = Array.from(e.dataTransfer?.files || []).filter(f => f.type.startsWith('image/'));
    if (!draggingPhoto && files.length === 0) return;
    e.preventDefault(); e.stopPropagation();
    setDragOverFolderTag(null);
    if (draggingPhoto) {
      const { photos: ptm } = draggingPhoto;
      setDraggingPhoto(null); setDragOverColumn(null); setDragOverPhotoId(null);
      const toMove = ptm.filter(p => !(p.game_tag === tagLabel && p.status === colId));
      if (!toMove.length) return;
      await withSale(toMove, colId, async () => {
        await applyTagToPhotos(toMove, tagLabel, colId);
        showToast(`${toMove.length} photo${toMove.length > 1 ? 's' : ''} ajoutée${toMove.length > 1 ? 's' : ''} à « ${baseGameName(tagLabel)} »`, 'success');
      }, tagLabel);
      return;
    }
    await uploadFilesDirect(files, { status: colId, tag: tagLabel, attenteSince: folderAttenteSince(colId, tagLabel) });
  };

  const filteredGames = gamesList.filter(g => g.toLowerCase().includes(tagSearch.toLowerCase()));
  // Dossiers existants proposés dans "Tagger" (pour y ajouter les photos sélectionnées)
  const existingFolderOptions = (() => {
    const seen = new Set();
    const out = [];
    COLUMNS.forEach(col => (photos[col.id] || []).forEach(p => {
      if (p.game_tag && !seen.has(p.game_tag)) { seen.add(p.game_tag); out.push({ tag: p.game_tag, colId: col.id }); }
    }));
    const q = tagSearch.trim().toLowerCase();
    return out
      .filter(o => !q || baseGameName(o.tag).toLowerCase().includes(q))
      .sort((x, y) => baseGameName(x.tag).localeCompare(baseGameName(y.tag), 'fr', { sensitivity: 'base' }))
      .slice(0, 8);
  })();
  const handleLogout  = () => { localStorage.removeItem('username'); localStorage.removeItem('password'); router.push('/'); };

  // ── Rendu ────────────────────────────────────────────────────
  if (loading) return (
    <div className={`min-h-screen flex items-center justify-center ${darkMode ? 'bg-gray-900' : 'bg-gray-50'}`}>
      <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
    </div>
  );
  if (!isLoggedIn) return null;

  const subtext  = darkMode ? 'text-gray-400' : 'text-gray-500';
  const textMain = darkMode ? 'text-gray-100' : 'text-gray-800';
  const cardBg   = darkMode ? 'bg-gray-800'   : 'bg-white';
  const inputCls = darkMode
    ? 'bg-gray-700 border-gray-600 text-gray-200 placeholder-gray-400'
    : 'bg-gray-50 border-gray-200 text-gray-800 placeholder-gray-400';
  const btnGhost = darkMode
    ? 'bg-gray-700 hover:bg-gray-600 text-gray-200'
    : 'bg-gray-100 hover:bg-gray-200 text-gray-700';
  const divider = darkMode ? 'bg-gray-600' : 'bg-gray-300';

  // Props partagés pour tous les PhotoCards — stables entre renders
  const cardProps = {
    onDragStart:      onPhotoDragStart,
    onDragEnd:        onPhotoDragEnd,
    onDragOver:       onPhotoDragOverItem,
    onToggleSelect:   toggleSelectPhoto,
    onCtrlSelect:     onCtrlSelect,
    onOpenLightbox:   openLightbox,
    onDownloadSingle: downloadSingle,
    onDeletePhoto:    handleDeletePhoto,
    onCopyImage:      openPhotoPopup,
    onUntagPhoto:     untagPhoto,
  };

  const renderCard = (colId, photo, sibs, inFolder = false) => (
    <PhotoCard
      key={photo.id}
      photo={photo}
      columnId={colId}
      siblingPhotos={sibs}
      isSelected={!!selectedPhotos[colId]?.has(photo.id)}
      isDragged={!!draggingPhoto?.photos?.some(p => p.id === photo.id)}
      isOverItem={dragOverPhotoId === photo.id}
      inFolder={inFolder}
      {...cardProps}
    />
  );

  // grid-cols selon zoom (1–4)
  const zoomGridCls = (z) => ['grid-cols-1','grid-cols-2','grid-cols-3','grid-cols-4'][z - 1] || 'grid-cols-2';

  return (
    <div className={`min-h-screen ${darkMode ? 'bg-gray-900 text-gray-100' : 'bg-gray-50 text-gray-800'}`}>

      {/* ── Header ── */}
      <div className={`sticky top-0 z-30 border-b backdrop-blur ${darkMode ? 'bg-gray-900/95 border-gray-700' : 'bg-white/95 border-gray-200'}`}>
        <div className="max-w-screen-2xl mx-auto px-3 sm:px-4 py-2.5 sm:py-3 flex items-center gap-2 sm:gap-4 relative">
          <div className="flex items-center gap-2 flex-shrink-0">
            <button onClick={() => router.push('/')} className={`p-2 rounded-lg transition-colors ${darkMode ? 'hover:bg-gray-800 text-gray-400' : 'hover:bg-gray-100 text-gray-500'}`}>
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-1.5">
              <ImageIcon className="w-4 h-4 sm:w-5 sm:h-5 text-blue-500" />
              <span className="font-bold text-base sm:text-lg">Suivi des photos</span>
            </div>
          </div>
          {/* Barre de recherche — desktop uniquement dans le header */}
          {(() => {
            const allGameNames = [...new Set(
              COLUMNS.flatMap(col => (photos[col.id] || []).map(p => baseGameName(p.game_tag)).filter(Boolean))
            )].sort();
            const suggestions = folderSearch.trim()
              ? allGameNames.filter(n => n.toLowerCase().includes(folderSearch.trim().toLowerCase()) && n.toLowerCase() !== folderSearch.trim().toLowerCase())
              : allGameNames;
            return (
              <div className="hidden sm:block fixed left-1/2 -translate-x-1/2 w-72 z-10">
                <Search className={`absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none z-10 ${darkMode ? 'text-gray-500' : 'text-gray-400'}`} />
                <input
                  type="text"
                  placeholder="Rechercher un jeu..."
                  value={folderSearch}
                  onChange={e => { setFolderSearch(e.target.value); setShowFolderSuggestions(true); }}
                  onFocus={() => setShowFolderSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowFolderSuggestions(false), 150)}
                  className={`w-full pl-9 pr-9 py-1.5 text-sm rounded-xl border outline-none transition-colors ${darkMode ? 'bg-gray-800 border-gray-600 text-gray-200 placeholder-gray-500 focus:border-blue-500' : 'bg-gray-50 border-gray-200 text-gray-800 placeholder-gray-400 focus:border-blue-400'}`}
                />
                {folderSearch && (
                  <button onClick={() => { setFolderSearch(''); setShowFolderSuggestions(false); }} className={`absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 flex items-center justify-center ${darkMode ? 'text-gray-400' : 'text-gray-400'}`}>
                    <X className="w-3 h-3" />
                  </button>
                )}
                {showFolderSuggestions && suggestions.length > 0 && (
                  <div className={`absolute top-full mt-1 left-0 right-0 rounded-xl border shadow-2xl overflow-hidden z-50 max-h-52 overflow-y-auto ${darkMode ? 'bg-gray-800 border-gray-600' : 'bg-white border-gray-200'}`}>
                    {suggestions.map(name => (
                      <button key={name} onMouseDown={() => { setFolderSearch(name); setShowFolderSuggestions(false); }}
                        className={`w-full text-left text-sm px-3 py-2.5 border-b last:border-0 ${darkMode ? 'hover:bg-gray-700 text-gray-200 border-gray-700' : 'hover:bg-blue-50 text-gray-700 border-gray-100'}`}>
                        {name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}
          <div className="flex items-center gap-1 sm:gap-2 flex-shrink-0 ml-auto">
            <div className="relative">
              <button onClick={() => setShowOptions(v => !v)} title="Options de la page" aria-label="Options de la page"
                className={`p-2 rounded-lg transition-colors ${darkMode ? 'hover:bg-gray-800' : 'hover:bg-gray-100'}`}>
                <Settings className={`w-4 h-4 sm:w-5 sm:h-5 ${askSalePrice ? 'text-blue-500' : ''}`} />
              </button>
              {showOptions && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setShowOptions(false)} />
                  <div className={`absolute right-0 top-full mt-2 z-50 w-72 rounded-xl border shadow-2xl p-4 ${darkMode ? 'bg-gray-800 border-gray-600' : 'bg-white border-gray-200'}`}>
                    <button type="button" role="switch" aria-checked={askSalePrice} onClick={toggleAskSalePrice}
                      className="w-full flex items-start gap-3 text-left">
                      <span className="flex-1">
                        <span className="block text-sm font-semibold">Enregistrer la vente</span>
                        <span className={`block text-xs mt-1 ${darkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                          En passant un jeu de « En vente » ou « Pas encore en vente » à « En attente reception », demander le prix et créer la vente.
                        </span>
                      </span>
                      <span className={`mt-0.5 flex-shrink-0 w-10 h-6 rounded-full p-0.5 transition-colors ${askSalePrice ? 'bg-blue-500' : darkMode ? 'bg-gray-600' : 'bg-gray-300'}`}>
                        <span className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${askSalePrice ? 'translate-x-4' : ''}`} />
                      </span>
                    </button>
                  </div>
                </>
              )}
            </div>
            <button onClick={toggleDarkMode} className={`p-2 rounded-lg transition-colors ${darkMode ? 'hover:bg-gray-800' : 'hover:bg-gray-100'}`}>
              {darkMode ? <Sun className="w-4 h-4 sm:w-5 sm:h-5" /> : <Moon className="w-4 h-4 sm:w-5 sm:h-5" />}
            </button>
          </div>
        </div>
        {/* Barre de recherche mobile — sous le header */}
        {(() => {
          const allGameNames = [...new Set(
            COLUMNS.flatMap(col => (photos[col.id] || []).map(p => baseGameName(p.game_tag)).filter(Boolean))
          )].sort();
          const suggestions = folderSearch.trim()
            ? allGameNames.filter(n => n.toLowerCase().includes(folderSearch.trim().toLowerCase()) && n.toLowerCase() !== folderSearch.trim().toLowerCase())
            : allGameNames;
          return (
            <div className={`sm:hidden px-3 pb-2 border-t ${darkMode ? 'border-gray-700' : 'border-gray-100'}`}>
              <div className="relative mt-2">
                <Search className={`absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none z-10 ${darkMode ? 'text-gray-500' : 'text-gray-400'}`} />
                <input
                  type="text"
                  placeholder="Rechercher un jeu..."
                  value={folderSearch}
                  onChange={e => { setFolderSearch(e.target.value); setShowFolderSuggestions(true); }}
                  onFocus={() => setShowFolderSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowFolderSuggestions(false), 150)}
                  className={`w-full pl-9 pr-9 py-2 text-sm rounded-xl border outline-none ${darkMode ? 'bg-gray-800 border-gray-600 text-gray-200 placeholder-gray-500' : 'bg-gray-50 border-gray-200 text-gray-800 placeholder-gray-400'}`}
                />
                {folderSearch && (
                  <button onClick={() => { setFolderSearch(''); setShowFolderSuggestions(false); }} className="absolute right-2.5 top-1/2 -translate-y-1/2">
                    <X className="w-3 h-3 text-gray-400" />
                  </button>
                )}
                {showFolderSuggestions && suggestions.length > 0 && (
                  <div className={`absolute top-full mt-1 left-0 right-0 rounded-xl border shadow-2xl overflow-hidden z-50 max-h-48 overflow-y-auto ${darkMode ? 'bg-gray-800 border-gray-600' : 'bg-white border-gray-200'}`}>
                    {suggestions.map(name => (
                      <button key={name} onMouseDown={() => { setFolderSearch(name); setShowFolderSuggestions(false); }}
                        className={`w-full text-left text-sm px-3 py-3 border-b last:border-0 ${darkMode ? 'hover:bg-gray-700 text-gray-200 border-gray-700' : 'hover:bg-blue-50 text-gray-700 border-gray-100'}`}>
                        {name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </div>

      {/* ── Barre flottante de sélection ── */}
      {selectMode && totalSelected > 0 && (
        <div className="sticky top-[57px] sm:top-[57px] z-20 flex justify-center px-2 sm:px-4 py-1.5 sm:py-2 pointer-events-none">
          <div className={`pointer-events-auto flex flex-wrap items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-2xl shadow-2xl border ${cardBg} ${darkMode ? 'border-gray-600' : 'border-gray-200'}`}>
            <span className={`text-xs sm:text-sm font-medium ${subtext}`}>{totalSelected}<span className="hidden sm:inline"> photo{totalSelected > 1 ? 's' : ''}</span></span>
            <div className={`w-px h-4 ${divider}`} />
            {/* Bouton Ouvrir — principal, jaune */}
            <button
              onClick={() => {
                const all = COLUMNS.flatMap(col => (photos[col.id] || []).filter(p => selectedPhotos[col.id]?.has(p.id)));
                if (all.length) openPhotoPopup(all[0], all);
              }}
              className="flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl font-bold text-xs sm:text-sm bg-amber-400 hover:bg-amber-300 text-amber-900 shadow-md shadow-amber-400/30 transition-all"
              title="Ouvrir pour LeBonCoin / Vinted"
            >
              <Clipboard className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span className="hidden sm:inline">Ouvrir</span>
            </button>
            <div className={`w-px h-4 ${divider}`} />
            <button onClick={() => setSelectedPhotos({})} className={`text-xs px-2 py-1 rounded-lg font-medium transition-colors ${btnGhost}`} title="Désélectionner tout">
              <span className="hidden sm:inline">Aucun</span>
              <X className="w-3.5 h-3.5 sm:hidden" />
            </button>
            <div className={`w-px h-4 ${divider}`} />
            <button
              onClick={downloadSelected} disabled={downloading}
              className={`flex items-center gap-1 sm:gap-1.5 text-xs px-2 sm:px-3 py-1.5 rounded-lg font-medium transition-colors ${btnGhost}`}
              title="Télécharger"
            >
              {downloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">Télécharger</span>
            </button>
            <button
              onClick={deleteSelected}
              className="flex items-center gap-1 sm:gap-1.5 text-xs px-2 sm:px-3 py-1.5 rounded-lg font-medium bg-red-500 hover:bg-red-600 text-white transition-colors"
              title="Supprimer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Supprimer</span>
            </button>
            <div className={`w-px h-4 ${divider}`} />
            <button
              onClick={removeTag}
              className={`flex items-center gap-1 sm:gap-1.5 text-xs px-2 sm:px-3 py-1.5 rounded-lg font-medium transition-colors ${btnGhost}`}
              title="Retirer le tag"
            >
              <X className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Retirer tag</span>
            </button>
            {/* Dropdown tag */}
            <div className="relative">
              <button
                onClick={() => setShowTagDropdown(p => !p)}
                className="flex items-center gap-1 sm:gap-1.5 text-xs px-2 sm:px-3 py-1.5 rounded-lg font-medium bg-blue-500 hover:bg-blue-600 text-white transition-colors"
                title="Tagger"
              >
                <Tag className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Tagger</span>
                <ChevronDown className="w-3 h-3" />
              </button>
              {showTagDropdown && (
                <div className={`absolute top-full mt-1 right-0 w-64 rounded-xl border shadow-2xl overflow-hidden z-50 ${cardBg} ${darkMode ? 'border-gray-600' : 'border-gray-200'}`}>
                  <div className={`p-2 border-b ${darkMode ? 'border-gray-700' : 'border-gray-100'}`}>
                    <input
                      autoFocus type="text" placeholder="Rechercher ou créer un tag..."
                      value={tagSearch} onChange={e => setTagSearch(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter' && tagSearch.trim()) assignTag(tagSearch.trim()); }}
                      className={`w-full text-sm px-3 py-1.5 rounded-lg border outline-none ${inputCls}`}
                    />
                  </div>
                  <div className="max-h-52 overflow-y-auto">
                    {/* Option créer un nouveau tag si la saisie ne correspond à aucun jeu existant */}
                    {tagSearch.trim() && !gamesList.some(g => g.toLowerCase() === tagSearch.trim().toLowerCase()) && (
                      <button
                        onClick={() => assignTag(tagSearch.trim())}
                        className={`w-full text-left text-sm px-4 py-2.5 transition-colors border-b font-medium text-blue-500 ${darkMode ? 'hover:bg-gray-700 border-gray-700' : 'hover:bg-blue-50 border-gray-100'}`}
                      >
                        + Créer « {tagSearch.trim()} »
                      </button>
                    )}
                    {existingFolderOptions.length > 0 && (
                      <>
                        <p className={`px-4 pt-2 pb-1 text-[10px] uppercase tracking-wide font-semibold ${subtext}`}>Ajouter à un dossier existant</p>
                        {existingFolderOptions.map(({ tag, colId }) => {
                          const c = COLUMNS.find(x => x.id === colId);
                          return (
                            <button
                              key={tag} onClick={() => assignExistingTag(tag, colId)}
                              className={`w-full text-left text-sm px-4 py-2 transition-colors border-b flex items-center gap-2 ${darkMode ? 'hover:bg-gray-700 text-gray-200 border-gray-700' : 'hover:bg-emerald-50 text-gray-700 border-gray-100'}`}
                            >
                              <span className={`w-2 h-2 rounded-full flex-shrink-0 ${c ? c.dot : 'bg-gray-400'}`} />
                              <span className="truncate">{baseGameName(tag)}</span>
                              <span className={`ml-auto text-[10px] flex-shrink-0 ${subtext}`}>{tag.split(' • ')[1] || ''}</span>
                            </button>
                          );
                        })}
                        <p className={`px-4 pt-2 pb-1 text-[10px] uppercase tracking-wide font-semibold ${subtext}`}>Nouveau tag</p>
                      </>
                    )}
                    {gamesList.length === 0 && !tagSearch.trim() && <p className={`text-sm px-4 py-3 ${subtext}`}>Chargement des jeux...</p>}
                    {filteredGames.map(game => (
                      <button
                        key={game} onClick={() => assignTag(game)}
                        className={`w-full text-left text-sm px-4 py-2.5 transition-colors border-b last:border-0 ${darkMode ? 'hover:bg-gray-700 text-gray-200 border-gray-700' : 'hover:bg-blue-50 text-gray-700 border-gray-100'}`}
                      >
                        {game}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="max-w-screen-2xl mx-auto px-2 sm:px-4 py-3 sm:py-6 space-y-3 sm:space-y-6 overflow-x-auto">

        {/* ── Zone d'upload ── */}
        <div
          onDragOver={onDropZoneDragOver}
          onDragLeave={onDropZoneDragLeave}
          onDrop={onDropZoneDrop}
          onClick={() => !uploading && fileInputRef.current?.click()}
          className={`relative border-2 border-dashed rounded-2xl p-4 sm:p-8 text-center cursor-pointer transition-all duration-200
            ${isDraggingFile && !draggingPhoto && !draggingFolder
              ? 'border-blue-400 bg-blue-50 scale-[1.01]'
              : darkMode
                ? 'border-gray-600 hover:border-blue-500 hover:bg-gray-800/50'
                : 'border-gray-300 hover:border-blue-400 hover:bg-blue-50/30'
            }`}
        >
          <input ref={fileInputRef} type="file" multiple accept="image/*" className="hidden"
            onChange={e => handleFileDrop(e.target.files)} />
          {preparingBatch ? (
            <div className="space-y-3">
              <Loader2 className="w-10 h-10 animate-spin text-blue-500 mx-auto" />
              <p className={`text-sm font-medium ${subtext}`}>Analyse des photos…</p>
            </div>
          ) : uploading ? (
            <div className="space-y-3">
              <Loader2 className="w-10 h-10 animate-spin text-blue-500 mx-auto" />
              <p className={`text-sm font-medium ${subtext}`}>Upload en cours… {uploadProgress}%</p>
              <div className={`w-64 mx-auto rounded-full h-2 ${darkMode ? 'bg-gray-700' : 'bg-gray-200'}`}>
                <div className="bg-blue-500 h-2 rounded-full transition-all duration-300" style={{ width: `${uploadProgress}%` }} />
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <Upload className={`w-10 h-10 mx-auto ${subtext}`} />
              <p className={`font-semibold ${textMain}`}>Glisser vos photos depuis le bureau ici</p>
              <p className={`text-sm ${subtext}`}>ou cliquer pour selectionner — JPG, PNG, WEBP</p>
              <p className={`text-xs ${subtext}`}>Plusieurs photos : classement automatique par jeu, à vérifier avant l'envoi</p>
            </div>
          )}
        </div>

        {/* ── Onglets colonnes sur mobile — grille compacte, pas de scroll ── */}
        {(() => {
          const q = folderSearch.trim().toLowerCase();
          // Colonnes qui contiennent au moins un dossier correspondant à la recherche
          const matchingCols = q ? new Set(
            COLUMNS.filter(col =>
              (photos[col.id] || []).some(p => p.game_tag && baseGameName(p.game_tag).toLowerCase().includes(q))
            ).map(c => c.id)
          ) : new Set();

          return (
            <div className="sm:hidden grid grid-cols-4 gap-1">
              {COLUMNS.map(c => {
                const isActive  = mobileCol === c.id;
                const isMatch   = matchingCols.has(c.id);
                const isDragOver = dragOverColumn === c.id || dragOverFolderCol === c.id;
                return (
                  <div
                    key={c.id}
                    onClick={() => setMobileCol(c.id)}
                    onDragOver={e => { e.preventDefault(); onColumnDragOver(e, c.id); }}
                    onDrop={e => { onColumnDrop(e, c.id); setMobileCol(c.id); }}
                    onDragLeave={() => { setDragOverColumn(null); setDragOverFolderCol(null); }}
                    className={[
                      'flex flex-col items-center py-2 px-1 rounded-xl border cursor-pointer transition-all duration-150 select-none',
                      isActive ? 'border-blue-500 bg-blue-500/10' : '',
                      isDragOver ? 'border-blue-400 bg-blue-400/15 scale-105' : '',
                      isMatch && q && !isActive ? 'border-blue-300 bg-blue-50 dark:bg-blue-900/20' : '',
                      !isActive && !isDragOver && !isMatch ? (darkMode ? 'border-gray-700 bg-gray-800' : 'border-gray-200 bg-white') : '',
                    ].join(' ')}
                  >
                    <div className={`w-2 h-2 rounded-full mb-1 ${c.dot}`} />
                    <span className={`text-[10px] font-semibold text-center leading-tight ${isActive ? 'text-blue-500' : darkMode ? 'text-gray-400' : 'text-gray-600'}`} style={{fontSize:'9px'}}>
                      {c.label.replace('Pas encore en vente','Pas encore').replace('En attente reception','En attente').replace(' ✓','')}
                    </span>
                    {(photos[c.id] || []).length > 0 && (() => {
                      const folderCount = Object.keys(
                        (photos[c.id] || []).reduce((acc, p) => { if (p.game_tag) acc[p.game_tag] = true; return acc; }, {})
                      ).length;
                      return (
                        <span className={`text-[9px] font-mono mt-0.5 ${isMatch && q ? 'text-blue-500 font-bold' : ''}`}>
                          {folderCount > 0 && <span className="text-yellow-400 font-bold">{folderCount}</span>}
                          {folderCount > 0 && <span className={darkMode ? 'text-gray-600' : 'text-gray-400'}>-</span>}
                          <span className={isMatch && q ? 'text-blue-500' : darkMode ? 'text-gray-500' : 'text-gray-400'}>{photos[c.id].filter(p => p.photo_type !== 'colis').length}</span>
                        </span>
                      );
                    })()}
                  </div>
                );
              })}
            </div>
          );
        })()}

        {/* ── Kanban — 4 colonnes principales ── */}
        {(() => {
          const mainCols  = COLUMNS.filter(c => c.id !== 'vendu');
          const venduCol  = COLUMNS.find(c => c.id === 'vendu');
          const renderCol = (col) => {
            const colPhotos  = photos[col.id] || [];
            const isPhotoOver  = dragOverColumn === col.id;
            const isFolderOver = dragOverFolderCol === col.id;
            const isOver     = isPhotoOver || isFolderOver;
            const isFolded   = folderMode.has(col.id);
            const selCount   = selectedPhotos[col.id]?.size || 0;
            const { groups, ungrouped } = groupByTag(colPhotos);
            const zoom       = colZoom[col.id] ?? 2;
            const gridCls    = zoomGridCls(zoom);

            const isVendu = col.id === 'vendu';
            const isCompact = col.id === 'en_attente_reception' || col.id === 'vendu';
            const isColCollapsed = !isVendu && collapsedColumns.has(col.id);
            const qCol = folderSearch.trim().toLowerCase();
            const colHasMatch = qCol && (photos[col.id] || []).some(p => p.game_tag && baseGameName(p.game_tag).toLowerCase().includes(qCol));

            const colBgStyle     = isVendu ? {} : darkMode ? { backgroundColor: isOver
              ? col.darkRgba.replace('0.12','0.25').replace('0.13','0.25')
              : col.darkRgba } : {};
            const colBorderStyle = isVendu
              ? (darkMode ? { borderColor: 'transparent' } : {})
              : darkMode ? { borderColor: isOver ? '#60a5fa' : colHasMatch ? '#3b82f6' : col.darkBorderRgba } : {};
            const headerStyle    = darkMode ? { backgroundColor: colHasMatch ? 'rgba(59,130,246,0.15)' : col.darkHeaderRgba } : {};

            return (
              <div
                key={col.id}
                data-kanban-col={col.id}
                ref={el => { colRefs.current[col.id] = el; }}
                onDragOver={e => onColumnDragOver(e, col.id)}
                onDrop={e => onColumnDrop(e, col.id)}
                onDragLeave={() => { setDragOverColumn(null); setDragOverFolderCol(null); }}
                className={[
                  'flex flex-col rounded-2xl border-2 transition-all duration-150',
                  isOver && !darkMode ? 'scale-[1.01] border-blue-300' : '',
                  colHasMatch && !darkMode && !isOver ? 'border-blue-300' : '',
                  !darkMode && !isVendu ? `${col.lightBg} ${(isOver || colHasMatch) ? 'border-blue-300' : col.lightBorder}` : '',
                  !darkMode && isVendu ? (isOver ? 'border-blue-300' : 'border-transparent') : '',
                  isFolderOver ? 'ring-2 ring-blue-400 ring-offset-1' : '',
                ].join(' ')}
                style={{ minHeight: isVendu ? '120px' : isCompact ? '180px' : '420px', position: 'relative', ...colBgStyle, ...(darkMode ? colBorderStyle : {}) }}
              >
                {/* En-tête de colonne */}
                <div
                  ref={el => { headerRefs.current[col.id] = el; }}
                  className={`px-3 py-2.5 rounded-t-2xl border-b ${darkMode ? 'border-white/10' : col.lightBorder} ${!darkMode ? (colHasMatch ? 'bg-blue-100/70' : col.lightHeader) : ''}`}
                  style={darkMode ? headerStyle : {}}
                >
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${col.dot}`} />
                      <span className="font-semibold text-sm">{col.label}</span>
                      <span className={`text-xs px-1.5 py-0.5 rounded-full font-mono flex-shrink-0 ${darkMode ? 'bg-black/20' : 'bg-white/70'}`}>
                        {Object.keys(groups).length > 0 && (
                          <span className="text-yellow-400 font-bold">{Object.keys(groups).length}</span>
                        )}
                        {Object.keys(groups).length > 0 && (
                          <span className={darkMode ? 'text-gray-500' : 'text-gray-400'}> — </span>
                        )}
                        <span className={darkMode ? 'text-gray-300' : 'text-gray-600'}>{colPhotos.filter(p => p.photo_type !== 'colis').length}</span>
                        {selCount > 0 && <span className="text-blue-400 ml-0.5">·{selCount}</span>}
                      </span>
                      {/* Indicateur + boutons de zoom */}
                      <div className="flex items-center gap-0.5 flex-shrink-0 ml-1">
                        <button
                          onClick={() => setColZoom(prev => ({ ...prev, [col.id]: Math.min((prev[col.id] ?? 2) + 1, 4) }))}
                          title="Photos plus petites"
                          disabled={(colZoom[col.id] ?? 2) >= 4}
                          className={`w-5 h-5 rounded flex items-center justify-center text-xs font-bold transition-colors
                            ${(colZoom[col.id] ?? 2) >= 4
                              ? 'opacity-30 cursor-not-allowed'
                              : darkMode ? 'hover:bg-white/10 text-gray-400' : 'hover:bg-white/80 text-gray-500'}`}
                        >−</button>
                        <span className={`text-[9px] font-mono w-3 text-center select-none ${subtext}`}>{colZoom[col.id] ?? 2}</span>
                        <button
                          onClick={() => setColZoom(prev => ({ ...prev, [col.id]: Math.max((prev[col.id] ?? 2) - 1, 1) }))}
                          title="Photos plus grandes"
                          disabled={(colZoom[col.id] ?? 2) <= 1}
                          className={`w-5 h-5 rounded flex items-center justify-center text-xs font-bold transition-colors
                            ${(colZoom[col.id] ?? 2) <= 1
                              ? 'opacity-30 cursor-not-allowed'
                              : darkMode ? 'hover:bg-white/10 text-gray-400' : 'hover:bg-white/80 text-gray-500'}`}
                        >+</button>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      {!isVendu && (
                        <button
                          onClick={() => setCollapsedColumns(prev => {
                            const s = new Set(prev);
                            if (s.has(col.id)) s.delete(col.id); else s.add(col.id);
                            return s;
                          })}
                          title={isColCollapsed ? 'Déplier la colonne' : 'Plier la colonne'}
                          className={`p-1 rounded-lg transition-colors ${darkMode ? 'hover:bg-white/10 text-gray-400' : 'hover:bg-white text-gray-500'}`}
                        >
                          {isColCollapsed
                            ? <ChevronRight className="w-3.5 h-3.5" />
                            : <ChevronDown  className="w-3.5 h-3.5" />
                          }
                        </button>
                      )}
                      {colPhotos.length > 0 && (
                        <button
                          onClick={() => downloadMultiple(colPhotos)}
                          disabled={downloading}
                          title="Telecharger toute la colonne"
                          className={`p-1 rounded-lg transition-colors ${darkMode ? 'hover:bg-white/10 text-gray-400' : 'hover:bg-white text-gray-500'}`}
                        >
                          {downloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                        </button>
                      )}
                      {col.id === 'en_attente_reception' && (() => {
                        const { groups: attenteGroups } = groupByTag(colPhotos);
                        const oldCount = Object.entries(attenteGroups).filter(([tag, gPhotos]) => isOlderThan20Days(tag, gPhotos)).length;
                        return (
                          <button
                            onClick={() => setFilterOldAttente(p => !p)}
                            title={filterOldAttente ? `Afficher tous (${oldCount} jeu${oldCount > 1 ? 'x' : ''} en attente 20j+)` : `Filtrer les jeux en attente 20j+ (${oldCount})`}
                            className={[
                              'p-1 rounded-lg transition-colors flex-shrink-0',
                              filterOldAttente
                                ? 'bg-red-500 text-white'
                                : oldCount > 0
                                  ? darkMode ? 'text-red-400 hover:bg-red-500/20' : 'text-red-500 hover:bg-red-100'
                                  : darkMode ? 'text-gray-600 hover:bg-white/10' : 'text-gray-300 hover:bg-white',
                            ].join(' ')}
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                            {oldCount > 0 && (
                              <span className={`ml-0.5 text-[9px] font-bold align-middle ${filterOldAttente ? 'text-white' : darkMode ? 'text-red-400' : 'text-red-500'}`}>{oldCount}</span>
                            )}
                          </button>
                        );
                      })()}
                      {col.id === 'en_attente_reception' && (() => {
                        const { groups: attenteGroups2 } = groupByTag(colPhotos);
                        const noColisCount = Object.values(attenteGroups2).filter(gp => !gp.some(ph => ph.photo_type === 'colis')).length;
                        return (
                          <button
                            onClick={() => setFilterNoColis(p => !p)}
                            title={filterNoColis ? 'Afficher tous les dossiers' : `Colis pas encore photographiés (${noColisCount})`}
                            className={[
                              'p-1 rounded-lg transition-colors flex-shrink-0',
                              filterNoColis
                                ? 'bg-amber-500 text-white'
                                : noColisCount > 0
                                  ? darkMode ? 'text-amber-400 hover:bg-amber-500/20' : 'text-amber-600 hover:bg-amber-100'
                                  : darkMode ? 'text-gray-600 hover:bg-white/10' : 'text-gray-300 hover:bg-white',
                            ].join(' ')}
                          >
                            <Package className="w-3.5 h-3.5" />
                            {noColisCount > 0 && (
                              <span className={`ml-0.5 text-[9px] font-bold align-middle ${filterNoColis ? 'text-white' : darkMode ? 'text-amber-400' : 'text-amber-600'}`}>{noColisCount}</span>
                            )}
                          </button>
                        );
                      })()}
                    </div>
                  </div>
                </div>

                {/* ── Lasso overlay ── */}
                {lasso && lasso.colId === col.id && (() => {
                  const colEl  = colRefs.current[col.id];
                  const rect   = colEl ? colEl.getBoundingClientRect() : { left: 0, top: 0 };
                  const x      = Math.min(lasso.startX, lasso.curX) - rect.left;
                  const y      = Math.min(lasso.startY, lasso.curY) - rect.top;
                  const w      = Math.abs(lasso.curX - lasso.startX);
                  const h      = Math.abs(lasso.curY - lasso.startY);
                  return (
                    <div
                      className="absolute pointer-events-none z-20 rounded border border-blue-400 bg-blue-400/15"
                      style={{ left: x, top: y, width: w, height: h }}
                    />
                  );
                })()}

                {/* Zone de photos */}
                {!isColCollapsed && (
                <div
                  className="flex-1 p-2 space-y-2 overflow-y-auto select-none"
                  onMouseDown={e => onZoneMouseDown(e, col.id)}
                >
                  {colPhotos.length === 0 ? (
                    <div className={[
                      'flex flex-col items-center justify-center py-10 gap-2 rounded-xl border-2 border-dashed transition-colors',
                      isFolderOver ? 'border-blue-400 bg-blue-50/30' : darkMode ? 'border-white/10' : 'border-gray-300',
                    ].join(' ')}>
                      {isFolderOver
                        ? <FolderOpen className="w-8 h-8 text-blue-400" />
                        : <ImageIcon  className={`w-8 h-8 ${subtext}`} />
                      }
                      <p className={`text-xs ${isFolderOver ? 'text-blue-400 font-medium' : subtext}`}>
                        {isFolderOver ? 'Deposer le dossier ici' : 'Deposer ici'}
                      </p>
                    </div>
                  ) : isFolded ? (
                    <>
                      {/* ── Dossiers tagués ── */}
                      {(() => {
                        const FOLDERS_PER_PAGE = col.id === 'en_attente_reception' ? 8 : 15;
                        const sortedEntries = Object.entries(groups).sort(([a], [b]) =>
                          baseGameName(a).localeCompare(baseGameName(b), 'fr', { sensitivity: 'base' })
                        );
                        const q2 = folderSearch.trim().toLowerCase();
                        const filteredEntries = q2
                          ? sortedEntries.filter(([tagLabel]) => baseGameName(tagLabel).toLowerCase().includes(q2))
                          : sortedEntries;
                        const filteredByOld = ((col.id === 'en_attente_reception' && filterOldAttente)
                          ? filteredEntries.filter(([tagLabel, gPhotos]) => isOlderThan20Days(tagLabel, gPhotos))
                          : filteredEntries
                        ).filter(([, gPhotos]) => !(col.id === 'en_attente_reception' && filterNoColis) || !gPhotos.some(ph => ph.photo_type === 'colis'));
                        const isPaginated = (col.id === 'en_vente' || col.id === 'en_attente_reception') && !q2;
                        const currentPage    = col.id === 'en_attente_reception' ? enAttenteReceptionPage : enVentePage;
                        const setCurrentPage = col.id === 'en_attente_reception' ? setEnAttenteReceptionPage : setEnVentePage;
                        const totalPages  = isPaginated ? Math.ceil(filteredByOld.length / FOLDERS_PER_PAGE) : 1;
                        const safePage    = Math.min(Math.max(currentPage, 1), totalPages || 1);
                        const pageEntries = isPaginated
                          ? filteredByOld.slice((safePage - 1) * FOLDERS_PER_PAGE, safePage * FOLDERS_PER_PAGE)
                          : filteredByOld;
                        return (
                          <>
                            {/* ── Pagination haut ── */}
                            {isPaginated && totalPages > 1 && (
                              <div className="flex items-center justify-center gap-1.5 pb-1" data-noclr>
                                <button
                                  onClick={() => setCurrentPage(p => Math.max(p - 1, 1))}
                                  disabled={safePage <= 1}
                                  className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors text-xs font-bold ${safePage <= 1 ? 'opacity-25 cursor-not-allowed' : darkMode ? 'hover:bg-white/10 text-gray-300' : 'hover:bg-sky-100 text-sky-700'}`}
                                ><ChevronLeft className="w-4 h-4" /></button>
                                {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
                                  <button key={p} onClick={() => setCurrentPage(p)}
                                    className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold transition-colors ${p === safePage ? 'bg-sky-500 text-white shadow' : darkMode ? 'hover:bg-white/10 text-gray-400' : 'hover:bg-sky-100 text-sky-700'}`}
                                  >{p}</button>
                                ))}
                                <button
                                  onClick={() => setCurrentPage(p => Math.min(p + 1, totalPages))}
                                  disabled={safePage >= totalPages}
                                  className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors text-xs font-bold ${safePage >= totalPages ? 'opacity-25 cursor-not-allowed' : darkMode ? 'hover:bg-white/10 text-gray-300' : 'hover:bg-sky-100 text-sky-700'}`}
                                ><ChevronRight className="w-4 h-4" /></button>
                              </div>
                            )}
                            {pageEntries.map(([tagLabel, gPhotos]) => {
                        const isCollapsed = !collapsedFolders[col.id]?.has(tagLabel);
                        const isFolderBeingDragged = draggingFolder?.tagLabel === tagLabel && draggingFolder?.fromColId === col.id;
                        const [bName, ts]    = tagLabel.split(' \u2022 ');
                        const gSel           = gPhotos.filter(p => selectedPhotos[col.id]?.has(p.id)).length;
                        const allSelected    = gPhotos.length > 0 && gSel === gPhotos.length;
                        const someSelected   = gSel > 0 && !allSelected;
                        const listingPhotos  = gPhotos.filter(ph => ph.photo_type !== 'colis');
                        const colisPhotos    = gPhotos.filter(ph => ph.photo_type === 'colis');

                        // Filtrage par recherche — masquer les non-matchés
                        const q = folderSearch.trim().toLowerCase();
                        const isMatch = !q || bName.toLowerCase().includes(q);

                        return (
                          <div
                            key={tagLabel}
                            data-folderid={tagLabel}
                            draggable
                            onDragStart={e => onFolderDragStart(e, tagLabel, col.id, gPhotos)}
                            onDragEnd={onFolderDragEnd}
                            onDragOverCapture={e => onFolderZoneDragOverCapture(e, tagLabel)}
                            onDragLeave={onFolderZoneDragLeave}
                            onDrop={e => onFolderZoneDrop(e, tagLabel, col.id)}
                            className={[
                              'rounded-xl overflow-hidden border transition-all duration-200',
                              isFolderBeingDragged ? 'opacity-40 scale-95' : '',
                              dragOverFolderTag === tagLabel ? 'ring-2 ring-emerald-400 scale-[1.01]' : '',
                              isMatch && q
                                ? darkMode
                                  ? 'border-blue-400 bg-blue-500/15 shadow-lg shadow-blue-500/20 scale-[1.02]'
                                  : 'border-blue-400 bg-blue-50 shadow-lg shadow-blue-200 scale-[1.02]'
                                : col.id === 'en_attente_reception' && isOlderThan20Days(tagLabel, gPhotos)
                                  ? darkMode
                                    ? 'border-red-500 bg-red-500/15 shadow-md shadow-red-500/20'
                                    : 'border-red-500 bg-red-50/60 shadow-md shadow-red-200'
                                  : darkMode ? 'border-amber-500/40 bg-amber-500/15' : 'border-amber-300 bg-amber-100/80',
                            ].join(' ')}
                          >
                            {/* En-tête du dossier */}
                            <div
                              className={[
                                'flex items-start gap-2 px-2.5 py-2.5 select-none',
                                'cursor-grab active:cursor-grabbing transition-colors',
                                darkMode ? 'hover:bg-amber-500/25' : 'hover:bg-amber-200/90',
                              ].join(' ')}
                              onClick={() => toggleFolder(col.id, tagLabel)}
                            >
                              {/* Checkbox dossier */}
                              <button
                                onClick={e => { e.stopPropagation(); toggleFolderSelection(col.id, gPhotos); }}
                                title={allSelected ? 'Désélectionner le dossier' : 'Sélectionner le dossier'}
                                className={[
                                  'flex-shrink-0 mt-0.5 w-5 h-5 rounded border-2 flex items-center justify-center transition-colors',
                                  allSelected
                                    ? 'bg-blue-500 border-blue-500'
                                    : someSelected
                                      ? 'bg-blue-200 border-blue-400'
                                      : darkMode ? 'border-gray-500 bg-transparent hover:border-blue-400' : 'border-gray-300 bg-white hover:border-blue-400',
                                ].join(' ')}
                              >
                                {allSelected && <Check className="w-3 h-3 text-white" />}
                                {someSelected && <div className="w-2 h-0.5 bg-blue-500 rounded" />}
                              </button>
                              <div className="flex-shrink-0 mt-0.5">
                                {isCollapsed
                                  ? <ChevronRight className="w-3.5 h-3.5 text-amber-500" />
                                  : <ChevronDown  className="w-3.5 h-3.5 text-amber-500" />
                                }
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-bold leading-tight break-words">{bName}</p>
                              </div>
                              <button
                                onClick={e => { e.stopPropagation(); openPhotoPopup(listingPhotos[0] || gPhotos[0], listingPhotos.length ? listingPhotos : gPhotos); }}
                                className={`p-1 rounded-lg transition-colors flex-shrink-0 ${darkMode ? 'hover:bg-white/10 text-gray-400' : 'hover:bg-amber-200 text-amber-700'}`}
                                title="Ouvrir le dossier pour glisser vers LeBonCoin"
                              >
                                <Clipboard className="w-3 h-3" />
                              </button>
                              <button
                                onClick={e => { e.stopPropagation(); downloadMultiple(listingPhotos.length ? listingPhotos : gPhotos); }}
                                disabled={downloading}
                                className={`p-1 rounded-lg transition-colors flex-shrink-0 ${darkMode ? 'hover:bg-white/10 text-gray-400' : 'hover:bg-amber-200 text-amber-700'}`}
                                title="Telecharger ce dossier"
                              >
                                <Download className="w-3 h-3" />
                              </button>
                              <button
                                onClick={e => { e.stopPropagation(); startFolderUpload(col.id, tagLabel, 'annonce'); }}
                                className={`p-1 rounded-lg transition-colors flex-shrink-0 ${darkMode ? 'hover:bg-white/10 text-gray-400' : 'hover:bg-amber-200 text-amber-700'}`}
                                title="Ajouter des photos à ce dossier"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                              {col.id === 'en_attente_reception' && (
                                <button
                                  onClick={e => { e.stopPropagation(); startFolderUpload(col.id, tagLabel, 'colis'); }}
                                  className={[
                                    'flex items-center gap-0.5 p-1 rounded-lg transition-colors flex-shrink-0 text-[10px] font-bold',
                                    colisPhotos.length > 0
                                      ? darkMode ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30' : 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                                      : darkMode ? 'bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 ring-1 ring-amber-400/60' : 'bg-amber-200/80 text-amber-800 hover:bg-amber-300 ring-1 ring-amber-400',
                                  ].join(' ')}
                                  title={colisPhotos.length > 0 ? `Photos du colis : ${colisPhotos.length} — en ajouter` : "Ajouter les photos du colis (preuve d'envoi)"}
                                >
                                  <Package className="w-3 h-3" />
                                  {colisPhotos.length > 0 && <span>{colisPhotos.length}</span>}
                                </button>
                              )}
                              <span className={`text-xs px-1.5 py-0.5 rounded-full font-mono flex-shrink-0 ${darkMode ? 'bg-amber-500/20 text-amber-300' : 'bg-amber-100 text-amber-700'}`}>
                                {listingPhotos.length}{gSel > 0 && <span className="text-blue-400 ml-0.5">·{gSel}</span>}
                              </span>
                            </div>
                            {!isCollapsed && (
                              <>
                                {listingPhotos.length > 0 && (
                                  <div className={`grid ${gridCls} gap-1 p-1.5 pt-0`}>
                                    {listingPhotos.map(photo => renderCard(col.id, photo, listingPhotos, true))}
                                  </div>
                                )}
                                {(col.id === 'en_attente_reception' || colisPhotos.length > 0) && (
                                  <div
                                    className={`mx-1.5 mb-1.5 mt-1 rounded-lg border border-dashed p-1.5 ${darkMode ? 'border-emerald-500/40 bg-emerald-500/5' : 'border-emerald-300 bg-emerald-50/60'}`}
                                    onDragOver={e => { if (Array.from(e.dataTransfer?.types || []).includes('Files')) { e.preventDefault(); e.stopPropagation(); } }}
                                    onDrop={e => {
                                      const imgs = Array.from(e.dataTransfer?.files || []).filter(f => f.type.startsWith('image/'));
                                      if (!imgs.length) return;
                                      e.preventDefault(); e.stopPropagation(); setDragOverFolderTag(null);
                                      uploadFilesDirect(imgs, { status: col.id, tag: tagLabel, photoType: 'colis', attenteSince: folderAttenteSince(col.id, tagLabel) });
                                    }}
                                  >
                                    <div className="flex items-center gap-1.5 px-0.5 pb-1">
                                      <Package className={`w-3 h-3 ${darkMode ? 'text-emerald-300' : 'text-emerald-600'}`} />
                                      <span className={`text-[11px] font-semibold ${darkMode ? 'text-emerald-300' : 'text-emerald-700'}`}>Colis en préparation</span>
                                      <span className={`text-[10px] font-mono ${subtext}`}>{colisPhotos.length}</span>
                                      {col.id === 'en_attente_reception' && (
                                        <button
                                          onClick={() => startFolderUpload(col.id, tagLabel, 'colis')}
                                          className={`ml-auto flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-md transition-colors ${darkMode ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30' : 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'}`}
                                        >
                                          <Plus className="w-3 h-3" /> Ajouter
                                        </button>
                                      )}
                                    </div>
                                    {colisPhotos.length > 0 ? (
                                      <div className={`grid ${gridCls} gap-1`}>
                                        {colisPhotos.map(photo => renderCard(col.id, photo, colisPhotos, true))}
                                      </div>
                                    ) : (
                                      <p className={`text-[11px] px-0.5 pb-0.5 ${subtext}`}>Aucune photo du colis — ajoute-les avant l'envoi (glisse-les ici ou utilise « Ajouter »).</p>
                                    )}
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        );
                      })}
                            {/* ── Pagination bas ── */}
                            {isPaginated && totalPages > 1 && (
                              <div className={`flex items-center justify-center gap-1.5 pt-1 pb-0.5`} data-noclr>
                                <button
                                  onClick={() => setCurrentPage(p => Math.max(p - 1, 1))}
                                  disabled={safePage <= 1}
                                  className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors text-xs font-bold
                                    ${safePage <= 1 ? 'opacity-25 cursor-not-allowed' : darkMode ? 'hover:bg-white/10 text-gray-300' : 'hover:bg-sky-100 text-sky-700'}`}
                                >
                                  <ChevronLeft className="w-4 h-4" />
                                </button>
                                {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
                                  <button
                                    key={p}
                                    onClick={() => setCurrentPage(p)}
                                    className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold transition-colors
                                      ${p === safePage
                                        ? 'bg-sky-500 text-white shadow'
                                        : darkMode ? 'hover:bg-white/10 text-gray-400' : 'hover:bg-sky-100 text-sky-700'}`}
                                  >
                                    {p}
                                  </button>
                                ))}
                                <button
                                  onClick={() => setCurrentPage(p => Math.min(p + 1, totalPages))}
                                  disabled={safePage >= totalPages}
                                  className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors text-xs font-bold
                                    ${safePage >= totalPages ? 'opacity-25 cursor-not-allowed' : darkMode ? 'hover:bg-white/10 text-gray-300' : 'hover:bg-sky-100 text-sky-700'}`}
                                >
                                  <ChevronRight className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                          </>
                        );
                      })()}

                      {/* ── Photos sans tag ── */}
                      {ungrouped.length > 0 && (() => {
                        const ugSel     = ungrouped.filter(p => selectedPhotos[col.id]?.has(p.id)).length;
                        const ugAll     = ungrouped.length > 0 && ugSel === ungrouped.length;
                        const ugSome    = ugSel > 0 && !ugAll;
                        const isUgDragging = draggingFolder?.tagLabel === '__ungrouped__' && draggingFolder?.fromColId === col.id;
                        return (
                          <div
                            draggable
                            data-folderid="__ungrouped__"
                            onDragStart={e => onFolderDragStart(e, '__ungrouped__', col.id, ungrouped)}
                            onDragEnd={onFolderDragEnd}
                            className={[
                              'rounded-xl overflow-hidden border transition-all duration-150',
                              isUgDragging ? 'opacity-40 scale-95' : '',
                              darkMode ? 'border-white/10 bg-white/5' : 'border-gray-200 bg-white/40',
                            ].join(' ')}
                          >
                            <div
                              className={`flex items-center gap-2 px-2.5 py-2 cursor-grab active:cursor-grabbing transition-colors ${darkMode ? 'hover:bg-white/10' : 'hover:bg-gray-50'}`}
                              onClick={() => toggleFolder(col.id, '__ungrouped__')}
                            >
                              {/* Checkbox */}
                              <button
                                onClick={e => { e.stopPropagation(); toggleFolderSelection(col.id, ungrouped); }}
                                title={ugAll ? 'Désélectionner' : 'Sélectionner tout'}
                                className={[
                                  'flex-shrink-0 w-5 h-5 rounded border-2 flex items-center justify-center transition-colors',
                                  ugAll ? 'bg-blue-500 border-blue-500' : ugSome ? 'bg-blue-200 border-blue-400' : darkMode ? 'border-gray-500 bg-transparent hover:border-blue-400' : 'border-gray-300 bg-white hover:border-blue-400',
                                ].join(' ')}
                                onMouseDown={e => e.stopPropagation()}
                              >
                                {ugAll && <Check className="w-3 h-3 text-white" />}
                                {ugSome && <div className="w-2 h-0.5 bg-blue-500 rounded" />}
                              </button>
                              {!collapsedFolders[col.id]?.has('__ungrouped__')
                                ? <ChevronRight className="w-3.5 h-3.5 flex-shrink-0 text-gray-400" />
                                : <ChevronDown  className="w-3.5 h-3.5 flex-shrink-0 text-gray-400" />
                              }
                              <span className={`text-xs font-medium flex-1 ${subtext}`}>Sans tag</span>
                              <button
                                onClick={e => { e.stopPropagation(); openPhotoPopup(ungrouped[0], ungrouped); }}
                                className={`p-1 rounded-lg transition-colors flex-shrink-0 ${darkMode ? 'hover:bg-white/10 text-gray-400' : 'hover:bg-gray-200 text-gray-500'}`}
                                title="Ouvrir pour glisser vers LeBonCoin"
                                onMouseDown={e => e.stopPropagation()}
                              >
                                <Clipboard className="w-3 h-3" />
                              </button>
                              <button
                                onClick={e => { e.stopPropagation(); downloadMultiple(ungrouped); }}
                                disabled={downloading}
                                className={`p-1 rounded-lg transition-colors flex-shrink-0 ${darkMode ? 'hover:bg-white/10 text-gray-400' : 'hover:bg-gray-200 text-gray-500'}`}
                                title="Télécharger les photos sans tag"
                                onMouseDown={e => e.stopPropagation()}
                              >
                                <Download className="w-3 h-3" />
                              </button>
                              <span className={`text-xs px-1.5 py-0.5 rounded-full font-mono ${darkMode ? 'bg-black/20 text-gray-300' : 'bg-gray-100 text-gray-500'}`}>
                                {ungrouped.length}{ugSel > 0 && <span className="text-blue-400 ml-0.5">·{ugSel}</span>}
                              </span>
                            </div>
                            {collapsedFolders[col.id]?.has('__ungrouped__') && (
                              <div className={`grid ${gridCls} gap-1 p-1.5 pt-0`}>
                                {ungrouped.map(photo => renderCard(col.id, photo, ungrouped, true))}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </>
                  ) : (
                    /* Vue grille simple */
                    <div className={`grid ${gridCls} gap-2`}>
                      {colPhotos.map(photo => renderCard(col.id, photo, colPhotos))}
                    </div>
                  )}
                </div>
                )} {/* fin !isColCollapsed */}
              </div>
            );
          }; // fin renderCol
          const leftCols = mainCols.filter(c => c.id !== 'en_attente_reception');
          const attenteCol = mainCols.find(c => c.id === 'en_attente_reception');
          return (
            <>
              {/* Desktop : 2 grandes colonnes + colonne droite compacte (en attente + vendu) */}
              <div className="hidden sm:grid sm:grid-cols-[minmax(220px,1fr)_minmax(220px,1fr)_minmax(220px,1fr)] gap-4 items-start pr-1">
                {leftCols.map(col => renderCol(col))}
                <div className="flex flex-col gap-4">
                  {attenteCol && renderCol(attenteCol)}
                  {venduCol && renderCol(venduCol)}
                </div>
              </div>
              {/* Mobile : colonne active uniquement */}
              <div className="sm:hidden">
                {renderCol(COLUMNS.find(c => c.id === mobileCol) || COLUMNS[0])}
              </div>
            </>
          );
        })()}
      </div>

      {/* ── Lightbox ── */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-black/95 backdrop-blur-sm"
          onClick={closeLightbox}
          onWheel={e => { e.preventDefault(); lightboxNav(e.deltaY > 0 ? 1 : -1); }}
        >
          <div className="flex items-center justify-between px-4 py-3 flex-shrink-0" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-2">
              <button onClick={closeLightbox} className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors">
                <X className="w-5 h-5" />
              </button>
              {lightbox.siblingPhotos.length > 1 && (
                <span className="text-sm text-gray-400">{lightbox.index + 1} / {lightbox.siblingPhotos.length}</span>
              )}
            </div>
            <div className="flex-1 mx-4 min-w-0 text-center">
              {lightbox.photo.game_tag && (
                <p className="text-sm text-gray-300 truncate">
                  {baseGameName(lightbox.photo.game_tag)}
                  {lightbox.photo.game_tag.includes(' \u2022 ') && (
                    <span className="text-gray-500 ml-2 text-xs">{lightbox.photo.game_tag.split(' \u2022 ')[1]}</span>
                  )}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={e => { e.stopPropagation(); downloadSingle(lightbox.photo); }}
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors"
                title="Telecharger"
              >
                <Download className="w-5 h-5" />
              </button>
              <button
                onClick={e => { e.stopPropagation(); setPendingDelete({ photos: [lightbox.photo] }); }}
                className="w-9 h-9 rounded-xl bg-red-500/70 hover:bg-red-600 flex items-center justify-center text-white transition-colors"
                title="Supprimer"
              >
                <Trash2 className="w-5 h-5" />
              </button>
            </div>
          </div>
          <div className="flex-1 flex items-center justify-center relative min-h-0 px-10 sm:px-16"
            onClick={e => e.stopPropagation()}
            onTouchStart={e => { swipeTouchX.current = e.touches[0].clientX; }}
            onTouchEnd={e => {
              if (swipeTouchX.current === null) return;
              const dx = e.changedTouches[0].clientX - swipeTouchX.current;
              swipeTouchX.current = null;
              if (Math.abs(dx) > 40) lightboxNav(dx < 0 ? 1 : -1);
            }}
          >
            {lightbox.siblingPhotos.length > 1 && (
              <button onClick={() => lightboxNav(-1)} className="absolute left-1 sm:left-3 w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors z-10">
                <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" />
              </button>
            )}
            <img
              src={lightbox.photo.image_url}
              alt={lightbox.photo.game_tag || 'photo'}
              className="max-w-full max-h-full object-contain rounded-xl shadow-2xl transition-transform duration-300"
              style={{ transform: `rotate(${lightbox.displayRotation ?? lightbox.rotation}deg)`, maxHeight: 'calc(100vh - 160px)' }}
              draggable={false}
            />
            {lightbox.siblingPhotos.length > 1 && (
              <button onClick={() => lightboxNav(1)} className="absolute right-1 sm:right-3 w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors z-10">
                <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6 rotate-180" />
              </button>
            )}
          </div>
          <div className="flex items-center justify-center gap-4 px-4 py-4 flex-shrink-0" onClick={e => e.stopPropagation()}>
            <button onClick={() => rotateLightbox(-90)} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-sm font-medium transition-colors">
              <RotateCcw className="w-4 h-4" /> Gauche
            </button>
            <span className="text-gray-500 text-xs font-mono w-10 text-center">{lightbox.rotation}°</span>
            <button onClick={() => rotateLightbox(90)} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-sm font-medium transition-colors">
              Droite <RotateCw className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ── Sélecteur de fichiers caché (ajout à un dossier précis) ── */}
      <input ref={folderFileRef} type="file" multiple accept="image/*" className="hidden" onChange={onFolderFileChange} />

      {/* ── Vérification du classement automatique ── */}
      {reviewBatch && (() => {
        const b = reviewBatch;
        const itemById = Object.fromEntries(b.items.map(i => [i.id, i]));
        const groups = b.groups.filter(g => g.itemIds.length > 0);
        const approx = b.items.filter(i => i.source !== 'exif').length;
        const gapLabel = b.gap >= 60 ? `${Math.floor(b.gap / 60)} min${b.gap % 60 ? ` ${b.gap % 60} s` : ''}` : `${b.gap} s`;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-2 sm:p-4">
            <div className={`rounded-2xl shadow-2xl w-full max-w-5xl max-h-[94vh] flex flex-col ${cardBg}`}>
              {/* En-tête */}
              <div className={`px-4 sm:px-5 pt-4 pb-3 border-b ${darkMode ? 'border-gray-700' : 'border-gray-100'}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-bold text-base sm:text-lg">Vérifie le classement</h3>
                    <p className={`text-xs sm:text-sm mt-0.5 ${subtext}`}>
                      {b.items.length} photo{b.items.length > 1 ? 's' : ''} · {groups.length} groupe{groups.length > 1 ? 's' : ''} détecté{groups.length > 1 ? 's' : ''} d'après l'heure de prise de vue. Nomme chaque jeu, et glisse les photos d'un groupe à l'autre pour corriger. Un groupe sans nom reste sans tag.
                    </p>
                  </div>
                  <button onClick={reviewCancel} className={`p-1.5 rounded-lg flex-shrink-0 ${btnGhost}`} title="Annuler"><X className="w-4 h-4" /></button>
                </div>
                <div className="mt-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                  <label className={`text-xs font-medium whitespace-nowrap ${subtext}`}>Nouveau jeu si plus de <span className="font-bold text-blue-500">{gapLabel}</span> entre deux photos</label>
                  <input
                    type="range" min="5" max="600" step="5" value={b.gap}
                    onChange={e => reviewSetGap(+e.target.value)}
                    className="flex-1 accent-blue-500"
                  />
                </div>
                {approx > 0 && (
                  <p className={`text-[11px] mt-1.5 ${darkMode ? 'text-amber-300' : 'text-amber-600'}`}>
                    {approx} photo{approx > 1 ? 's' : ''} sans heure de prise de vue précise (date du fichier utilisée) : le regroupement peut être moins fiable.
                  </p>
                )}
              </div>

              {/* Groupes */}
              <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3">
                {groups.map((g, gi) => {
                  const its = g.itemIds.map(id => itemById[id]);
                  const isOver = reviewDrag && reviewDrag.over === g.id;
                  return (
                    <div
                      key={g.id}
                      onDragOver={e => { if (!reviewDrag) return; e.preventDefault(); if (reviewDrag.over !== g.id) setReviewDrag(d => d ? { ...d, over: g.id } : d); }}
                      onDrop={e => { e.preventDefault(); if (reviewDrag) reviewDropItem(reviewDrag.itemId, g.id); }}
                      className={`rounded-xl border p-2.5 sm:p-3 transition-colors ${isOver ? 'border-blue-500 ring-2 ring-blue-500/40 ' : ''}${darkMode ? 'border-gray-700 bg-gray-900/40' : 'border-gray-200 bg-gray-50/70'}`}
                    >
                      <div className="flex items-center gap-2 mb-2">
                        <span className="w-6 h-6 rounded-full bg-blue-500 text-white text-xs font-bold flex items-center justify-center flex-shrink-0">{gi + 1}</span>
                        <div className="relative flex-1 min-w-[160px]">
                          <input
                            type="text" value={g.name} placeholder="Nom du jeu (vide = sans tag)"
                            onChange={e => { reviewSetName(g.id, e.target.value); setReviewSuggestFor(g.id); }}
                            onFocus={() => setReviewSuggestFor(g.id)}
                            onBlur={() => setReviewSuggestFor(cur => (cur === g.id ? null : cur))}
                            onKeyDown={e => { if (e.key === 'Escape') setReviewSuggestFor(null); }}
                            autoComplete="off"
                            className={`w-full text-sm px-3 py-1.5 rounded-lg border outline-none ${inputCls}`}
                          />
                          {reviewSuggestFor === g.id && (() => {
                            const q = g.name.trim().toLowerCase();
                            const sugg = gamesList.filter(n => n.toLowerCase().includes(q) && n.toLowerCase() !== q).slice(0, 8);
                            if (sugg.length === 0) return null;
                            return (
                              <div className={`absolute left-0 right-0 top-full mt-1 z-20 rounded-xl border shadow-xl overflow-hidden max-h-56 overflow-y-auto ${darkMode ? 'bg-gray-800 border-gray-600' : 'bg-white border-gray-200'}`}>
                                {sugg.map(n => (
                                  <button
                                    key={n} type="button"
                                    onMouseDown={e => { e.preventDefault(); reviewSetName(g.id, n); setReviewSuggestFor(null); }}
                                    className={`w-full text-left text-sm px-3 py-2 transition-colors ${darkMode ? 'hover:bg-gray-700 text-gray-100' : 'hover:bg-blue-50 text-gray-800'}`}
                                  >{n}</button>
                                ))}
                              </div>
                            );
                          })()}
                        </div>
                      </div>
                      <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-1.5">
                        {its.map(it => (
                          <div
                            key={it.id} draggable
                            onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', String(it.id)); } catch {} setReviewDrag({ itemId: it.id, over: null }); }}
                            onDragEnd={() => setReviewDrag(null)}
                            className={`relative group rounded-lg overflow-hidden aspect-square cursor-grab active:cursor-grabbing transition-opacity ${reviewDrag && reviewDrag.itemId === it.id ? 'opacity-40' : ''}`}
                            title={`${it.file.name} — ${formatClock(it.time)}`}
                          >
                            <img src={it.url} alt="" className="w-full h-full object-cover" loading="lazy" draggable={false} />
                            <span className="absolute bottom-0 left-0 right-0 bg-black/55 text-white text-[9px] text-center py-px">{formatClock(it.time)}</span>
                            <button
                              onClick={() => reviewRemoveItem(it.id)}
                              className="absolute top-0.5 right-0.5 p-0.5 rounded-full bg-black/60 hover:bg-red-500 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                              title="Ne pas envoyer cette photo"
                            ><X className="w-3 h-3" /></button>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
                {reviewDrag && (
                  <div
                    onDragOver={e => { e.preventDefault(); if (reviewDrag.over !== 'new') setReviewDrag(d => d ? { ...d, over: 'new' } : d); }}
                    onDrop={e => { e.preventDefault(); reviewDropItem(reviewDrag.itemId, 'new'); }}
                    className={`rounded-xl border-2 border-dashed py-4 text-center text-sm font-medium transition-colors ${reviewDrag.over === 'new' ? 'border-blue-500 bg-blue-500/10 text-blue-500' : (darkMode ? 'border-gray-600 text-gray-400' : 'border-gray-300 text-gray-500')}`}
                  >
                    <Plus className="w-4 h-4 inline -mt-0.5 mr-1" />Glisser ici pour créer un nouveau groupe
                  </div>
                )}
                {groups.length === 0 && <p className={`text-sm text-center py-8 ${subtext}`}>Plus aucune photo à envoyer.</p>}
              </div>

              {/* Pied */}
              <div className={`px-4 sm:px-5 py-3 border-t flex gap-3 ${darkMode ? 'border-gray-700' : 'border-gray-100'}`}>
                <button onClick={reviewCancel} className={`flex-1 sm:flex-none sm:px-6 py-2.5 rounded-xl font-medium text-sm transition-colors ${btnGhost}`}>Annuler</button>
                <button
                  onClick={validerBatch} disabled={b.items.length === 0}
                  className="flex-1 py-2.5 rounded-xl font-semibold text-sm bg-blue-500 hover:bg-blue-600 disabled:opacity-40 text-white transition-colors"
                >
                  Envoyer {b.items.length} photo{b.items.length > 1 ? 's' : ''}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── Modale suppression ── */}
      {pendingDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className={`rounded-2xl shadow-2xl p-6 max-w-sm w-full space-y-4 ${cardBg}`}>
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
                <Trash2 className="w-5 h-5 text-red-500" />
              </div>
              <div>
                <h3 className="font-bold text-base">Supprimer définitivement ?</h3>
                <p className={`text-sm mt-1 ${subtext}`}>
                  {pendingDelete.photos.length > 1
                    ? `Ces ${pendingDelete.photos.length} photos seront supprimées et ne pourront pas être récupérées.`
                    : 'Cette photo sera supprimée et ne pourra pas être récupérée.'
                  }
                </p>
              </div>
            </div>
            {pendingDelete.photos.length === 1 && (
              <img src={pendingDelete.photos[0].image_url} alt="" className="w-full h-32 object-cover rounded-xl" />
            )}
            {pendingDelete.photos.length > 1 && (
              <div className="flex gap-1 overflow-hidden rounded-xl">
                {pendingDelete.photos.slice(0, 4).map(p => <img key={p.id} src={p.image_url} alt="" className="flex-1 h-20 object-cover" />)}
                {pendingDelete.photos.length > 4 && (
                  <div className={`flex-1 h-20 flex items-center justify-center text-sm font-bold ${darkMode ? 'bg-gray-700 text-gray-300' : 'bg-gray-100 text-gray-500'}`}>
                    +{pendingDelete.photos.length - 4}
                  </div>
                )}
              </div>
            )}
            <div className="flex gap-3">
              <button onClick={() => setPendingDelete(null)} className={`flex-1 py-2.5 rounded-xl font-medium text-sm transition-colors ${btnGhost}`}>
                Annuler
              </button>
              <button onClick={confirmDelete} className="flex-1 py-2.5 rounded-xl font-medium text-sm bg-red-500 hover:bg-red-600 text-white transition-colors">
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modale vente ── */}
      {pendingSale && (
        <div role="dialog" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className={`rounded-2xl shadow-2xl p-6 max-w-sm w-full space-y-4 ${cardBg}`}>
            <div>
              <h3 className="font-bold text-base">Enregistrer la vente ?</h3>
              <p className={`text-sm mt-1 ${subtext}`}>Le jeu passe en « En attente reception ».</p>
            </div>
            <img src="/vente.png" alt="" width="720" height="238" className="w-full h-auto select-none pointer-events-none" />
            <div className="space-y-2 max-h-52 overflow-y-auto">
              {pendingSale.games.map((name, i) => (
                <label key={name} className="flex items-center gap-2">
                  <span className="flex-1 min-w-0 truncate text-sm font-semibold">{name}</span>
                  <input
                    type="text" inputMode="decimal" autoFocus={i === 0}
                    value={salePrices[name] || ''}
                    onChange={e => setSalePrices(prev => ({ ...prev, [name]: e.target.value }))}
                    onKeyDown={e => { if (e.key === 'Enter') confirmSale(); }}
                    placeholder="Prix"
                    className={`w-24 px-3 py-2 text-sm rounded-lg border outline-none ${inputCls}`}
                  />
                  <span className={`text-sm ${subtext}`}>€</span>
                </label>
              ))}
              <p className={`text-xs ${subtext}`}>Prix vide : le jeu est déplacé sans créer de vente.</p>
            </div>
            <div className="flex gap-3">
              <button onClick={() => setPendingSale(null)} className={`flex-1 py-2.5 rounded-xl font-medium text-sm transition-colors ${btnGhost}`}>
                Annuler
              </button>
              <button onClick={confirmSale} disabled={savingSale} className="flex-1 py-2.5 rounded-xl font-medium text-sm bg-blue-500 hover:bg-blue-600 text-white transition-colors disabled:opacity-50">
                {pendingSale.games.some(n => String(salePrices[n] || '').trim()) ? 'Vendre et déplacer' : 'Déplacer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Toast ── */}
      {toast && (
        <div
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-xl shadow-xl font-medium text-sm flex items-center gap-2 max-w-sm text-center text-white transition-all"
          style={toast.color ? { backgroundColor: toast.color } : {}}
        >
          {!toast.color && (
            <span className={`absolute inset-0 rounded-xl ${toast.type === 'error' ? 'bg-red-500' : toast.type === 'success' ? 'bg-green-500' : darkMode ? 'bg-gray-700' : 'bg-gray-800'}`} />
          )}
          <span className="relative flex items-center gap-2">
            {toast.type === 'success' && <Check className="w-4 h-4 flex-shrink-0" />}
            {toast.type === 'error'   && <X     className="w-4 h-4 flex-shrink-0" />}
            {toast.message}
          </span>
        </div>
      )}
    </div>
  );
}

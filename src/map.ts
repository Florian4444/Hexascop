// Carte à plat : fond MapLibre sombre (sans clé) + aplats de couleur deck.gl (choroplèthe).
import maplibregl from 'maplibre-gl';
import type { StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { MapboxOverlay } from '@deck.gl/mapbox';
import { GeoJsonLayer, PathLayer } from '@deck.gl/layers';
import type { Feature, Geometry } from 'geojson';
import type { RGB } from './oklch';
import { ACCENT, INDISPO_RGB } from './scale';

export const SEUIL_ZOOM_COMMUNES = 7;
/** Zoom à partir duquel les communes d'au moins 10 000 habitants sont découpées en IRIS (indicateurs disponibles à ce niveau). */
export const SEUIL_ZOOM_IRIS = 10.5;
export const VUE_FRANCE = { center: [2.45, 46.35] as [number, number], zoom: 5.25 };

/** Marges de la carte pour que la France reste dans la zone libre entre les panneaux. */
export function marges() {
  const w = window.innerWidth;
  if (w < 720) return { top: 230, bottom: 130, left: 0, right: 0 };
  return { top: 70, bottom: 60, left: Math.min(380, w * 0.26), right: Math.min(320, w * 0.22) };
}

const PIXEL_RATIO = Math.min(window.devicePixelRatio || 1, 2);
const STYLE_URL = 'https://basemaps.cartocdn.com/gl/dark-matter-nolabels-gl-style/style.json';
const STYLE_LIBELLES_URL = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';
/** Noms de lieux repris du style complet : villes, bourgs et villages (même source de tuiles que le fond). */
const LIBELLES = /^place_(city|capital|town|villages)/;
/** Premier calque de noms : les aplats deck.gl sont insérés dessous, les noms restent lisibles par-dessus. */
export let premierLibelle: string | undefined;

/** Recolore le fond CARTO Dark Matter en bleu nuit, discret sous les aplats. */
// Les styles sont demandés dès l'évaluation du module (et préchargés par index.html), en parallèle des données.
// Le fond de carte vient d'un service tiers : bloqueur de publicité, réseau filtré ou panne ne doivent pas empêcher
// d'afficher les données. Sans réponse en quelques secondes, la carte part sur un fond uni (aplats seuls, sans noms).
const DELAI_STYLE_MS = 8000;
const lireStyle = (url: string): Promise<StyleSpecification> =>
  fetch(url, { signal: AbortSignal.timeout?.(DELAI_STYLE_MS) }).then((r) => {
    if (!r.ok) throw new Error(`fond de carte : ${r.status}`);
    return r.json();
  });
/** Fond uni de secours : la carte reste utilisable (aplats, contours, recherche), seuls les noms de lieux manquent. */
export const STYLE_SECOURS: StyleSpecification = {
  version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#0a1428' } }],
};
/** Fond de carte de secours utilisé (service du fond injoignable). */
export let fondDeSecours = false;
const styleBrut: Promise<StyleSpecification | null> = lireStyle(STYLE_URL).catch((e) => { console.warn(e); return null; });
const styleLibelles: Promise<StyleSpecification | null> = lireStyle(STYLE_LIBELLES_URL).catch(() => null);

export async function styleBleuNuit(): Promise<StyleSpecification> {
  const brut = await styleBrut;
  if (!brut?.layers || !brut.sources) {
    fondDeSecours = true;
    return structuredClone(STYLE_SECOURS);
  }
  const style = structuredClone(brut);
  const lib = await styleLibelles;
  delete style.sprite;
  if (lib?.glyphs) {
    style.glyphs = lib.glyphs;
    for (const l of lib.layers) {
      if (l.type !== 'symbol' || !LIBELLES.test(l.id) || (l as any).source !== Object.keys(style.sources)[0]) continue;
      const layout = { ...(l as any).layout };
      delete layout['icon-image']; // pas de planche de pictogrammes : texte seul
      // Noms en français (le style d'origine privilégie l'anglais).
      layout['text-field'] = ['coalesce', ['get', 'name:fr'], ['get', 'name']];
      style.layers.push({ ...l, layout, paint: { 'text-color': '#eef2fa', 'text-halo-color': 'rgba(8,14,30,0.92)', 'text-halo-width': 1.6, 'text-halo-blur': 0.4 } } as any);
      premierLibelle ??= l.id;
    }
  } else delete style.glyphs;
  for (const l of style.layers) {
    const p = (l as any).paint ?? ((l as any).paint = {});
    if (l.type === 'background') p['background-color'] = '#0a1428';
    else if (l.id.startsWith('water')) { if (l.type === 'fill') p['fill-color'] = '#081022'; }
    else if (l.type === 'fill') { p['fill-color'] = '#0f1b33'; p['fill-opacity'] = 0.6; }
    else if (l.type === 'line') {
      if (/boundary/.test(l.id)) { p['line-color'] = '#2a3a5c'; }
      else { p['line-color'] = '#16233f'; p['line-opacity'] = 0.55; }
    }
  }
  return style;
}

export interface Unite {
  code: string;
  nom: string;
  rav: number | null;
  ecart: number | null;
  fragile: number | null;
  /** Couleur calculée selon l'indicateur. */
  rgb: RGB;
  /** Hors des critères de recherche ou de la classe choisie dans la légende : estompée. */
  estompe?: boolean;
}

export type Props = { code: string; u?: Unite };
/** Niveau d'une unité de la carte. */
export type Niveau = 'region' | 'departement' | 'epci' | 'hexagone' | 'commune' | 'iris';
/** Niveau choisi : automatique (départements puis communes au zoom) ou imposé. */
export type ModeNiveau = 'auto' | 'region' | 'departement' | 'epci' | 'hexagone';
export type F = Feature<Geometry, Props>;

export interface CarteCallbacks {
  onHover: (f: F | null, x: number, y: number, niveau: Niveau) => void;
  onClick: (f: F, niveau: Niveau) => void;
  onView: (zoom: number, bounds: [number, number, number, number]) => void;
}

export class Carte {
  map!: maplibregl.Map;
  overlay!: MapboxOverlay;
  private deps: F[] = [];
  private regions: F[] = [];
  private epcis: F[] = [];
  /** Grille d'hexagones affichée (sa taille dépend du zoom) ; l'identifiant du calque change avec elle. */
  private hexagones: { id: string; f: F[] } = { id: '', f: [] };
  /** Quartiers IRIS par département, et indicateur affiché disponible à ce niveau. */
  private iris = new Map<string, F[]>();
  irisActif = false;
  /** Niveau affiché : automatique, ou région, département, intercommunalité quel que soit le zoom. */
  mode: ModeNiveau = 'auto';
  /** Communes par lot (départements chargés ensemble) : un calque par lot, dont les données ne changent plus
   *  (deck.gl ne triangule que le lot ajouté), et peu de calques à dessiner à chaque image. */
  private communes = new Map<string, F[]>();
  private parCode = new Map<string, F>();
  private emprise = new Map<string, [number, number, number, number]>();
  /** Version des valeurs appliquée à chaque calque de communes : seuls les lots à l'écran sont recalculés,
   *  les autres le seront quand ils y reviendront. */
  private versionAppliquee = new Map<string, number>();
  private version = 0;
  private selection: string[] = [];
  private reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(private el: HTMLElement, private cb: CarteCallbacks) {}

  async init() {
    const style = await styleBleuNuit();
    const mobile = window.innerWidth < 720;
    this.map = new maplibregl.Map({
      container: this.el,
      style,
      center: VUE_FRANCE.center,
      zoom: mobile ? VUE_FRANCE.zoom - 0.9 : VUE_FRANCE.zoom,
      // Carte à plat : ni inclinaison ni rotation.
      pitch: 0,
      bearing: 0,
      maxPitch: 0,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      minZoom: 3.5,
      maxZoom: 12,
      attributionControl: { compact: true },
      canvasContextAttributes: { antialias: true },
      // Écrans très denses (téléphones à ×3) : rendu plafonné à ×2, imperceptible mais 2,25 fois moins de pixels.
      pixelRatio: PIXEL_RATIO,
    } as any);
    this.map.setPadding(marges());
    this.map.touchZoomRotate.disableRotation();
    this.map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    this.overlay = new MapboxOverlay({ interleaved: true, layers: [], useDevicePixels: PIXEL_RATIO });
    this.map.addControl(this.overlay as any);
    // Inutile d'attendre les tuiles du fond (événement « load ») : les aplats s'affichent dès que le style est prêt.
    await new Promise<void>((res) => (this.map.isStyleLoaded() ? res() : this.map.once('style.load', () => res())));
    if (import.meta.env.DEV || location.search.includes('mesure')) (window as any).__carte = this; // banc de mesure
    const emit = () => {
      this.cb.onView(this.map.getZoom(), this.zoneUtile());
      this.render();
    };
    this.map.on('moveend', emit);
    this.map.on('zoomend', emit);
    emit();
  }

  get zoom() { return this.map.getZoom(); }

  setDepartements(f: F[]) { this.deps = f; this.version++; this.render(); }
  setRegions(f: F[]) { this.regions = f; this.version++; this.render(); }
  setEpcis(f: F[]) { this.epcis = f; this.version++; this.render(); }
  ajouterIris(dep: string, f: F[]) { if (!this.iris.has(dep)) { this.iris.set(dep, f); this.render(); } }
  setIrisActif(b: boolean) { if (b !== this.irisActif) { this.irisActif = b; this.render(); } }
  setHexagones(id: string, f: F[]) { this.hexagones = { id, f }; this.version++; this.render(); }
  setMode(m: ModeNiveau) { this.mode = m; this.render(); }
  /** Niveau effectivement affiché au zoom courant. */
  get niveauAffiche(): Niveau {
    if (this.mode !== 'auto') return this.mode;
    return this.zoom >= SEUIL_ZOOM_COMMUNES && this.communes.size > 0 ? 'commune' : 'departement';
  }
  ajouterCommunes(lot: string, f: F[]) {
    if (this.communes.has(lot) || !f.length) return;
    this.communes.set(lot, f);
    for (const x of f) this.parCode.set(x.properties.code, x);
    this.emprise.set(lot, emprise(f));
    this.versionAppliquee.set(lot, this.version);
    this.render();
  }
  get nbCommunes() { let n = 0; for (const f of this.communes.values()) n += f.length; return n; }
  /** Les valeurs (u) ont changé : deck.gl recalcule les couleurs des calques à l'écran.
   *  Pas de transition animée : couper ou relancer une transition deck.gl en cours de route effaçait les couleurs
   *  (curseurs), et chaque relance relisait les tampons du GPU. */
  refresh() { this.version++; this.render(); }

  /** Communes mises en évidence (fiche ouverte, comparaison). */
  setSelection(codes: string[]) { this.selection = codes; this.render(); }

  /** Cadre une emprise [ouest, sud, est, nord] dans l'espace libre, quelle que soit la taille d'écran
   *  (les marges de la carte, panneaux et légende, s'ajoutent à ce léger retrait). */
  cadrer(b: [number, number, number, number], anime = true) {
    this.map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 8, duration: anime && !this.reduceMotion ? 900 : 0 });
  }
  cadrerFrance(anime = true) { this.cadrer([-5.2, 41.3, 9.6, 51.1], anime); }

  flyTo(center: [number, number], zoom: number) {
    const opts = { center, zoom, speed: 0.9, curve: 1.5 };
    if (this.reduceMotion) this.map.jumpTo(opts);
    else this.map.flyTo(opts);
  }

  private layer(id: string, data: F[], niveau: Niveau, visible: boolean, version = this.version) {
    return new GeoJsonLayer<Props>({
      id,
      data: data as any,
      visible,
      filled: true,
      // Fin liseré entre communes pour lire les limites (couleur fixe : jamais recalculé).
      stroked: niveau !== 'region' && niveau !== 'departement',
      getLineColor: [10, 20, 40, 150],
      lineWidthUnits: 'pixels',
      getLineWidth: 0.5,
      pickable: true,
      autoHighlight: true,
      highlightColor: [...ACCENT, 200],
      getFillColor: (f: any) => [...(f.properties.u?.rgb ?? INDISPO_RGB), f.properties.u?.estompe ? 60 : 240] as [number, number, number, number],
      updateTriggers: { getFillColor: version },
      onHover: (info: any) => this.cb.onHover(info.object ?? null, info.x, info.y, niveau),
      onClick: (info: any) => info.object && this.cb.onClick(info.object, niveau),
      beforeId: premierLibelle,
    } as any);
  }

  /** Emprise géographique de l'écran (sert au chargement et à l'affichage des communes). */
  zoneUtile(): [number, number, number, number] {
    // Dimensions tenues par MapLibre (lire clientWidth forcerait un recalcul de mise en page).
    const { width: W, height: H } = (this.map as any).transform as { width: number; height: number };
    let w = 180, s = 90, e = -180, n = -90;
    for (const fx of [0, 1]) for (const y of [0, H]) {
      const p = this.map.unproject([fx * W, y]);
      w = Math.min(w, p.lng); e = Math.max(e, p.lng); s = Math.min(s, p.lat); n = Math.max(n, p.lat);
    }
    return [w, s, e, n];
  }

  /** Calques de communes affichés : lots qui touchent la zone utile (avec une marge d'un quart). */
  private departementsAffiches(communesVisibles: boolean): Set<string> {
    const out = new Set<string>();
    if (!communesVisibles) return out;
    const [w, s, e, n] = this.zoneUtile();
    const mx = (e - w) / 4, my = (n - s) / 4;
    for (const [dep, b] of this.emprise) if (b[0] < e + mx && b[2] > w - mx && b[1] < n + my && b[3] > s - my) out.add(dep);
    return out;
  }

  private versionCalque(dep: string, affiche: boolean) {
    if (affiche) this.versionAppliquee.set(dep, this.version);
    return this.versionAppliquee.get(dep)!;
  }

  render() {
    if (!this.overlay) return;
    const communes = this.mode === 'auto' && this.zoom >= SEUIL_ZOOM_COMMUNES && this.communes.size > 0;
    const affiches = this.departementsAffiches(communes);
    const contours = new GeoJsonLayer({
      id: 'contours-dep',
      data: this.deps as any,
      visible: this.mode !== 'region',
      filled: false,
      stroked: true,
      getLineColor: [10, 20, 40, 230],
      lineWidthMinPixels: 1.2,
      beforeId: premierLibelle,
    } as any);
    // Contour de la sélection (fiche ouverte, comparaison).
    const sel = this.zoom >= SEUIL_ZOOM_COMMUNES ? this.selection.map((c) => this.parCode.get(c)).filter((f): f is F => !!f) : [];
    const chemins: { path: number[][] }[] = [];
    for (const f of sel) {
      const g = f.geometry as any;
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      for (const poly of polys) chemins.push({ path: poly[0] });
    }
    const selection = new PathLayer({
      id: 'selection',
      data: chemins,
      getPath: (d: any) => d.path,
      getColor: [...ACCENT, 255],
      getWidth: 3,
      widthUnits: 'pixels',
      jointRounded: true,
      beforeId: premierLibelle,
    } as any);
    this.overlay.setProps({
      layers: [
        this.layer('regions', this.regions, 'region', this.mode === 'region'),
        this.layer('departements', this.deps, 'departement', this.mode === 'departement' || (this.mode === 'auto' && !communes)),
        this.layer('epcis', this.epcis, 'epci', this.mode === 'epci'),
        ...(this.hexagones.id ? [this.layer(`hexagones-${this.hexagones.id}`, this.hexagones.f, 'hexagone', this.mode === 'hexagone')] : []),
        ...[...this.communes].map(([dep, f]) => this.layer(`communes-${dep}`, f, 'commune', affiches.has(dep), this.versionCalque(dep, affiches.has(dep)))),
        ...[...this.iris].map(([dep, f]) => this.layer(`iris-${dep}`, f, 'iris', communes && this.irisActif && this.zoom >= SEUIL_ZOOM_IRIS)),
        contours,
        new GeoJsonLayer({
          id: 'contours-reg', data: this.regions as any, visible: this.mode === 'region', filled: false, stroked: true,
          getLineColor: [10, 20, 40, 255], lineWidthMinPixels: 2.2, beforeId: premierLibelle,
        } as any),
        selection,
      ],
    });
  }
}

function emprise(f: F[]): [number, number, number, number] {
  let w = 180, s = 90, e = -180, n = -90;
  const visite = (c: any) => {
    if (typeof c[0] === 'number') { if (c[0] < w) w = c[0]; if (c[0] > e) e = c[0]; if (c[1] < s) s = c[1]; if (c[1] > n) n = c[1]; }
    else for (const x of c) visite(x);
  };
  for (const x of f) visite((x.geometry as any).coordinates);
  return [w, s, e, n];
}

export type { RGB };

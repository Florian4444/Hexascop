// Carte 3D : fond MapLibre sombre (sans clé) + calques deck.gl extrudés.
import maplibregl from 'maplibre-gl';
import type { StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { MapboxOverlay } from '@deck.gl/mapbox';
import { GeoJsonLayer, PathLayer } from '@deck.gl/layers';
import type { Feature, Geometry } from 'geojson';
import type { RGB } from './oklch';
import { ACCENT, ECHELLE, INDISPO_RGB } from './scale';

export const SEUIL_ZOOM_COMMUNES = 7;
export const VUE_FRANCE = { center: [2.45, 46.35] as [number, number], zoom: 5.25, pitch: 56, bearing: -12 };

/** Marges de la carte pour que la France reste dans la zone libre entre les panneaux. */
export function marges() {
  const w = window.innerWidth;
  if (w < 720) return { top: 230, bottom: 130, left: 0, right: 0 };
  return { top: 70, bottom: 60, left: Math.min(380, w * 0.26), right: Math.min(320, w * 0.22) };
}

const PIXEL_RATIO = Math.min(window.devicePixelRatio || 1, 2);
const STYLE_URL = 'https://basemaps.cartocdn.com/gl/dark-matter-nolabels-gl-style/style.json';

/** Recolore le fond CARTO Dark Matter en bleu nuit, discret sous les colonnes. */
// Le style est demandé dès l'évaluation du module (et préchargé par index.html), en parallèle des données.
const styleBrut: Promise<StyleSpecification> = fetch(STYLE_URL).then((r) => r.json());

async function styleBleuNuit(): Promise<StyleSpecification> {
  const style = structuredClone(await styleBrut);
  // Fond sans étiquettes ni pictogrammes : planche de sprites et polices inutiles (trois requêtes de moins).
  if (!style.layers.some((l) => l.type === 'symbol')) { delete style.sprite; delete style.glyphs; }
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
  /** Couleur et hauteur (en €) calculées selon le mode et l'indicateur. */
  rgb: RGB;
  h: number;
}

export type Props = { code: string; u?: Unite };
export type F = Feature<Geometry, Props>;

export interface CarteCallbacks {
  onHover: (f: F | null, x: number, y: number, niveau: 'departement' | 'commune') => void;
  onClick: (f: F, niveau: 'departement' | 'commune') => void;
  onView: (zoom: number, bounds: [number, number, number, number]) => void;
}

export class Carte {
  map!: maplibregl.Map;
  overlay!: MapboxOverlay;
  private deps: F[] = [];
  /** Communes par lot (départements chargés ensemble) : un calque par lot, dont les données ne changent plus
   *  (deck.gl ne triangule que le lot ajouté), et peu de calques à dessiner à chaque image. */
  private communes = new Map<string, F[]>();
  private parCode = new Map<string, F>();
  private emprise = new Map<string, [number, number, number, number]>();
  /** Version des valeurs appliquée à chaque calque de communes : seuls les lots à l'écran sont recalculés,
   *  les autres le seront quand ils y reviendront. */
  private versionAppliquee = new Map<string, number>();
  private version = 0;
  private mode: '3d' | '2d' = '3d';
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
      pitch: VUE_FRANCE.pitch,
      bearing: VUE_FRANCE.bearing,
      maxPitch: 70,
      minZoom: 3.5,
      maxZoom: 12,
      attributionControl: { compact: true },
      canvasContextAttributes: { antialias: true },
      // Écrans très denses (téléphones à ×3) : rendu plafonné à ×2, imperceptible mais 2,25 fois moins de pixels.
      pixelRatio: PIXEL_RATIO,
    } as any);
    this.map.setPadding(marges());
    this.map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
    this.overlay = new MapboxOverlay({ interleaved: true, layers: [], useDevicePixels: PIXEL_RATIO });
    this.map.addControl(this.overlay as any);
    // Inutile d'attendre les tuiles du fond (événement « load ») : les colonnes s'affichent dès que le style est prêt.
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
  ajouterCommunes(lot: string, f: F[]) {
    if (this.communes.has(lot) || !f.length) return;
    this.communes.set(lot, f);
    for (const x of f) this.parCode.set(x.properties.code, x);
    this.emprise.set(lot, emprise(f));
    this.versionAppliquee.set(lot, this.version);
    this.render();
  }
  get nbCommunes() { let n = 0; for (const f of this.communes.values()) n += f.length; return n; }
  /** Les valeurs (u) ont changé. animer : transitions de hauteur et de couleur.
   *  Elles sont coupées pendant les saisies continues (curseurs) : chaque relance d'une transition deck.gl relit
   *  les tampons du GPU de façon synchrone, ce qui bloque le fil principal à chaque pas. */
  refresh(animer = true) { this.version++; this.animer = animer; this.render(); }
  private animer = true;

  /** Bascule 3D ↔ 2D : la caméra se redresse pendant que les colonnes s'aplatissent. */
  setMode(mode: '3d' | '2d') {
    this.mode = mode;
    const opts = { pitch: mode === '3d' ? VUE_FRANCE.pitch : 0, bearing: mode === '3d' ? VUE_FRANCE.bearing : 0, duration: this.reduceMotion ? 0 : 550 };
    this.map.easeTo(opts);
    this.map.dragRotate[mode === '3d' ? 'enable' : 'disable']();
    this.refresh();
  }

  /** Communes mises en évidence (fiche ouverte, comparaison). */
  setSelection(codes: string[]) { this.selection = codes; this.render(); }

  flyTo(center: [number, number], zoom: number) {
    const opts = { center, zoom, pitch: this.mode === '3d' ? 58 : 0, speed: 0.9, curve: 1.5 };
    if (this.reduceMotion) this.map.jumpTo(opts);
    else this.map.flyTo(opts);
  }

  private layer(id: string, data: F[], niveau: 'departement' | 'commune', visible: boolean, version = this.version) {
    const duree = this.reduceMotion || !this.animer ? 0 : 550;
    return new GeoJsonLayer<Props>({
      id,
      data: data as any,
      visible,
      extruded: true,
      wireframe: false,
      filled: true,
      stroked: false,
      pickable: true,
      autoHighlight: true,
      highlightColor: [...ACCENT, 255],
      elevationScale: niveau === 'departement' ? ECHELLE.departement : ECHELLE.commune,
      getElevation: (f: any) => f.properties.u?.h ?? 0,
      getFillColor: (f: any) => [...(f.properties.u?.rgb ?? INDISPO_RGB), 235] as [number, number, number, number],
      material: { ambient: 0.55, diffuse: 0.6, shininess: 24, specularColor: [40, 50, 70] },
      transitions: duree ? { getElevation: { duration: duree, easing: easeInOut }, getFillColor: { duration: duree } } : {},
      updateTriggers: { getElevation: version, getFillColor: version },
      onHover: (info: any) => this.cb.onHover(info.object ?? null, info.x, info.y, niveau),
      onClick: (info: any) => info.object && this.cb.onClick(info.object, niveau),
    });
  }

  /** Emprise géographique utile de l'écran. En vue inclinée, le haut de l'écran file jusqu'à l'horizon : on s'arrête
   *  au quart supérieur, au-delà duquel les communes ne font plus que quelques pixels mais coûtent autant de triangles. */
  zoneUtile(): [number, number, number, number] {
    // Dimensions tenues par MapLibre (lire clientWidth forcerait un recalcul de mise en page).
    const { width: W, height: H } = (this.map as any).transform as { width: number; height: number };
    const haut = this.map.getPitch() > 20 ? H * 0.22 : 0;
    let w = 180, s = 90, e = -180, n = -90;
    for (const fx of [0, 0.5, 1]) for (const y of [haut, (haut + H) / 2, H]) {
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
    const communes = this.zoom >= SEUIL_ZOOM_COMMUNES && this.communes.size > 0;
    const affiches = this.departementsAffiches(communes);
    const plat = this.mode === '2d';
    const contours = new GeoJsonLayer({
      id: 'contours-dep',
      data: this.deps as any,
      filled: false,
      stroked: true,
      getLineColor: [10, 20, 40, 230],
      lineWidthMinPixels: plat ? 1.2 : 0.6,
      visible: communes || plat,
      updateTriggers: { getLineColor: plat },
    });
    // En 2D, fin liseré entre communes pour lire les limites.
    const contoursCom = [...this.communes].map(([dep, f]) => new GeoJsonLayer({
      id: `contours-com-${dep}`,
      data: f as any,
      filled: false,
      stroked: true,
      getLineColor: [10, 20, 40, 150],
      lineWidthMinPixels: 0.4,
      visible: plat && affiches.has(dep),
    }));
    // Contour de la sélection, posé au sommet de la colonne et toujours visible (pas de test de profondeur).
    const sel = communes ? this.selection.map((c) => this.parCode.get(c)).filter((f): f is F => !!f) : [];
    const chemins: { path: number[][] }[] = [];
    for (const f of sel) {
      const z = plat ? 0 : (f.properties.u?.h ?? 0) * ECHELLE.commune;
      const g = f.geometry as any;
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      for (const poly of polys) chemins.push({ path: poly[0].map((c: number[]) => [c[0], c[1], z + 30]) });
    }
    const selection = new PathLayer({
      id: 'selection',
      data: chemins,
      getPath: (d: any) => d.path,
      getColor: [...ACCENT, 255],
      getWidth: 3,
      widthUnits: 'pixels',
      jointRounded: true,
      parameters: { depthCompare: 'always' } as any,
    });
    this.overlay.setProps({
      layers: [
        this.layer('departements', this.deps, 'departement', !communes),
        ...[...this.communes].map(([dep, f]) => this.layer(`communes-${dep}`, f, 'commune', affiches.has(dep), this.versionCalque(dep, affiches.has(dep)))),
        ...contoursCom,
        contours,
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

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export type { RGB };

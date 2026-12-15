export type SparkTabId = 'Featured' | 'Restyle' | 'Design' | 'Visualize' | 'Animate';

export interface SparkItem {
  id: string;
  type: 'image' | 'video';
  category: Exclude<SparkTabId, 'Featured'>;
  featured: boolean;
  creator: string;
  avatarBg: string;
  avatarInitial: string;
  title: string;
  src: string;
  poster?: string;
  duration?: string;
  aspect: 'portrait' | 'square' | 'landscape' | 'video16x9';
  ambientRgb: string;
  accentHex: string;
  promptLead: string;
  promptSlot: string;
  promptHandle: string;
  promptText: string;
  mediaLabel: string;
  focal?: string;
}

export const SPARK_TABS: { id: SparkTabId; label: string }[] = [
  { id: 'Featured', label: 'Featured' },
  { id: 'Restyle', label: 'Restyle' },
  { id: 'Design', label: 'Design' },
  { id: 'Visualize', label: 'Visualize' },
  { id: 'Animate', label: 'Animate' },
];

export const SPARK_ITEMS: SparkItem[] = [
  {
    id: 'sky-anime',
    type: 'image',
    category: 'Restyle',
    featured: true,
    creator: 'Studio Sora',
    avatarBg: 'linear-gradient(135deg,#2563eb,#60a5fa)',
    avatarInitial: 'S',
    title: 'Summer contrail',
    src: '/assets/spark/sky-anime.webp',
    aspect: 'portrait',
    ambientRgb: '44, 102, 168',
    accentHex: '#3b82f6',
    promptLead: 'Restyle',
    promptSlot: 'add portrait',
    promptHandle: '@summercontrail',
    promptText: 'Restyle portrait in luminous cel-shaded summer sky anime aesthetic with crisp sunlit cumulus clouds and contrail',
    mediaLabel: 'Images',
    focal: '50% 35%',
  },
  {
    id: 'cobalt-prism',
    type: 'image',
    category: 'Design',
    featured: true,
    creator: 'Optic Lab',
    avatarBg: 'linear-gradient(135deg,#1d4ed8,#f59e0b)',
    avatarInitial: 'O',
    title: 'Cobalt dispersion',
    src: '/assets/spark/cobalt-prism.webp',
    aspect: 'landscape',
    ambientRgb: '46, 62, 148',
    accentHex: '#4f5ef7',
    promptLead: 'Refract',
    promptSlot: 'add object',
    promptHandle: '@cobaltprism',
    promptText: 'Studio optical glass prism photography on cobalt acrylic and warm sand paper with crisp spectral dispersion caustics',
    mediaLabel: 'Images',
    focal: '50% 50%',
  },
  {
    id: 'ceramic-house',
    type: 'image',
    category: 'Design',
    featured: true,
    creator: 'Kiln Archive',
    avatarBg: 'linear-gradient(135deg,#f59e0b,#f472b6)',
    avatarInitial: 'K',
    title: 'Porcelain dwelling',
    src: '/assets/spark/ceramic-house.webp',
    aspect: 'square',
    ambientRgb: '188, 138, 22',
    accentHex: '#eab308',
    promptLead: 'Restyle',
    promptSlot: 'add studio object',
    promptHandle: '@porcelainhouse',
    promptText: 'Hand-glazed whimsical ceramic figurine studio still life on vibrant marigold yellow backdrop with crisp directional shadow',
    mediaLabel: 'Images',
    focal: '50% 48%',
  },
  {
    id: 'motion-graphics',
    type: 'video',
    category: 'Animate',
    featured: true,
    creator: 'Motion Lab',
    avatarBg: 'linear-gradient(135deg,#06b6d4,#a855f7)',
    avatarInitial: 'M',
    title: 'Stagger spectrum',
    src: '/assets/landing/video-examples/motion-graphics-preview.mp4',
    poster: '/assets/spark/vid-motion-graphics.webp',
    duration: '1:13',
    aspect: 'video16x9',
    ambientRgb: '48, 92, 118',
    accentHex: '#38bdf8',
    promptLead: 'Animate',
    promptSlot: 'add kinetic spec',
    promptHandle: '@staggerwave',
    promptText: 'Generate procedural kinetic motion graphics with glowing staggered spectrum bars and crisp technical annotations',
    mediaLabel: 'Video',
    focal: '50% 50%',
  },
  {
    id: 'lantern-alley',
    type: 'image',
    category: 'Restyle',
    featured: true,
    creator: 'Yuki Takahashi',
    avatarBg: 'linear-gradient(135deg,#dc2626,#f59e0b)',
    avatarInitial: 'Y',
    title: 'Snowy lantern arcade',
    src: '/assets/spark/lantern-alley.webp',
    aspect: 'landscape',
    ambientRgb: '138, 62, 42',
    accentHex: '#e05a3a',
    promptLead: 'Restyle',
    promptSlot: 'add street photo',
    promptHandle: '@lanternsnow',
    promptText: 'Atmospheric snowy Japanese shopping arcade at dusk with glowing vermilion paper lanterns and wet stone reflections',
    mediaLabel: 'Images',
    focal: '50% 52%',
  },
  {
    id: 'winter-umbrella',
    type: 'image',
    category: 'Restyle',
    featured: true,
    creator: 'Mina K.',
    avatarBg: 'linear-gradient(135deg,#6366f1,#ec4899)',
    avatarInitial: 'M',
    title: 'First snow dusk',
    src: '/assets/spark/winter-umbrella.webp',
    aspect: 'landscape',
    ambientRgb: '82, 74, 128',
    accentHex: '#8b7cf6',
    promptLead: 'Restyle',
    promptSlot: 'add character',
    promptHandle: '@snowdusk',
    promptText: 'Cinematic anime illustration of a character holding a clear umbrella in falling snow at twilight with warm window glow',
    mediaLabel: 'Images',
    focal: '54% 38%',
  },
  {
    id: 'commercial-en-v4',
    type: 'video',
    category: 'Animate',
    featured: true,
    creator: 'Orbit Cinema',
    avatarBg: 'linear-gradient(135deg,#1e3a8a,#38bdf8)',
    avatarInitial: 'C',
    title: 'Orbital launch film',
    src: '/assets/landing/video-examples/commercial-en-v4-preview.mp4',
    poster: '/assets/spark/vid-commercial-en-v4.webp',
    duration: '1:43',
    aspect: 'video16x9',
    ambientRgb: '36, 54, 112',
    accentHex: '#4f7cff',
    promptLead: 'Direct',
    promptSlot: 'add storyboard',
    promptHandle: '@orbitalfilm',
    promptText: 'Direct a cinematic future technology brand commercial with dramatic aerospace launch lighting and editorial pacing',
    mediaLabel: 'Video',
    focal: '50% 52%',
  },
  {
    id: 'vermilion-prism',
    type: 'image',
    category: 'Design',
    featured: true,
    creator: 'Optic Lab',
    avatarBg: 'linear-gradient(135deg,#ea580c,#2563eb)',
    avatarInitial: 'V',
    title: 'Vermilion caustic',
    src: '/assets/spark/vermilion-prism.webp',
    aspect: 'landscape',
    ambientRgb: '162, 46, 18',
    accentHex: '#ef4c23',
    promptLead: 'Design',
    promptSlot: 'add material',
    promptHandle: '@vermilionglass',
    promptText: 'Fluted optical glass prism resting on vermilion translucent sheet casting electric cobalt and fiery orange caustics',
    mediaLabel: 'Images',
    focal: '48% 50%',
  },
  {
    id: 'fashion-ad',
    type: 'video',
    category: 'Animate',
    featured: false,
    creator: 'Atelier Chroma',
    avatarBg: 'linear-gradient(135deg,#d97706,#f43f5e)',
    avatarInitial: 'A',
    title: 'Pantone lookbook',
    src: '/assets/landing/video-examples/fashion-ad-preview.mp4',
    poster: '/assets/spark/vid-fashion-ad.webp',
    duration: '0:10',
    aspect: 'video16x9',
    ambientRgb: '146, 104, 72',
    accentHex: '#d4945a',
    promptLead: 'Animate',
    promptSlot: 'add lookbook',
    promptHandle: '@pantonewheel',
    promptText: 'Create a high-fashion editorial ad with synchronized color-swatch wheel choreography and crisp studio lighting',
    mediaLabel: 'Video',
    focal: '54% 38%',
  },
  {
    id: 'scenic-aerial-bloom',
    type: 'video',
    category: 'Animate',
    featured: false,
    creator: 'Terra Aerial',
    avatarBg: 'linear-gradient(135deg,#0284c7,#94a3b8)',
    avatarInitial: 'T',
    title: 'Alpine monochrome bloom',
    src: '/assets/landing/video-examples/scenic-aerial-bloom-preview.mp4',
    poster: '/assets/spark/vid-scenic-aerial-bloom.webp',
    duration: '1:13',
    aspect: 'video16x9',
    ambientRgb: '68, 108, 138',
    accentHex: '#5ca0d3',
    promptLead: 'Animate',
    promptSlot: 'add landscape',
    promptHandle: '@aerialbloom',
    promptText: 'Sweeping aerial drone cinematography over snow-capped alpine peaks transitioning from monochrome to vivid color',
    mediaLabel: 'Video',
    focal: '50% 50%',
  },
  {
    id: 'travel-vlog',
    type: 'video',
    category: 'Animate',
    featured: false,
    creator: 'Solstice Reel',
    avatarBg: 'linear-gradient(135deg,#ca8a04,#0d9488)',
    avatarInitial: 'R',
    title: 'Cabana daylight',
    src: '/assets/landing/video-examples/travel-vlog-preview.mp4',
    poster: '/assets/spark/vid-travel-vlog.webp',
    duration: '0:10',
    aspect: 'video16x9',
    ambientRgb: '132, 108, 72',
    accentHex: '#c8a263',
    promptLead: 'Animate',
    promptSlot: 'add clip',
    promptHandle: '@solsticevlog',
    promptText: 'Sun-drenched resort travel lifestyle reel with airy linen curtains, gentle camera glide, and golden daylight grading',
    mediaLabel: 'Video',
    focal: '50% 45%',
  },
  {
    id: 'sunlit-blinds',
    type: 'image',
    category: 'Design',
    featured: false,
    creator: 'Optic Lab',
    avatarBg: 'linear-gradient(135deg,#ea580c,#fbbf24)',
    avatarInitial: 'L',
    title: 'Venetian prism',
    src: '/assets/spark/sunlit-blinds.webp',
    aspect: 'landscape',
    ambientRgb: '172, 82, 30',
    accentHex: '#e67429',
    promptLead: 'Design',
    promptSlot: 'add light study',
    promptHandle: '@venetianprism',
    promptText: 'Architectural studio still life with venetian blind shadows crossing a fluted glass prism and warm orange acrylic',
    mediaLabel: 'Images',
    focal: '50% 50%',
  },
  {
    id: 'tech-blueprint',
    type: 'image',
    category: 'Visualize',
    featured: true,
    creator: 'Systems Press',
    avatarBg: 'linear-gradient(135deg,#334155,#60a5fa)',
    avatarInitial: 'B',
    title: 'Exploded schematic',
    src: '/assets/spark/tech-blueprint.webp',
    aspect: 'landscape',
    ambientRgb: '66, 88, 138',
    accentHex: '#6082d6',
    promptLead: 'Visualize',
    promptSlot: 'add hardware spec',
    promptHandle: '@explodedblueprint',
    promptText: 'Editorial technical exploded isometric hardware schematic with Swiss-grid precision callouts and crisp monochrome shading',
    mediaLabel: 'Images',
    focal: '50% 50%',
  },
];

const decodedPool = new Set<string>();
let prewarmStarted = false;

export function prewarmSparkAssets(): void {
  if (prewarmStarted || typeof window === 'undefined') return;
  prewarmStarted = true;
  const urls = Array.from(
    new Set(SPARK_ITEMS.map(item => (item.type === 'video' ? item.poster : item.src)).filter((u): u is string => Boolean(u))),
  );
  const canUseCache = typeof caches !== 'undefined' && /^https?:/.test(window.location.protocol);

  const warm = async () => {
    let cache: Cache | null = null;
    if (canUseCache) {
      try {
        cache = await caches.open('sop-spark-gallery-v1');
      } catch {
        cache = null;
      }
    }
    const runOne = async (url: string) => {
      if (decodedPool.has(url)) return;
      try {
        if (cache) {
          const hit = await cache.match(url);
          if (!hit) {
            const resp = await fetch(url, { cache: 'force-cache' });
            if (resp.ok) await cache.put(url, resp.clone());
          }
        }
        const img = new Image();
        img.decoding = 'async';
        img.src = url;
        if (img.decode) await img.decode().catch(() => {});
        decodedPool.add(url);
      } catch {
        /* Best-effort client prewarm. */
      }
    };
    await Promise.all(urls.slice(0, 6).map(runOne));
    urls.slice(6).forEach((u, idx) => {
      window.setTimeout(() => { void runOne(u); }, idx * 45);
    });
  };
  void warm();
}

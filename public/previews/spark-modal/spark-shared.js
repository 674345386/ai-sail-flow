/* Shared curated Spark Gallery dataset + Browser Cache API & Image.decode() Prewarm Engine */
(function (global) {
  'use strict';

  const SPARK_ITEMS = [
    {
      id: 'sky-anime',
      type: 'image',
      category: 'Restyle',
      featured: true,
      creator: 'Studio Sora',
      avatarBg: 'linear-gradient(135deg,#2563eb,#60a5fa)',
      avatarInitial: 'S',
      title: 'Summer contrail',
      src: './assets/img/sky-anime.webp',
      aspect: 'portrait', // 9:16
      ambientRgb: '44, 102, 168',
      accentHex: '#3b82f6',
      promptLead: 'Restyle',
      promptSlot: 'add portrait',
      promptHandle: '@summercontrail',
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
      src: './assets/img/cobalt-prism.webp',
      aspect: 'landscape',
      ambientRgb: '46, 62, 148',
      accentHex: '#4f5ef7',
      promptLead: 'Refract',
      promptSlot: 'add object',
      promptHandle: '@cobaltprism',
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
      src: './assets/img/ceramic-house.webp',
      aspect: 'square',
      ambientRgb: '188, 138, 22',
      accentHex: '#eab308',
      promptLead: 'Restyle',
      promptSlot: 'add studio object',
      promptHandle: '@porcelainhouse',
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
      poster: './assets/img/vid-motion-graphics.webp',
      duration: '1:13',
      aspect: 'video16x9',
      ambientRgb: '48, 92, 118',
      accentHex: '#38bdf8',
      promptLead: 'Animate',
      promptSlot: 'add kinetic spec',
      promptHandle: '@staggerwave',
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
      src: './assets/img/lantern-alley.webp',
      aspect: 'landscape',
      ambientRgb: '138, 62, 42',
      accentHex: '#e05a3a',
      promptLead: 'Restyle',
      promptSlot: 'add street photo',
      promptHandle: '@lanternsnow',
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
      src: './assets/img/winter-umbrella.webp',
      aspect: 'landscape',
      ambientRgb: '82, 74, 128',
      accentHex: '#8b7cf6',
      promptLead: 'Restyle',
      promptSlot: 'add character',
      promptHandle: '@snowdusk',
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
      poster: './assets/img/vid-commercial-en-v4.webp',
      duration: '1:43',
      aspect: 'video16x9',
      ambientRgb: '36, 54, 112',
      accentHex: '#4f7cff',
      promptLead: 'Direct',
      promptSlot: 'add storyboard',
      promptHandle: '@orbitalfilm',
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
      src: './assets/img/vermilion-prism.webp',
      aspect: 'landscape',
      ambientRgb: '162, 46, 18',
      accentHex: '#ef4c23',
      promptLead: 'Design',
      promptSlot: 'add material',
      promptHandle: '@vermilionglass',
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
      poster: './assets/img/vid-fashion-ad.webp',
      duration: '0:10',
      aspect: 'video16x9',
      ambientRgb: '146, 104, 72',
      accentHex: '#d4945a',
      promptLead: 'Animate',
      promptSlot: 'add lookbook',
      promptHandle: '@pantonewheel',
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
      poster: './assets/img/vid-scenic-aerial-bloom.webp',
      duration: '1:13',
      aspect: 'video16x9',
      ambientRgb: '68, 108, 138',
      accentHex: '#5ca0d3',
      promptLead: 'Animate',
      promptSlot: 'add landscape',
      promptHandle: '@aerialbloom',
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
      poster: './assets/img/vid-travel-vlog.webp',
      duration: '0:10',
      aspect: 'video16x9',
      ambientRgb: '132, 108, 72',
      accentHex: '#c8a263',
      promptLead: 'Animate',
      promptSlot: 'add clip',
      promptHandle: '@solsticevlog',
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
      src: './assets/img/sunlit-blinds.webp',
      aspect: 'landscape',
      ambientRgb: '172, 82, 30',
      accentHex: '#e67429',
      promptLead: 'Design',
      promptSlot: 'add light study',
      promptHandle: '@venetianprism',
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
      src: './assets/img/tech-blueprint.webp',
      aspect: 'landscape',
      ambientRgb: '66, 88, 138',
      accentHex: '#6082d6',
      promptLead: 'Visualize',
      promptSlot: 'add hardware spec',
      promptHandle: '@explodedblueprint',
      mediaLabel: 'Images',
      focal: '50% 50%',
    },
  ];

  const SPARK_TABS = [
    { id: 'Featured', label: 'Featured' },
    { id: 'Restyle', label: 'Restyle' },
    { id: 'Design', label: 'Design' },
    { id: 'Visualize', label: 'Visualize' },
    { id: 'Animate', label: 'Animate' },
  ];

  /* Two-tier client cache: Cache API (persistent across reloads on HTTP/HTTPS) + decoded Image() warm pool */
  const decodedPool = new Map();
  const cacheStats = { warmed: 0, total: 0, lastHitMs: 0, cacheApiAvailable: false };

  async function prewarmAssets(items, onProgress) {
    const list = items || SPARK_ITEMS;
    const urls = Array.from(new Set(list.map(i => (i.type === 'video' ? i.poster : i.src)).filter(Boolean)));
    cacheStats.total = urls.length;

    const canUseCacheApi = typeof caches !== 'undefined' && /^https?:/.test(location.protocol);
    cacheStats.cacheApiAvailable = canUseCacheApi;
    let cache = null;
    if (canUseCacheApi) {
      try {
        cache = await caches.open('sop-spark-gallery-v1');
      } catch (_) {}
    }

    const runOne = async (url) => {
      if (decodedPool.has(url)) return;
      const t0 = performance.now();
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
        decodedPool.set(url, img);
        cacheStats.warmed = decodedPool.size;
        cacheStats.lastHitMs = Math.max(0.2, +(performance.now() - t0).toFixed(1));
        if (onProgress) onProgress(cacheStats);
      } catch (_) {}
    };

    (() => {
      // Warm first 5 immediately, then stagger the rest
      Promise.all(urls.slice(0, 5).map(runOne)).then(() => {
        urls.slice(5).forEach((u, idx) => setTimeout(() => runOne(u), idx * 45));
      });
    });
  }

  function getFilteredItems(tabId) {
    if (tabId === 'Featured') return SPARK_ITEMS.filter(i => i.featured);
    return SPARK_ITEMS.filter(i => i.category === tabId);
  }

  /* Safe-triangle / hysteresis controller for mind-map hover branching */
  function attachMindmapHover(rootEl, opts) {
    const leaveDelay = (opts && opts.leaveDelay) || 200;
    let timer = null;
    const open = () => {
      if (timer) { clearTimeout(timer); timer = null; }
      rootEl.classList.add('is-open');
      rootEl.setAttribute('data-open', 'true');
      if (opts && opts.onOpen) opts.onOpen();
    };
    const scheduleClose = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        rootEl.classList.remove('is-open');
        rootEl.setAttribute('data-open', 'false');
      }, leaveDelay);
    };
    rootEl.addEventListener('pointerenter', open);
    rootEl.addEventListener('pointerleave', scheduleClose);
    rootEl.addEventListener('focusin', open);
    rootEl.addEventListener('focusout', (e) => {
      if (!rootEl.contains(e.relatedTarget)) scheduleClose();
    });
    return { open, close: () => { if (timer) clearTimeout(timer); rootEl.classList.remove('is-open'); rootEl.setAttribute('data-open', 'false'); } };
  }

  /* Helper to show subtle toast feedback when user clicks "Enter Lab" or submits prompt */
  function showToast(msg) {
    let el = document.getElementById('spark-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'spark-toast';
      Object.assign(el.style, {
        position: 'fixed', bottom: '28px', right: '28px', zIndex: '9999',
        padding: '10px 16px', borderRadius: '12px',
        background: 'rgba(18, 20, 30, 0.92)', border: '1px solid rgba(255,255,255,0.14)',
        color: '#f5f7ff', fontSize: '13px', fontWeight: '500',
        backdropFilter: 'blur(16px)', boxShadow: '0 14px 36px rgba(0,0,0,0.45)',
        opacity: '0', transform: 'translateY(8px)', transition: 'all 220ms cubic-bezier(.22,1,.36,1)',
        pointerEvents: 'none',
      });
      document.body.appendChild(el);
    }
    el.textContent = msg;
    requestAnimationFrame(() => { el.style.opacity = '1'; el.style.transform = 'translateY(0)'; });
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateY(8px)'; }, 2400);
  }

  global.SparkShared = {
    ITEMS: SPARK_ITEMS,
    TABS: SPARK_TABS,
    cacheStats,
    prewarmAssets,
    getFilteredItems,
    attachMindmapHover,
    showToast,
  };
})(window);

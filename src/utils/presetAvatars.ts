export interface PresetAvatar {
  label: string;
  url: string;
}

function makeAvatarDataUrl(
  bgStart: string,
  bgEnd: string,
  accent: string,
  symbolSvg: string
): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bgStart}"/>
        <stop offset="100%" stop-color="${bgEnd}"/>
      </linearGradient>
    </defs>
    <rect width="120" height="120" rx="60" fill="url(#g)"/>
    <circle cx="60" cy="60" r="50" fill="none" stroke="${accent}" stroke-opacity="0.28" stroke-width="2"/>
    ${symbolSvg}
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// Local offline-safe SVG avatars (no external Unsplash dependency)
export const PRESET_AVATARS: PresetAvatar[] = [
  {
    label: 'แพทย์',
    url: makeAvatarDataUrl(
      '#1e3a8a',
      '#2563eb',
      '#93c5fd',
      `<circle cx="60" cy="44" r="18" fill="#f8fafc"/><path d="M28 98c4-20 18-30 32-30s28 10 32 30" fill="#f8fafc"/><path d="M56 76h8v16h-8zM52 80h16v8H52z" fill="#2563eb"/>`
    ),
  },
  {
    label: 'พยาบาล',
    url: makeAvatarDataUrl(
      '#0f766e',
      '#14b8a6',
      '#99f6e4',
      `<circle cx="60" cy="46" r="17" fill="#f8fafc"/><path d="M29 98c4-19 17-29 31-29s27 10 31 29" fill="#f8fafc"/><path d="M44 28l16-8 16 8-4 8H48z" fill="#f8fafc"/><path d="M58 24h4v10h-4zM55 27h10v4H55z" fill="#0f766e"/>`
    ),
  },
  {
    label: 'ผ่าตัด',
    url: makeAvatarDataUrl(
      '#334155',
      '#0ea5e9',
      '#bae6fd',
      `<circle cx="60" cy="44" r="18" fill="#e2e8f0"/><rect x="44" y="46" width="32" height="14" rx="7" fill="#38bdf8"/><path d="M28 98c4-20 18-30 32-30s28 10 32 30" fill="#38bdf8"/>`
    ),
  },
  {
    label: 'สเตทโทสโคป',
    url: makeAvatarDataUrl(
      '#312e81',
      '#4f46e5',
      '#c7d2fe',
      `<path d="M42 32v20a18 18 0 0 0 36 0V32" fill="none" stroke="#f8fafc" stroke-width="6" stroke-linecap="round"/><path d="M60 70v10a10 10 0 0 0 20 0v-6" fill="none" stroke="#f8fafc" stroke-width="6" stroke-linecap="round"/><circle cx="80" cy="68" r="8" fill="#f8fafc"/>`
    ),
  },
  {
    label: 'พยาบาลหญิง',
    url: makeAvatarDataUrl(
      '#9d174d',
      '#ec4899',
      '#fbcfe8',
      `<circle cx="60" cy="45" r="17" fill="#fdf2f8"/><path d="M30 98c4-19 16-28 30-28s26 9 30 28" fill="#fdf2f8"/><path d="M45 30h30l-4-10H49z" fill="#fdf2f8"/><path d="M58 21h4v8h-4zM56 23h8v4h-8z" fill="#be185d"/>`
    ),
  },
  {
    label: 'เครื่องมือ',
    url: makeAvatarDataUrl(
      '#1e293b',
      '#475569',
      '#cbd5e1',
      `<rect x="30" y="42" width="60" height="44" rx="10" fill="#f8fafc"/><path d="M48 42v-7a6 6 0 0 1 6-6h12a6 6 0 0 1 6 6v7" fill="none" stroke="#f8fafc" stroke-width="6"/><path d="M56 54h8v20h-8zM50 60h20v8H50z" fill="#2563eb"/>`
    ),
  },
  {
    label: 'ดมยา',
    url: makeAvatarDataUrl(
      '#0c4a6e',
      '#0284c7',
      '#7dd3fc',
      `<circle cx="60" cy="60" r="24" fill="none" stroke="#f8fafc" stroke-width="6"/><path d="M44 60h9l4-12 6 24 5-12h8" fill="none" stroke="#38bdf8" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`
    ),
  },
  {
    label: 'ไซริงค์',
    url: makeAvatarDataUrl(
      '#4c1d95',
      '#7c3aed',
      '#ddd6fe',
      `<path d="M36 84l14-14M44 64l12 12M50 58l22-22 12 12-22 22zM72 36l12-12M78 30l12 12" fill="none" stroke="#f8fafc" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`
    ),
  },
];

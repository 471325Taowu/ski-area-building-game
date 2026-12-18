// ---------- definitions ----------
const LIFT_TYPES = {
  carpet: { name: 'Magic Carpet', desc: 'Conveyor belt for the bunny hill. Beginners love it.', seats: 1, speed: 1.3, cap: 900, base: 25000, perM: 160, upkeep: 250, minL: 30, maxL: 250, maxSlope: 16, surface: true, belt: true, towerSp: 0, towerH: 0 },
  tbar: { name: 'T-Bar', desc: 'Cheap surface lift. Fine for short, open slopes.', seats: 2, speed: 3, cap: 1100, base: 70000, perM: 380, upkeep: 700, minL: 120, maxL: 1300, maxSlope: 32, surface: true, towerSp: 90, towerH: 6 },
  double: { name: 'Double Chair', short: 'Double', desc: 'Classic fixed-grip chair. Slow but reliable.', seats: 2, speed: 2.3, cap: 1200, base: 200000, perM: 900, upkeep: 1400, minL: 200, maxL: 2200, towerSp: 110, towerH: 10 },
  quad: { name: 'Express Quad', short: 'Quad', desc: 'Detachable high-speed quad. Shorter lines, happier guests.', seats: 4, speed: 5, cap: 2400, base: 600000, perM: 1700, upkeep: 3200, minL: 300, maxL: 2900, towerSp: 130, towerH: 11, express: true },
  six: { name: 'Bubble Six', short: 'Six', desc: 'Heated six-pack with weather bubbles. Big capacity, warm ride.', seats: 6, speed: 5.5, cap: 3200, base: 1100000, perM: 2500, upkeep: 5200, minL: 300, maxL: 3000, towerSp: 140, towerH: 12, express: true, warm: true },
  gondola: { name: 'Gondola', short: 'Gondola', desc: 'Enclosed 8-person cabins over long distances. A landmark.', seats: 8, speed: 6, cap: 2800, base: 1500000, perM: 3000, upkeep: 6500, minL: 500, maxL: 4500, towerSp: 220, towerH: 17, cabin: true, warm: true, express: true },
  tram: { name: 'Aerial Tram', short: 'Tram', desc: 'Two 60-person cabins shuttle on long, high spans. Reaches summits chairs cannot.', seats: 60, speed: 10, cap: 900, base: 3000000, perM: 3500, upkeep: 9000, minL: 400, maxL: 3600, towerSp: 1100, towerH: 30, cabin: true, tram: true, warm: true, hang: 7.6, sep: 12, dwell: 40 },
};
const BLD_TYPES = {
  parking: { name: 'Parking Lot', desc: 'Where guests arrive. Each lot fits about 450 visitors a day.', w: 7, h: 4, cost: 90000, upkeep: 150, maxSlope: 11, cap: 450 },
  lodge: { name: 'Base Lodge', desc: 'Food, warmth and restrooms. Guests eat and spend here.', w: 4, h: 3, cost: 380000, upkeep: 1100, maxSlope: 14, food: true, seats: 220, warm: true },
  hut: { name: 'Mountain Hut', desc: 'Cozy on-mountain restaurant. Pricier meals with a view.', w: 3, h: 2, cost: 260000, upkeep: 800, maxSlope: 18, food: true, seats: 90, warm: true },
  rental: { name: 'Rental Shop', desc: 'Skis and boards for guests without gear.', w: 2, h: 2, cost: 140000, upkeep: 450, maxSlope: 14 },
  school: { name: 'Ski School', desc: 'Lessons turn beginners into intermediates. Families love it.', w: 3, h: 2, cost: 180000, upkeep: 850, maxSlope: 14 },
  patrol: { name: 'Patrol Hut', desc: 'Ski patrol reduces injuries within 900 m.', w: 2, h: 2, cost: 110000, upkeep: 650, maxSlope: 22, radius: 900 },
  garage: { name: 'Snowcat Garage', desc: 'Three snowcats groom up to 12 km of runs back to corduroy after every storm.', w: 3, h: 2, cost: 320000, upkeep: 1300, maxSlope: 14, groomKm: 12 },
  snowgun: { name: 'Snow Gun', desc: 'Makes snow on trails within 150 m on cold nights.', w: 1, h: 1, cost: 32000, upkeep: 0, maxSlope: 40, radius: 150 },
  hotel: { name: 'Grand Hotel', desc: '300 beds: overnight guests, nightly revenue and more visitors.', w: 5, h: 4, cost: 1500000, upkeep: 2800, maxSlope: 12, beds: 300 },
};
const DIFF = [
  { name: 'Easiest', short: 'Green', col: '#2a9d4b' },
  { name: 'More difficult', short: 'Blue', col: '#1d63d6' },
  { name: 'Most difficult', short: 'Black', col: '#111111' },
  { name: 'Experts only', short: 'Double black', col: '#111111' },
];
const SKILL = ['Beginner', 'Intermediate', 'Advanced', 'Expert'];
const SKILL_MAX = [0, 1, 2, 3];
const PREF = [[1, 0.04, 0, 0], [0.5, 1, 0.1, 0], [0.18, 0.75, 1, 0.3], [0.06, 0.35, 0.95, 1]];
const SKILL_V = [4, 7, 10, 13];
const TRAIL_W = { narrow: 22, normal: 34, wide: 52 };

const LIFT_NAMES = ['Summit Express', 'Eagle', 'Ptarmigan', 'Bighorn', 'Timberline', 'Glacier', 'Cirque', 'Lynx', 'Raven', 'Aspen', 'Spruce', 'Marmot', 'Granite', 'Cornice', 'Sunrise', 'Alpenglow', 'Wolverine', 'Snowshoe', 'Kestrel', 'Larch', 'Avalanche', 'Highline', 'Blue Ox', 'Pika', 'Thunder', 'Ridge Runner', 'Silver Fir', 'Moonlight', 'Solstice', 'Lookout'];
const TRAIL_NAMES = [
  ['Bunny Hop', 'Easy Street', 'Lazy Daisy', 'Meadow Run', 'Sunny Side', 'Cruiser', 'Lollipop', 'Snowflake', 'Home Run', 'Morning Glory', 'Primrose', 'Sleepy Hollow', 'Tenderfoot', 'Hot Cocoa', 'Little Bear'],
  ['Corduroy Lane', 'Fox Trot', 'Sidewinder', 'Bluebird', 'Elk Ridge', 'Big Sky', 'Whistlepig', 'Lynx Lane', 'Snowdance', 'Ramble On', 'Silver Streak', 'Timber Trail', 'High Noon', 'Kicking Horse', 'Bear Claw'],
  ['Rattlesnake', 'Gunbarrel', 'Rock Garden', 'Thunderbolt', 'Mogul Alley', 'Powder Keg', 'The Face', 'Cliffside', 'Wild Card', 'Hellroaring', 'Ricochet', 'Devils Elbow', 'Wolf Run', 'Upper Chute', 'Free Fall'],
  ['Widowmaker', 'Dropout', 'Cliffhanger', 'The Abyss', 'Corbet Gully', 'No Return', 'Body Bag', 'Kamikaze', 'Last Rites', 'Vertigo', 'Headwall', 'The Spine', 'Liquid Courage', 'Exhibition', 'Rapture'],
];
const FIRST = ['Ava', 'Ben', 'Chloe', 'Dev', 'Elle', 'Finn', 'Gus', 'Hana', 'Ivan', 'Jade', 'Kai', 'Lena', 'Milo', 'Nora', 'Omar', 'Pia', 'Quinn', 'Rosa', 'Sam', 'Tara', 'Uma', 'Vik', 'Wren', 'Xavi', 'Yuki', 'Zoe', 'Arlo', 'Bea', 'Cruz', 'Dina', 'Eli', 'Faye', 'Gio', 'Hugo', 'Iris', 'Juno', 'Kofi', 'Luz', 'Mae', 'Nils', 'Olga', 'Raj', 'Sven', 'Tess', 'Ugo', 'Vera', 'Wes', 'Ines', 'Theo', 'Ruth'];
const LAST = ['A.', 'B.', 'C.', 'D.', 'E.', 'F.', 'G.', 'H.', 'K.', 'L.', 'M.', 'N.', 'O.', 'P.', 'R.', 'S.', 'T.', 'V.', 'W.', 'Z.'];
const JACKETS = ['#e63946', '#f4a261', '#2a9d8f', '#e9c46a', '#8338ec', '#ff006e', '#3a86ff', '#fb5607', '#06d6a0', '#118ab2', '#ef476f', '#ffd166', '#7b2cbf', '#f15bb5', '#00bbf9', '#9ef01a', '#ff7f51', '#4cc9f0'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const IC_ROT = d => `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" style="vertical-align:-3px${d > 0 ? ';transform:scaleX(-1)' : ''}"><path d="M3.5 8a4.5 4.5 0 1 0 1.4-3.3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M4.6 1.6v3.6h3.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const IC_CHEV = d => `<svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d="${d < 0 ? 'M14 4l-7 7 7 7' : 'M8 4l7 7-7 7'}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ICONS = {
  carpet: '<svg width="30" height="30" viewBox="0 0 30 30"><path d="M3 22 L27 10" stroke="#5b6b7b" stroke-width="5" stroke-linecap="round"/><path d="M3 22 L27 10" stroke="#9aa8b5" stroke-width="2" stroke-dasharray="2 2"/><circle cx="13" cy="12" r="2.3" fill="#e63946"/><path d="M13 14 v4" stroke="#e63946" stroke-width="2.5"/></svg>',
  tbar: '<svg width="30" height="30" viewBox="0 0 30 30"><path d="M2 8 L28 4" stroke="#334" stroke-width="1.5"/><path d="M15 6 V18 M10 18 H20" stroke="#334" stroke-width="2"/><rect x="4" y="9" width="3" height="18" fill="#7a8a99"/><rect x="23" y="5" width="3" height="22" fill="#7a8a99"/></svg>',
  double: '<svg width="30" height="30" viewBox="0 0 30 30"><path d="M1 9 L29 4" stroke="#334" stroke-width="1.5"/><path d="M15 6.5 V14" stroke="#334" stroke-width="1.5"/><path d="M9 14 H21 V18 H9z" fill="#2f7fd1"/><path d="M9 18 v4 M21 18 v4" stroke="#334" stroke-width="1.5"/></svg>',
  quad: '<svg width="30" height="30" viewBox="0 0 30 30"><path d="M1 9 L29 4" stroke="#334" stroke-width="1.5"/><path d="M15 6.5 V13" stroke="#334" stroke-width="1.5"/><path d="M5 13 H25 V18 H5z" fill="#d7263d"/><path d="M5 18 v4 M25 18 v4 M5 22 H25" stroke="#334" stroke-width="1.5"/></svg>',
  six: '<svg width="30" height="30" viewBox="0 0 30 30"><path d="M1 8 L29 3" stroke="#334" stroke-width="1.5"/><path d="M15 5.5 V10" stroke="#334" stroke-width="1.5"/><path d="M3 22 Q3 10 15 10 Q27 10 27 22z" fill="#f2b632" opacity=".85"/><path d="M4 18 H26 V22 H4z" fill="#13212e"/></svg>',
  gondola: '<svg width="30" height="30" viewBox="0 0 30 30"><path d="M1 7 L29 3" stroke="#334" stroke-width="1.5"/><path d="M15 5 V9" stroke="#334" stroke-width="1.5"/><rect x="8" y="9" width="14" height="15" rx="3" fill="#d7263d"/><rect x="10" y="12" width="10" height="6" rx="1" fill="#cfe7fa"/></svg>',
  tram: '<svg width="30" height="30" viewBox="0 0 30 30"><path d="M1 8 L29 2" stroke="#334" stroke-width="1.5"/><path d="M1 10 L29 4" stroke="#334" stroke-width="1"/><path d="M15 5.5 V10" stroke="#334" stroke-width="1.5"/><path d="M5 10 H25 L23 25 H7z" fill="#c9302c"/><rect x="7" y="13" width="16" height="5" rx="1" fill="#cfe7fa"/></svg>',
  parking: '<svg width="30" height="30" viewBox="0 0 30 30"><rect x="4" y="4" width="22" height="22" rx="5" fill="#1d63d6"/><path d="M11 22V8h5a4 4 0 0 1 0 8h-5" stroke="#fff" stroke-width="3" fill="none"/></svg>',
  lodge: '<svg width="30" height="30" viewBox="0 0 30 30"><path d="M2 15 L15 4 L28 15z" fill="#fff" stroke="#8a5a3c" stroke-width="2"/><rect x="6" y="15" width="18" height="11" fill="#8a5a3c"/><rect x="9" y="18" width="4" height="4" fill="#ffd166"/><rect x="17" y="18" width="4" height="8" fill="#5a3a26"/></svg>',
  hut: '<svg width="30" height="30" viewBox="0 0 30 30"><path d="M4 16 L15 6 L26 16z" fill="#fff" stroke="#6b4a32" stroke-width="2"/><rect x="8" y="16" width="14" height="9" fill="#6b4a32"/><rect x="12" y="18" width="5" height="4" fill="#ffd166"/><path d="M20 8 v5" stroke="#555" stroke-width="2"/></svg>',
  rental: '<svg width="30" height="30" viewBox="0 0 30 30"><path d="M8 4 L12 26 M14 4 L18 26" stroke="#d7263d" stroke-width="3" stroke-linecap="round"/><path d="M22 6 L22 26" stroke="#334" stroke-width="2"/><circle cx="22" cy="22" r="2.5" fill="none" stroke="#334" stroke-width="1.5"/></svg>',
  school: '<svg width="30" height="30" viewBox="0 0 30 30"><circle cx="11" cy="9" r="3.5" fill="#f4a261"/><circle cx="20" cy="12" r="2.5" fill="#2a9d8f"/><path d="M6 25 L16 17 M15 25 L24 19" stroke="#334" stroke-width="2.5" stroke-linecap="round"/></svg>',
  patrol: '<svg width="30" height="30" viewBox="0 0 30 30"><rect x="4" y="4" width="22" height="22" rx="5" fill="#d7263d"/><path d="M15 8v14M8 15h14" stroke="#fff" stroke-width="4"/></svg>',
  garage: '<svg width="30" height="30" viewBox="0 0 30 30"><rect x="3" y="12" width="20" height="8" rx="2" fill="#d7263d"/><rect x="13" y="7" width="9" height="7" rx="1.5" fill="#d7263d"/><rect x="15" y="9" width="5" height="3" fill="#cfe7fa"/><rect x="3" y="20" width="22" height="5" rx="2.5" fill="#333"/><path d="M23 14 L28 12 L28 22 L25 22" fill="#888"/></svg>',
  snowgun: '<svg width="30" height="30" viewBox="0 0 30 30"><path d="M8 26 L12 12" stroke="#555" stroke-width="2.5"/><rect x="8" y="7" width="12" height="7" rx="3" transform="rotate(-25 14 10)" fill="#f2b632"/><circle cx="23" cy="6" r="1.6" fill="#9ccbef"/><circle cx="26" cy="9" r="1.2" fill="#9ccbef"/><circle cx="24" cy="11" r="1" fill="#9ccbef"/></svg>',
  hotel: '<svg width="30" height="30" viewBox="0 0 30 30"><rect x="6" y="6" width="18" height="20" fill="#8a5a3c"/><path d="M4 7 L15 2 L26 7z" fill="#fff"/><g fill="#ffd166"><rect x="9" y="10" width="3" height="3"/><rect x="18" y="10" width="3" height="3"/><rect x="9" y="16" width="3" height="3"/><rect x="18" y="16" width="3" height="3"/></g><rect x="13" y="20" width="4" height="6" fill="#5a3a26"/></svg>',
};
function diffBadge(d, size = 14) {
  const s = size;
  if (d === 0) return `<svg width="${s}" height="${s}" viewBox="0 0 14 14"><circle cx="7" cy="7" r="6" fill="#2a9d4b"/></svg>`;
  if (d === 1) return `<svg width="${s}" height="${s}" viewBox="0 0 14 14"><rect x="1.5" y="1.5" width="11" height="11" fill="#1d63d6"/></svg>`;
  if (d === 2) return `<svg width="${s}" height="${s}" viewBox="0 0 14 14"><path d="M7 0.5 L13.5 7 L7 13.5 L0.5 7z" fill="#111"/></svg>`;
  return `<svg width="${s * 1.8}" height="${s}" viewBox="0 0 25 14"><path d="M6.5 0.5 L12.5 7 L6.5 13.5 L0.5 7z M18.5 0.5 L24.5 7 L18.5 13.5 L12.5 7z" fill="#111"/></svg>`;
}

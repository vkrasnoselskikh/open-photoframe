import { useId, type ReactNode } from 'react';
import { demoLooks, type Look } from './people';

/** Описание картинки: «сцена:человек@возраст+человек:вариант:сезон». */
export interface ArtSpec { scene: SceneName; people: { id: string; age: number }[]; seed: number; season: Season }
export type Season = 'winter' | 'spring' | 'summer' | 'autumn';
export type SceneName = 'sea' | 'dacha' | 'wedding' | 'birthday' | 'newyear' | 'school' | 'suzdal' | 'park' | 'home';

export const artKey = (a: ArtSpec) => [a.scene, a.people.map(p => `${p.id}@${p.age}`).join('+'), a.seed, a.season].join(':');

export function parseArt(key: string): ArtSpec | null {
  const [scene, people, seed, season] = key.split(':');
  if (!(scene in SCENES) || !season) return null;
  return {
    scene: scene as SceneName, seed: Number(seed), season: season as Season,
    people: people ? people.split('+').map(p => ({ id: p.split('@')[0], age: Number(p.split('@')[1]) })) : [],
  };
}

const SEASON = {
  winter: { sky: ['#B9CFDF', '#EDF3F5'], ground: '#F4F8F9', far: '#D5E2E8', leaf: '#C7D8DE' },
  spring: { sky: ['#8EC6E0', '#E6F3EC'], ground: '#8FBF6A', far: '#B9D6A0', leaf: '#A9CF7C' },
  summer: { sky: ['#5DB1DE', '#D9F0F2'], ground: '#6FAE55', far: '#9CC98A', leaf: '#4E9A51' },
  autumn: { sky: ['#9DB8C6', '#F3E7D2'], ground: '#B9A054', far: '#D9BE78', leaf: '#D9822B' },
} satisfies Record<Season, unknown>;

function Tree({ x, y, s, color, bare }: { x: number; y: number; s: number; color: string; bare?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <rect x={-9} y={-120} width={18} height={125} rx={6} fill="#6B4A34" />
      {bare
        ? <path d="M0 -110 L-50 -190 M0 -90 L55 -170 M0 -115 L8 -215 M-25 -150 L-62 -160 M27 -130 L66 -128" stroke="#6B4A34" strokeWidth={9} strokeLinecap="round" fill="none" />
        : <><circle cx={-38} cy={-150} r={52} fill={color} /><circle cx={36} cy={-158} r={56} fill={color} /><circle cx={0} cy={-205} r={58} fill={color} /></>}
    </g>
  );
}

function Fir({ x, y, s, lights }: { x: number; y: number; s: number; lights?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <rect x={-12} y={-30} width={24} height={34} fill="#6B4A34" />
      <path d="M0 -330 L70 -220 H38 L100 -125 H58 L125 -25 H-125 L-58 -125 H-100 L-38 -220 H-70 Z" fill="#2E6B4F" />
      {lights && <>
        {[[0, -250, '#F2B441'], [-40, -190, '#E4572E'], [34, -170, '#F4F1EA'], [-60, -90, '#F2B441'], [0, -120, '#E4572E'], [66, -80, '#7FC4DD'], [-10, -55, '#F4F1EA'], [-92, -42, '#7FC4DD'], [40, -40, '#F2B441']]
          .map(([cx, cy, c]) => <circle key={`${cx}${cy}`} cx={cx} cy={cy} r={11} fill={c as string} />)}
        <path d="M0 -368 L10 -340 L39 -340 L16 -322 L24 -294 L0 -311 L-24 -294 L-16 -322 L-39 -340 L-10 -340 Z" fill="#F2B441" />
      </>}
    </g>
  );
}

const Room = ({ wall, floor }: { wall: string; floor: string }) => (
  <><rect width={1600} height={1000} fill={wall} /><rect y={760} width={1600} height={240} fill={floor} /><rect y={748} width={1600} height={14} fill="#FFFFFF" opacity={0.55} /></>
);

const Outdoors = ({ season, sky, seed }: { season: Season; sky: string; seed: number }) => {
  const c = SEASON[season];
  return (
    <>
      <rect width={1600} height={1000} fill={`url(#${sky})`} />
      <circle cx={260 + (seed % 5) * 230} cy={170} r={62} fill="#FFF3C9" opacity={0.9} />
      <path d={`M0 640 Q ${380 + (seed % 3) * 60} 500 800 610 T1600 570 V1000 H0 Z`} fill={c.far} />
      <path d="M0 740 Q 520 660 1000 730 T1600 700 V1000 H0 Z" fill={c.ground} />
    </>
  );
};

type SceneProps = { season: Season; sky: string; seed: number };

const SCENES: Record<SceneName, (p: SceneProps) => ReactNode> = {
  sea: ({ sky, seed }) => (
    <>
      <rect width={1600} height={1000} fill={`url(#${sky})`} />
      <circle cx={1180 - (seed % 4) * 190} cy={210} r={78} fill="#FFE9A8" />
      <rect y={470} width={1600} height={300} fill="#2C8FB5" />
      <path d="M0 560 q100 -26 200 0 t200 0 t200 0 t200 0 t200 0 t200 0 t200 0 t200 0 M0 640 q100 -26 200 0 t200 0 t200 0 t200 0 t200 0 t200 0 t200 0 t200 0" stroke="#BFE4EC" strokeWidth={9} fill="none" opacity={0.7} />
      <g transform={`translate(${240 + (seed % 3) * 420} 480)`}><path d="M-10 -150 V0 M-10 -150 L80 -20 H-10 Z M-22 -120 L-80 -20 H-22 Z" fill="#fff" stroke="#fff" strokeWidth={5} /><path d="M-100 0 H110 L80 44 H-70 Z" fill="#E4572E" /></g>
      <path d="M0 780 Q 420 710 860 765 T1600 745 V1000 H0 Z" fill="#F1D9A6" />
    </>
  ),
  dacha: p => (
    <>
      <Outdoors {...p} />
      <g transform={`translate(${p.seed % 2 ? 1080 : 170} 390)`}>
        <rect y={130} width={360} height={240} fill="#D98E4A" /><path d="M-40 140 L180 -20 L400 140 Z" fill="#8C3B2A" />
        <rect x={50} y={190} width={90} height={90} fill="#DFF1F5" stroke="#fff" strokeWidth={12} /><rect x={220} y={190} width={90} height={180} fill="#6B4A34" />
      </g>
      <Tree x={p.seed % 2 ? 260 : 1340} y={800} s={1.7} color={SEASON[p.season].leaf} bare={p.season === 'winter'} />
      <path d="M0 830 H1600 M0 880 H1600" stroke="#fff" strokeWidth={14} opacity={0.75} />
      {Array.from({ length: 20 }, (_, i) => <rect key={i} x={i * 84} y={800} width={24} height={130} rx={8} fill="#fff" opacity={0.85} />)}
    </>
  ),
  wedding: p => (
    <>
      <Outdoors {...p} season="summer" />
      <path d="M470 900 V400 Q800 90 1130 400 V900" stroke="#fff" strokeWidth={34} fill="none" />
      {Array.from({ length: 15 }, (_, i) => {
        const a = Math.PI * (i / 14);
        return <g key={i}><circle cx={800 - Math.cos(a) * 335} cy={420 - Math.sin(a) * 180} r={34} fill={i % 2 ? '#F3A6B0' : '#FCE4E4'} /><circle cx={800 - Math.cos(a) * 335} cy={420 - Math.sin(a) * 180} r={12} fill="#F2B441" /></g>;
      })}
    </>
  ),
  birthday: ({ seed }) => (
    <>
      <Room wall={['#F8D9B8', '#CFE5E3', '#F3C9C2'][seed % 3]} floor="#B98457" />
      <path d="M0 90 Q400 220 800 110 T1600 90" stroke="#fff" strokeWidth={6} fill="none" />
      {Array.from({ length: 12 }, (_, i) => <path key={i} d={`M${60 + i * 132} ${125 + Math.sin(i) * 25} l34 74 l34 -74 Z`} fill={['#E4572E', '#F2B441', '#2F7F79', '#4A6FA5'][i % 4]} />)}
      {[[170, 400, '#E4572E'], [280, 330, '#F2B441'], [1330, 350, '#2F7F79'], [1450, 430, '#4A6FA5']].map(([x, y, c]) =>
        <g key={x}><path d={`M${x} ${y} Q${Number(x) + 30} 600 ${x} 780`} stroke="#fff" strokeWidth={4} fill="none" /><ellipse cx={x} cy={y} rx={62} ry={76} fill={c as string} /></g>)}
    </>
  ),
  newyear: ({ seed }) => (
    <>
      <Room wall="#29463F" floor="#7A4E33" />
      <rect x={seed % 2 ? 150 : 1090} y={150} width={330} height={360} fill="#16263B" stroke="#E9DFCB" strokeWidth={22} />
      {Array.from({ length: 14 }, (_, i) => <circle key={i} cx={(seed % 2 ? 180 : 1120) + (i * 67) % 270} cy={185 + (i * 53) % 290} r={7} fill="#fff" />)}
      <Fir x={seed % 2 ? 1290 : 300} y={810} s={1.75} lights />
      <rect x={seed % 2 ? 1060 : 430} y={760} width={110} height={90} fill="#E4572E" /><path d={`M${seed % 2 ? 1115 : 485} 760 v90`} stroke="#F2B441" strokeWidth={16} />
    </>
  ),
  school: p => (
    <>
      <Outdoors {...p} season="autumn" />
      <rect x={330} y={260} width={940} height={500} fill="#E8C98F" /><rect x={300} y={220} width={1000} height={50} fill="#8C5A3A" />
      {Array.from({ length: 10 }, (_, i) => <rect key={i} x={390 + (i % 5) * 180} y={330 + Math.floor(i / 5) * 190} width={104} height={118} fill="#CFE6EE" stroke="#fff" strokeWidth={10} />)}
      <rect x={730} y={560} width={140} height={200} fill="#6B4A34" />
      <Tree x={160} y={820} s={1.8} color="#D9822B" /><Tree x={1450} y={820} s={1.6} color="#E4A72E" />
    </>
  ),
  suzdal: p => (
    <>
      <Outdoors {...p} />
      <g transform={`translate(${p.seed % 2 ? 900 : 260} 0)`}>
        <rect x={60} y={400} width={320} height={320} fill="#FBF8F1" />
        {[[110, 330, 34], [220, 250, 52], [330, 330, 34]].map(([x, y, r]) =>
          <g key={x}><rect x={x - r * 0.6} y={y} width={r * 1.2} height={90} fill="#FBF8F1" /><path d={`M${x - r} ${y} Q${x - r * 1.3} ${y - r} ${x} ${y - r * 2.1} Q${x + r * 1.3} ${y - r} ${x + r} ${y} Z`} fill="#2D5C9A" /><path d={`M${x} ${y - r * 2} v-34`} stroke="#F2B441" strokeWidth={7} /></g>)}
        <path d="M185 720 V600 Q220 550 255 600 V720 Z" fill="#6B4A34" />
      </g>
      <Tree x={p.seed % 2 ? 330 : 1250} y={800} s={1.4} color={SEASON[p.season].leaf} bare={p.season === 'winter'} />
    </>
  ),
  park: p => (
    <>
      <Outdoors {...p} />
      {p.season === 'winter' ? <><Fir x={250} y={790} s={1.3} /><Fir x={1370} y={800} s={1.5} /></> : <><Tree x={230} y={790} s={1.7} color={SEASON[p.season].leaf} /><Tree x={1400} y={800} s={1.9} color={SEASON[p.season].leaf} /></>}
      {p.season === 'winter' && p.seed % 2 === 0 && <g transform="translate(1110 860)"><circle r={74} cy={-60} fill="#fff" /><circle r={52} cy={-170} fill="#fff" /><circle r={36} cy={-245} fill="#fff" /><circle r={5} cx={-12} cy={-252} fill="#26303B" /><circle r={5} cx={12} cy={-252} fill="#26303B" /><path d="M0 -243 l34 8 l-34 6 Z" fill="#E4572E" /></g>}
    </>
  ),
  home: ({ seed }) => (
    <>
      <Room wall={['#DDE6DA', '#F0DFC4', '#CBDCE4'][seed % 3]} floor="#A97B52" />
      <rect x={610} y={130} width={380} height={300} fill="#A9D3E6" stroke="#fff" strokeWidth={24} /><path d="M800 130 V430" stroke="#fff" strokeWidth={16} />
      <rect x={150} y={500} width={1300} height={290} rx={60} fill={['#2F7F79', '#4A6FA5', '#C96F4A'][seed % 3]} />
      <rect x={90} y={590} width={150} height={240} rx={50} fill={['#276B66', '#3E5E8E', '#B25E3C'][seed % 3]} /><rect x={1360} y={590} width={150} height={240} rx={50} fill={['#276B66', '#3E5E8E', '#B25E3C'][seed % 3]} />
    </>
  ),
};

function Head({ look }: { look: Look }) {
  return (
    <>
      {look.style === 'long' && <path d="M-50 -8 Q-58 -62 0 -62 Q58 -62 50 -8 L56 62 H-56 Z" fill={look.hair} />}
      {look.style === 'pigtails' && <><circle cx={-58} cy={4} r={20} fill={look.hair} /><circle cx={58} cy={4} r={20} fill={look.hair} /></>}
      <circle r={46} fill={look.skin} />
      {look.style === 'grandpa'
        ? <><path d="M-48 6 Q-60 -22 -38 -34 L-36 0 Z M48 6 Q60 -22 38 -34 L36 0 Z" fill={look.hair} /><path d="M-22 18 Q0 4 22 18 Q0 30 -22 18 Z" fill={look.hair} /><g fill="none" stroke="#39434D" strokeWidth={4}><circle cx={-17} cy={-5} r={13} /><circle cx={17} cy={-5} r={13} /><path d="M-4 -5 H4" /></g></>
        : <path d="M-47 -4 Q-50 -54 0 -54 Q50 -54 47 -4 Q30 -30 4 -30 Q-26 -30 -47 -4 Z" fill={look.hair} />}
      <circle cx={-17} cy={-4} r={5} fill="#2B211C" /><circle cx={17} cy={-4} r={5} fill="#2B211C" />
      <path d={look.style === 'grandpa' ? 'M-10 29 Q0 35 10 29' : 'M-16 16 Q0 32 16 16'} stroke="#A2473A" strokeWidth={5} fill="none" strokeLinecap="round" />
    </>
  );
}

function Figure({ id, age, x, warm, bride }: { id: string; age: number; x: number; warm: boolean; bride: boolean }) {
  const look = demoLooks[id];
  const size = look.adult ? 1.5 : Math.min(1.3, 0.72 + age * 0.06);
  const shirt = bride ? '#FFFFFF' : look.shirt;
  return (
    <g transform={`translate(${x} 930) scale(${size})`}>
      {bride
        ? <path d="M-36 -220 H36 L92 0 H-92 Z" fill={shirt} />
        : <><path d="M-34 -110 H34 V0 H6 V-80 H-6 V0 H-34 Z" fill={warm ? '#3A4450' : '#4B5B6B'} /><rect x={-46} y={-232} width={92} height={140} rx={30} fill={shirt} /></>}
      <path d="M-42 -205 Q-76 -160 -62 -106 M42 -205 Q76 -160 62 -106" stroke={bride ? look.skin : shirt} strokeWidth={24} strokeLinecap="round" fill="none" />
      <g transform="translate(0 -278)"><Head look={look} />{bride && <path d="M-46 -22 Q0 -76 46 -22 L74 90 Q52 20 46 -10 Q0 -52 -46 -10 Q-52 20 -74 90 Z" fill="#fff" opacity={0.75} />}
        {warm && <><path d="M-50 -16 Q-50 -66 0 -66 Q50 -66 50 -16 Z" fill={shirt} /><circle cy={-70} r={14} fill="#fff" /></>}
      </g>
      {warm && <rect x={-40} y={-240} width={80} height={24} rx={12} fill="#F2B441" />}
    </g>
  );
}

export function DemoArt({ art }: { art: string }) {
  const id = useId();
  const spec = parseArt(art);
  if (!spec) return null;
  const { scene, people, seed, season } = spec;
  const indoor = scene === 'birthday' || scene === 'newyear' || scene === 'home';
  const shown = scene === 'wedding' ? [...people, { id: 'groom', age: 30 }] : people;
  const colors = SEASON[scene === 'sea' ? 'summer' : season].sky;
  const step = 215;
  const middle = 800 + ((seed % 3) - 1) * (shown.length > 2 ? 0 : 130);
  return (
    <svg viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice" className="art" aria-hidden="true">
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop stopColor={colors[0]} /><stop offset="1" stopColor={colors[1]} /></linearGradient></defs>
      {SCENES[scene]({ season, sky: id, seed })}
      {shown.map((p, i) => <Figure key={p.id} {...p} x={middle + (i - (shown.length - 1) / 2) * step} warm={season === 'winter' && !indoor && scene !== 'wedding'} bride={scene === 'wedding' && p.id === 'anya'} />)}
      {scene === 'birthday' && <g transform="translate(800 960)"><rect x={-150} y={-110} width={300} height={120} rx={18} fill="#FBEFE2" /><path d="M-150 -80 q25 34 50 0 t50 0 t50 0 t50 0 t50 0 t50 0 v-32 h-300 Z" fill="#E98B8B" />{[-80, 0, 80].map(x => <g key={x}><rect x={x - 5} y={-165} width={10} height={54} fill="#4A6FA5" /><circle cx={x} cy={-176} r={10} fill="#F2B441" /></g>)}</g>}
      {season === 'winter' && !indoor && Array.from({ length: 34 }, (_, i) => <circle key={i} cx={(i * 197 + seed * 41) % 1600} cy={(i * 131 + seed * 67) % 900} r={5 + (i % 4) * 2} fill="#fff" opacity={0.85} />)}
    </svg>
  );
}

/** Маленькая вырезка лица – так рамка показывает найденного человека. */
export function DemoFace({ id }: { id: string }) {
  const look = demoLooks[id];
  if (!look) return null;
  return <svg viewBox="-80 -84 160 160" className="art" aria-hidden="true"><rect x={-80} y={-84} width={160} height={160} fill="#CFDDD6" /><rect x={-56} y={44} width={112} height={60} rx={30} fill={look.shirt} /><Head look={look} /></svg>;
}

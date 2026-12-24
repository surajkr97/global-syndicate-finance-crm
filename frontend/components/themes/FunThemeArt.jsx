// Drawings for the manager themes: one for the dashboard banner and one for the page background.
// All are decoration only, so every <svg> is aria-hidden.

const PETALS = [0, 72, 144, 216, 288];

function Flower({ x, y, s = 1, fill, rot = 0 }) {
    return (
        <g transform={`translate(${x} ${y}) scale(${s})`}>
            {PETALS.map((a) => <ellipse key={a} cx="0" cy="-7" rx="5" ry="7.5" fill={fill} transform={`rotate(${a + rot})`} />)}
            <circle r="2.6" fill="#fcd34d" />
        </g>
    );
}

function Leaf({ x, y, s = 1, rot = 0, fill }) {
    return (
        <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`}>
            <path d="M0 0C6-8 18-8 26 0 18 8 6 8 0 0Z" fill={fill} />
            <path d="M2 0H22" stroke="rgba(20,60,30,.35)" strokeWidth="1" />
        </g>
    );
}

function Pine({ x, y, s = 1 }) {
    return (
        <g transform={`translate(${x} ${y}) scale(${s})`}>
            <rect x="-2" y="0" width="4" height="8" fill="#6b4f3a" />
            <path d="M0-34 14-10H-14Z" fill="#2f6f5e" />
            <path d="M0-24 17 2H-17Z" fill="#2f6f5e" />
            <path d="M0-34 6-24H-6Z" fill="#fff" />
            <path d="M0-24 7-14H-7Z" fill="#fff" opacity=".9" />
        </g>
    );
}

function Sparkle({ x, y, s = 1, fill }) {
    return <path transform={`translate(${x} ${y}) scale(${s})`} d="M0-8C1-2 2-1 8 0 2 1 1 2 0 8-1 2-2 1-8 0-2-1-1-2 0-8Z" fill={fill} />;
}

function Flake({ x, y, s = 1, stroke = '#fff' }) {
    return (
        <g transform={`translate(${x} ${y}) scale(${s})`} stroke={stroke} strokeWidth="2" strokeLinecap="round">
            <path d="M0-9v18M-9 0h18M-6-6l12 12M6-6l-12 12" />
        </g>
    );
}

const Svg = ({ w, h, className, children, preserve }) => (
    <svg viewBox={`0 0 ${w} ${h}`} className={className} aria-hidden="true" focusable="false" preserveAspectRatio={preserve}>
        {children}
    </svg>
);

const BANNER = {
    sakura: (
        <>
            <path d="M430 14C370 28 330 50 280 58S196 72 150 104" stroke="#8a4b5c" strokeWidth="5" fill="none" strokeLinecap="round" />
            <path d="M326 46C308 30 302 16 306 4" stroke="#8a4b5c" strokeWidth="3" fill="none" strokeLinecap="round" />
            <path d="M222 66C214 84 216 100 228 114" stroke="#8a4b5c" strokeWidth="3" fill="none" strokeLinecap="round" />
            <Flower x={306} y={8} s={1.1} fill="#f9a8d4" rot={10} />
            <Flower x={338} y={40} s={1.4} fill="#f472b6" />
            <Flower x={282} y={60} s={1.2} fill="#fbcfe8" rot={30} />
            <Flower x={250} y={64} s={1} fill="#f9a8d4" rot={50} />
            <Flower x={228} y={112} s={1.1} fill="#f472b6" rot={20} />
            <Flower x={186} y={86} s={0.9} fill="#fbcfe8" />
            <Flower x={392} y={24} s={1.2} fill="#f9a8d4" rot={40} />
            <ellipse cx="120" cy="60" rx="5" ry="3" fill="#f9a8d4" transform="rotate(30 120 60)" />
            <ellipse cx="160" cy="30" rx="4" ry="2.5" fill="#f472b6" transform="rotate(-20 160 30)" />
        </>
    ),
    starry: (
        <>
            <mask id="fun-moon">
                <rect width="420" height="130" fill="#fff" />
                <circle cx="354" cy="40" r="25" fill="#000" />
            </mask>
            <circle cx="340" cy="50" r="27" fill="#fde68a" mask="url(#fun-moon)" />
            <Sparkle x={250} y={30} s={1.1} fill="#fff" />
            <Sparkle x={292} y={92} s={0.8} fill="#fde68a" />
            <Sparkle x={390} y={98} s={0.9} fill="#fff" />
            <Sparkle x={200} y={80} s={0.6} fill="#c4b5fd" />
            <Sparkle x={150} y={26} s={0.7} fill="#fff" />
            <Sparkle x={404} y={20} s={0.6} fill="#fde68a" />
            <g fill="#fff" opacity=".8">
                <circle cx="120" cy="90" r="1.4" /><circle cx="180" cy="50" r="1" /><circle cx="230" cy="110" r="1.2" />
                <circle cx="320" cy="110" r="1" /><circle cx="380" cy="64" r="1.3" /><circle cx="270" cy="60" r="1" />
            </g>
        </>
    ),
    ocean: (
        <>
            <circle cx="318" cy="82" r="36" fill="#ffd27a" opacity=".95" />
            <path d="M244 40l6 4 6-4M270 28l5 3 5-3M226 56l4 3 4-3" stroke="#6b4b5a" strokeWidth="1.6" fill="none" strokeLinecap="round" />
            <path d="M0 86Q35 74 70 86T140 86T210 86T280 86T350 86T420 86V130H0Z" fill="#7cc6c0" opacity=".75" />
            <path d="M0 100Q35 90 70 100T140 100T210 100T280 100T350 100T420 100V130H0Z" fill="#3fa39c" opacity=".8" />
            <path d="M0 114Q35 106 70 114T140 114T210 114T280 114T350 114T420 114V130H0Z" fill="#0f766e" opacity=".85" />
        </>
    ),
    garden: (
        <>
            <path d="M430 10C380 40 340 40 300 70S220 110 170 120" stroke="#4d7c3a" strokeWidth="3.5" fill="none" strokeLinecap="round" />
            <Leaf x={392} y={30} s={1.1} rot={-30} fill="#65a30d" />
            <Leaf x={372} y={40} rot={150} fill="#4d9a3c" />
            <Leaf x={330} y={56} s={1.2} rot={-40} fill="#15803d" />
            <Leaf x={308} y={70} rot={140} fill="#65a30d" />
            <Leaf x={262} y={92} s={1.1} rot={-35} fill="#4d9a3c" />
            <Leaf x={238} y={104} s={0.9} rot={150} fill="#15803d" />
            <Leaf x={200} y={114} rot={-20} fill="#65a30d" />
            <Flower x={352} y={48} s={0.9} fill="#ffffff" />
            <Flower x={284} y={82} s={0.8} fill="#fde68a" rot={20} />
            <Flower x={218} y={108} s={0.8} fill="#f9a8d4" />
        </>
    ),
    winter: (
        <>
            <path d="M0 104Q90 76 200 98T420 88V130H0Z" fill="#ffffff" />
            <path d="M0 116Q110 100 230 114T420 108V130H0Z" fill="#eef4fc" />
            <Pine x={300} y={96} />
            <Pine x={332} y={92} s={1.25} />
            <Pine x={366} y={98} s={0.9} />
            <Pine x={250} y={104} s={0.8} />
            <Flake x={150} y={37} s={0.8} />
            <Flake x={220} y={59} s={0.55} />
            <Flake x={396} y={32} s={0.7} />
        </>
    ),
};

export function FunBannerArt({ theme }) {
    return (
        <Svg w={420} h={130} className="fun-banner-art" preserve="xMaxYMax meet">
            {BANNER[theme]}
        </Svg>
    );
}

function Pattern({ id, size, children }) {
    return (
        <svg className="fun-art-pattern" aria-hidden="true" focusable="false">
            <defs>
                <pattern id={id} width={size} height={size} patternUnits="userSpaceOnUse">{children}</pattern>
            </defs>
            <rect width="100%" height="100%" fill={`url(#${id})`} />
        </svg>
    );
}

const PETAL_SPOTS = [[40, 50, 20, '#f472b6'], [180, 30, -30, '#f9a8d4'], [120, 140, 60, '#c084fc'], [220, 190, 10, '#f472b6'], [60, 210, -50, '#f9a8d4']];
const STAR_SPOTS = [[30, 40, 1.2, '#fff'], [120, 160, 1, '#c4b5fd'], [80, 90, 1.4, '#fde68a'], [150, 30, 1.1, '#fff'], [200, 120, 0.9, '#fff'], [20, 200, 1.2, '#c4b5fd']];

const BACKDROP = {
    sakura: (
        <>
            <Pattern id="fun-petals" size={260}>
                {PETAL_SPOTS.map(([x, y, r, c]) => <ellipse key={`${x}-${y}`} cx={x} cy={y} rx="7" ry="4" fill={c} opacity=".55" transform={`rotate(${r} ${x} ${y})`} />)}
            </Pattern>
            <Svg w={560} h={300} className="fun-art-corner">
                <path d="M560 30C470 54 400 96 320 108S180 140 120 210" stroke="#9b5a6c" strokeWidth="8" fill="none" strokeLinecap="round" />
                <path d="M400 92C380 60 372 36 380 10" stroke="#9b5a6c" strokeWidth="5" fill="none" strokeLinecap="round" />
                <path d="M250 124C236 156 240 186 258 210" stroke="#9b5a6c" strokeWidth="5" fill="none" strokeLinecap="round" />
                <Flower x={380} y={14} s={2.2} fill="#f9a8d4" />
                <Flower x={430} y={70} s={2.8} fill="#f472b6" rot={17} />
                <Flower x={330} y={104} s={2.4} fill="#fbcfe8" rot={34} />
                <Flower x={270} y={116} s={2} fill="#f9a8d4" rot={51} />
                <Flower x={258} y={210} s={2.2} fill="#f472b6" rot={68} />
                <Flower x={190} y={160} s={1.8} fill="#fbcfe8" rot={85} />
                <Flower x={500} y={40} s={2.4} fill="#f9a8d4" rot={102} />
                <Flower x={140} y={200} s={1.6} fill="#f472b6" rot={119} />
            </Svg>
            <Svg w={420} h={220} className="fun-art-corner-left">
                <path d="M0 200C70 180 130 150 190 150S300 170 360 120" stroke="#9b5a6c" strokeWidth="6" fill="none" strokeLinecap="round" />
                <Flower x={190} y={148} s={2} fill="#fbcfe8" />
                <Flower x={260} y={160} s={1.6} fill="#f472b6" rot={23} />
                <Flower x={360} y={120} s={2.2} fill="#f9a8d4" rot={46} />
                <Flower x={110} y={172} s={1.8} fill="#f9a8d4" rot={69} />
            </Svg>
        </>
    ),
    starry: (
        <Pattern id="fun-stars" size={230}>
            {STAR_SPOTS.map(([x, y, r, c]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill={c} />)}
        </Pattern>
    ),
    ocean: (
        <>
            <svg viewBox="0 0 400 400" className="fun-art-sun" aria-hidden="true" focusable="false">
                <defs>
                    <radialGradient id="fun-sun">
                        <stop offset="0" stopColor="#ffd27a" />
                        <stop offset=".42" stopColor="#ffc46b" />
                        <stop offset=".45" stopColor="#ffd27a" stopOpacity=".45" />
                        <stop offset="1" stopColor="#ffd27a" stopOpacity="0" />
                    </radialGradient>
                </defs>
                <circle cx="200" cy="200" r="200" fill="url(#fun-sun)" />
                <path d="M60 120l10 7 10-7M100 92l8 6 8-6M34 160l8 5 8-5" stroke="#6b4b5a" strokeWidth="3" fill="none" strokeLinecap="round" />
            </svg>
            <Svg w={1440} h={220} className="fun-art-bottom" preserve="none">
                <path d="M0 90Q90 60 180 90T360 90T540 90T720 90T900 90T1080 90T1260 90T1440 90V220H0Z" fill="#9fd6d1" opacity=".65" />
                <path d="M0 125Q90 100 180 125T360 125T540 125T720 125T900 125T1080 125T1260 125T1440 125V220H0Z" fill="#5bb5ad" opacity=".6" />
                <path d="M0 165Q90 145 180 165T360 165T540 165T720 165T900 165T1080 165T1260 165T1440 165V220H0Z" fill="#1f8f86" opacity=".55" />
            </Svg>
        </>
    ),
    garden: (
        <>
            <Pattern id="fun-leaves" size={240}>
                <Leaf x={40} y={60} s={0.8} rot={-30} fill="#86c98f" />
                <Leaf x={170} y={40} s={0.8} rot={40} fill="#a3d977" />
                <Leaf x={110} y={160} s={0.8} rot={120} fill="#7cc489" />
                <Leaf x={210} y={200} s={0.8} rot={-60} fill="#b5dd8a" />
            </Pattern>
            <Svg w={560} h={300} className="fun-art-corner">
                <path d="M560 20C490 70 430 70 380 110S270 180 190 200" stroke="#3f7a32" strokeWidth="5" fill="none" strokeLinecap="round" />
                <Leaf x={520} y={46} s={1.8} rot={-30} fill="#65a30d" />
                <Leaf x={492} y={60} s={1.6} rot={150} fill="#4d9a3c" />
                <Leaf x={440} y={84} s={2} rot={-40} fill="#15803d" />
                <Leaf x={404} y={100} s={1.7} rot={140} fill="#65a30d" />
                <Leaf x={346} y={136} s={1.9} rot={-35} fill="#4d9a3c" />
                <Leaf x={310} y={156} s={1.6} rot={150} fill="#15803d" />
                <Leaf x={250} y={184} s={1.7} rot={-20} fill="#65a30d" />
                <Flower x={460} y={74} s={1.6} fill="#ffffff" />
                <Flower x={372} y={120} s={1.4} fill="#fde68a" />
                <Flower x={280} y={170} s={1.4} fill="#f9a8d4" />
            </Svg>
            <Svg w={420} h={200} className="fun-art-corner-left">
                <Leaf x={40} y={170} s={2.4} rot={-70} fill="#4d9a3c" />
                <Leaf x={80} y={160} s={2.6} rot={-110} fill="#15803d" />
                <Leaf x={130} y={176} s={2.2} rot={-60} fill="#65a30d" />
                <Leaf x={20} y={140} s={2} rot={-40} fill="#84cc16" />
                <Leaf x={170} y={180} s={2} rot={-120} fill="#4d9a3c" />
                <Flower x={110} y={120} s={1.5} fill="#ffffff" />
                <Flower x={60} y={110} s={1.3} fill="#fde68a" rot={30} />
            </Svg>
        </>
    ),
    winter: (
        <>
            <Pattern id="fun-flakes" size={220}>
                <Flake x={40} y={40} />
                <Flake x={160} y={90} s={0.7} />
                <Flake x={90} y={170} s={0.85} />
            </Pattern>
            <Svg w={1440} h={240} className="fun-art-bottom" preserve="xMidYMax slice">
                <path d="M0 150Q240 90 520 140T1040 120T1440 130V240H0Z" fill="#ffffff" opacity=".95" />
                <path d="M0 190Q300 150 640 185T1440 170V240H0Z" fill="#eef4fc" />
                <Pine x={1120} y={140} s={1.8} />
                <Pine x={1180} y={132} s={2.3} />
                <Pine x={1250} y={146} s={1.6} />
                <Pine x={180} y={160} s={1.7} />
                <Pine x={240} y={150} s={2.1} />
                <Pine x={980} y={156} s={1.4} />
            </Svg>
        </>
    ),
};

export function FunBackdropArt({ theme }) {
    return BACKDROP[theme] || null;
}

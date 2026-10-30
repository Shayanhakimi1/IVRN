/**
 * Brand illustrations (inline SVG, no external assets).
 * Motif: the wave line — water of hydrotherapy and the curve of recovery.
 * Decorative: every SVG is aria-hidden; the surrounding text carries the meaning.
 */

const C = {
  ink: "var(--color-ink)",
  inkSoft: "var(--color-ink-soft)",
  brand50: "var(--color-brand-50)",
  brand100: "var(--color-brand-100)",
  brand200: "var(--color-brand-200)",
  brand500: "var(--color-brand-500)",
  brand600: "var(--color-brand-600)",
  brand700: "var(--color-brand-700)",
  amber100: "var(--color-amber-100)",
  amber400: "var(--color-amber-400)",
  amber500: "var(--color-amber-500)",
  amber800: "var(--color-amber-800)",
  line: "var(--color-line)",
};

/** Dog walking on an underwater treadmill, with the recovery curve drawing above it. */
export function HydroTreadmillIllustration({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 520 380" className={className} aria-hidden focusable="false">
      <defs>
        <clipPath id="tank-clip">
          <rect x="70" y="150" width="380" height="172" rx="24" />
        </clipPath>
      </defs>

      <circle cx="262" cy="214" r="166" fill={C.brand50} />

      {/* Recovery curve */}
      <path
        className="draw-line"
        style={{ ["--len" as string]: 520 }}
        d="M52 128 C 132 132, 160 92, 222 96 S 330 58, 372 62 S 446 34, 474 26"
        fill="none"
        stroke={C.amber500}
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      {[
        [52, 128],
        [222, 96],
        [372, 62],
        [474, 26],
      ].map(([x, y], i) => (
        <circle key={i} className="reveal" style={{ ["--i" as string]: i + 3 }} cx={x} cy={y} r="6" fill="white" stroke={C.amber500} strokeWidth="3" />
      ))}

      {/* Tank interior */}
      <path d="M70 176 L70 298 Q70 322 94 322 L426 322 Q450 322 450 298 L450 176 Z" fill="white" opacity="0.75" />

      {/* Dog — stands above the water line; only the legs and belly are underwater */}
      <g>
        <g>
          <path d="M158 192 Q 122 178 114 142" fill="none" stroke={C.amber400} strokeWidth="13" strokeLinecap="round" />
          <rect x="166" y="226" width="18" height="70" rx="9" fill={C.amber500} transform="rotate(8 175 226)" />
          <rect x="300" y="226" width="18" height="70" rx="9" fill={C.amber500} transform="rotate(-8 309 226)" />
          <ellipse cx="183" cy="214" rx="34" ry="36" fill={C.amber400} />
          <ellipse cx="248" cy="206" rx="94" ry="41" fill={C.amber400} />
          <rect x="190" y="230" width="18" height="66" rx="9" fill={C.amber400} transform="rotate(-6 199 230)" />
          <rect x="320" y="228" width="18" height="68" rx="9" fill={C.amber400} transform="rotate(6 329 228)" />
          <path d="M298 190 L 330 132 L 366 150 L 338 222 Z" fill={C.amber400} />
          <path d="M318 168 L 352 176" stroke={C.brand600} strokeWidth="9" strokeLinecap="round" />
          <circle cx="346" cy="128" r="31" fill={C.amber400} />
          <ellipse cx="382" cy="141" rx="25" ry="15" fill={C.amber400} />
          <circle cx="404" cy="135" r="5.5" fill={C.ink} />
          <circle cx="352" cy="119" r="3.6" fill={C.ink} />
          <ellipse cx="327" cy="128" rx="11" ry="23" fill={C.amber500} transform="rotate(16 327 128)" />
        </g>
      </g>

      <g clipPath="url(#tank-clip)">
        {/* Water: two layers drifting in opposite directions */}
        <path
          className="wave-drift"
          d="M40 238 C 90 226, 130 250, 180 238 S 270 226, 320 238 S 410 250, 470 236 L 470 340 L 40 340 Z"
          fill={C.brand500}
          opacity="0.24"
        />
        <path
          className="wave-drift-slow"
          d="M40 250 C 100 242, 140 260, 200 250 S 300 240, 350 252 S 430 258, 480 246 L 480 340 L 40 340 Z"
          fill={C.brand600}
          opacity="0.16"
        />
        {[
          [130, 280, 4],
          [270, 300, 3],
          [380, 274, 5],
          [220, 268, 2.5],
        ].map(([x, y, r], i) => (
          <circle key={i} className="float-soft" style={{ animationDelay: `${i * 700}ms` }} cx={x} cy={y} r={r} fill="white" opacity="0.8" />
        ))}

        {/* Treadmill belt */}
        <rect x="92" y="296" width="336" height="14" rx="7" fill={C.inkSoft} />
        <circle cx="104" cy="303" r="9" fill={C.ink} />
        <circle cx="416" cy="303" r="9" fill={C.ink} />
      </g>

      {/* Open-top tank walls (glass) */}
      <path d="M70 176 L70 298 Q70 322 94 322 L426 322 Q450 322 450 298 L450 176" fill="none" stroke={C.brand200} strokeWidth="3.5" strokeLinecap="round" />
      <path d="M84 196 L84 292" stroke="white" strokeWidth="3" strokeLinecap="round" opacity="0.8" />
    </svg>
  );
}

/** A clinic front with a paw sign — for the "register a center" banner. */
export function ClinicIllustration({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 220 170" className={className} aria-hidden focusable="false">
      <path d="M8 150 C 60 140, 150 160, 212 146 L 212 170 L 8 170 Z" fill={C.brand100} />
      <rect x="42" y="56" width="136" height="96" rx="10" fill="white" stroke={C.brand200} strokeWidth="2.5" />
      <path d="M32 62 L 110 20 L 188 62" fill="none" stroke={C.brand600} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="92" y="104" width="36" height="48" rx="6" fill={C.brand600} />
      <rect x="56" y="78" width="26" height="22" rx="5" fill={C.brand50} stroke={C.brand200} strokeWidth="2" />
      <rect x="138" y="78" width="26" height="22" rx="5" fill={C.brand50} stroke={C.brand200} strokeWidth="2" />
      <g transform="translate(110 76)" fill={C.amber500}>
        <ellipse cx="0" cy="6" rx="8" ry="7" />
        <circle cx="-9" cy="-4" r="3.6" />
        <circle cx="-3" cy="-9" r="3.6" />
        <circle cx="4" cy="-9" r="3.6" />
        <circle cx="10" cy="-4" r="3.6" />
      </g>
    </svg>
  );
}

/** A clipboard with a rising measurement line — for the clinician banner. */
export function ClipboardIllustration({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 170" className={className} aria-hidden focusable="false">
      <circle cx="104" cy="92" r="70" fill={C.amber100} opacity="0.7" />
      <rect x="52" y="26" width="104" height="132" rx="12" fill="white" stroke={C.brand200} strokeWidth="2.5" />
      <rect x="80" y="18" width="48" height="18" rx="7" fill={C.brand600} />
      <path d="M68 128 L 92 108 L 112 116 L 140 78" fill="none" stroke={C.brand600} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="140" cy="78" r="6" fill={C.amber500} />
      {[56, 70].map((y) => (
        <rect key={y} x="68" y={y} width={y === 56 ? 64 : 44} height="6" rx="3" fill={C.brand100} />
      ))}
    </svg>
  );
}

/** A referral: the surgery file with an X-ray travels along a dashed path to the rehab clinic. */
export function ReferralIllustration({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 320 170" className={className} aria-hidden focusable="false">
      <circle cx="160" cy="90" r="74" fill="var(--color-info-50)" />
      {/* the file with a radiograph */}
      <g transform="rotate(-6 92 92)">
        <rect x="46" y="38" width="92" height="112" rx="11" fill="white" stroke="var(--color-info)" strokeOpacity="0.35" strokeWidth="2.5" />
        <rect x="58" y="52" width="68" height="50" rx="6" fill="var(--color-navy-900)" />
        <path d="M78 94 C 80 78, 84 70, 88 60 M 104 94 C 102 80, 98 70, 96 60 M 86 74 h 12" fill="none" stroke="white" strokeOpacity="0.85" strokeWidth="3.5" strokeLinecap="round" />
        <rect x="58" y="112" width="56" height="6" rx="3" fill={C.brand100} />
        <rect x="58" y="126" width="38" height="6" rx="3" fill={C.brand100} />
      </g>
      {/* the path */}
      <path d="M146 84 C 176 52, 206 52, 226 72" fill="none" stroke="var(--color-info)" strokeWidth="3" strokeDasharray="2 9" strokeLinecap="round" />
      <path d="M220 62 l 9 11 l -13 3" fill="none" stroke="var(--color-info)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      {/* the rehab clinic */}
      <rect x="216" y="86" width="72" height="62" rx="10" fill="white" stroke={C.brand200} strokeWidth="2.5" />
      <path d="M210 90 L 252 62 L 294 90" fill="none" stroke={C.brand600} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M252 104 v 22 M 241 115 h 22" stroke={C.brand600} strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}

/** Paw-print trail for empty states. */
export function PawTrailIllustration({ className = "" }: { className?: string }) {
  const paw = (x: number, y: number, r: number, o: number) => (
    <g key={`${x}-${y}`} transform={`translate(${x} ${y}) rotate(${r})`} fill={C.brand200} opacity={o}>
      <ellipse cx="0" cy="5" rx="7" ry="6" />
      <circle cx="-8" cy="-4" r="3" />
      <circle cx="-3" cy="-8.5" r="3" />
      <circle cx="3" cy="-8.5" r="3" />
      <circle cx="8" cy="-4" r="3" />
    </g>
  );
  return (
    <svg viewBox="0 0 220 70" className={className} aria-hidden focusable="false">
      {paw(30, 48, -70, 0.35)}
      {paw(70, 26, -60, 0.5)}
      {paw(112, 46, -75, 0.65)}
      {paw(152, 24, -62, 0.8)}
      {paw(192, 42, -72, 1)}
    </svg>
  );
}

/** Thin wave band used along the bottom edge of banners. */
export function WaveBand({ className = "", tone = "light" }: { className?: string; tone?: "light" | "dark" }) {
  const stroke = tone === "dark" ? "rgb(255 255 255 / 0.22)" : C.brand200;
  return (
    <svg viewBox="0 0 1200 60" preserveAspectRatio="none" className={className} aria-hidden focusable="false">
      <path className="wave-drift-slow" d="M-40 34 C 120 14, 260 54, 420 34 S 720 14, 880 34 S 1120 54, 1260 30" fill="none" stroke={stroke} strokeWidth="2" />
      <path className="wave-drift" d="M-40 46 C 140 30, 300 62, 460 44 S 760 28, 920 46 S 1140 60, 1260 42" fill="none" stroke={stroke} strokeWidth="1.5" opacity="0.7" />
    </svg>
  );
}

/** Brand mark «پت فیزیو»: a paw print inside a green rounded square (package brand-mark). */
export function BrandMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden focusable="false">
      <defs>
        <linearGradient id="brand-mark-fill" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#34c99a" />
          <stop offset="1" stopColor="#11805c" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="10" fill="url(#brand-mark-fill)" />
      <g fill="white">
        <ellipse cx="16" cy="20.2" rx="5.4" ry="4.6" />
        <ellipse cx="9.4" cy="14.4" rx="2.1" ry="2.6" />
        <ellipse cx="13.5" cy="10.2" rx="2.1" ry="2.7" />
        <ellipse cx="18.5" cy="10.2" rx="2.1" ry="2.7" />
        <ellipse cx="22.6" cy="14.4" rx="2.1" ry="2.6" />
      </g>
    </svg>
  );
}

/**
 * Landing hero «پت فیزیو»: a golden retriever doing core work on a physio peanut ball,
 * with a harness the therapist holds. Shaded in three tones, one light from the top right.
 */
export function BalanceBallDogIllustration({ className = "" }: { className?: string }) {
  const fur = "#e7a54f";
  const furShade = "#c98634";
  const furLight = "#f5c785";
  return (
    <svg viewBox="0 0 560 470" className={className} aria-hidden focusable="false">
      <defs>
        <linearGradient id="hero-ball" x1="150" y1="250" x2="420" y2="420" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#3fd0a2" />
          <stop offset="0.55" stopColor="#17a779" />
          <stop offset="1" stopColor="#0e6c4e" />
        </linearGradient>
        <radialGradient id="hero-glow" cx="0.5" cy="0.45" r="0.55">
          <stop offset="0" stopColor="var(--color-brand-100)" />
          <stop offset="1" stopColor="var(--color-brand-50)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="hero-mat" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#dbe9f4" />
          <stop offset="1" stopColor="#c9dcec" />
        </linearGradient>
      </defs>

      {/* Room: soft glow, a clinic window, and the exercise mat */}
      <circle cx="285" cy="220" r="205" fill="url(#hero-glow)" />
      <g opacity="0.55">
        <rect x="88" y="58" width="112" height="132" rx="14" fill="white" />
        <path d="M144 58v132M88 124h112" stroke="var(--color-line)" strokeWidth="3" />
      </g>
      <ellipse cx="284" cy="414" rx="236" ry="30" fill="url(#hero-mat)" />
      <ellipse cx="282" cy="414" rx="150" ry="13" fill="var(--color-navy-900)" opacity="0.12" />

      {/* Recovery curve behind the dog */}
      <path
        className="draw-line"
        style={{ ["--len" as string]: 560 }}
        d="M40 116 C 104 120, 150 92, 214 88 S 330 58, 394 52 S 474 32, 510 24"
        fill="none"
        stroke={C.amber500}
        strokeWidth="3.5"
        strokeLinecap="round"
        opacity="0.9"
      />
      {[
        [40, 116],
        [214, 88],
        [510, 24],
      ].map(([x, y], i) => (
        <circle key={i} className="reveal" style={{ ["--i" as string]: i + 3 }} cx={x} cy={y} r="6.5" fill="white" stroke={C.amber500} strokeWidth="3" />
      ))}

      {/* Peanut ball: two lobes, a waist, one light source */}
      <g>
        <circle cx="222" cy="328" r="84" fill="url(#hero-ball)" />
        <circle cx="346" cy="328" r="84" fill="url(#hero-ball)" />
        <rect x="222" y="268" width="124" height="120" fill="url(#hero-ball)" />
        <path d="M284 252 C 270 300, 270 356, 284 404" fill="none" stroke="#0e6c4e" strokeOpacity="0.2" strokeWidth="2.5" />
        <path d="M160 300 A 70 70 0 0 1 214 252" fill="none" stroke="white" strokeOpacity="0.45" strokeWidth="11" strokeLinecap="round" />
        <path d="M296 266 A 70 70 0 0 1 336 250" fill="none" stroke="white" strokeOpacity="0.3" strokeWidth="9" strokeLinecap="round" />
      </g>

      {/* Dog: golden retriever, side view, facing right */}
      <g>
        {/* tail */}
        <path d="M196 206 C 170 200, 150 178, 146 150" fill="none" stroke={furShade} strokeWidth="15" strokeLinecap="round" />
        <path d="M150 166 C 146 158, 145 150, 147 142" fill="none" stroke={furLight} strokeWidth="6" strokeLinecap="round" opacity="0.7" />
        {/* far legs (shade) */}
        <path d="M232 224 L 226 262" stroke={furShade} strokeWidth="15" strokeLinecap="round" />
        <path d="M352 226 L 356 260" stroke={furShade} strokeWidth="15" strokeLinecap="round" />
        {/* body */}
        <path d="M194 206 C 192 178, 222 164, 262 164 L 332 162 C 360 161, 380 172, 388 190 C 394 206, 388 226, 372 236 C 354 246, 324 246, 296 244 L 244 244 C 214 244, 196 232, 194 206 Z" fill={fur} />
        {/* hind thigh and chest volume */}
        <ellipse cx="226" cy="214" rx="34" ry="28" fill={furShade} opacity="0.55" />
        <path d="M362 178 C 384 190, 388 214, 374 232 C 366 222, 362 204, 362 178 Z" fill={furLight} opacity="0.6" />
        {/* belly light */}
        <path d="M250 238 C 280 246, 320 246, 348 238" fill="none" stroke={furLight} strokeWidth="6" strokeLinecap="round" opacity="0.7" />
        {/* near legs */}
        <path d="M214 228 C 210 244, 208 256, 210 268" stroke={fur} strokeWidth="17" strokeLinecap="round" fill="none" />
        <path d="M368 228 C 372 244, 374 256, 372 266" stroke={fur} strokeWidth="17" strokeLinecap="round" fill="none" />
        <ellipse cx="212" cy="270" rx="12" ry="6" fill={furShade} />
        <ellipse cx="372" cy="268" rx="12" ry="6" fill={furShade} />
        {/* neck */}
        <path d="M350 176 C 360 156, 374 144, 392 140 L 410 172 C 396 182, 378 192, 364 198 Z" fill={fur} />
        {/* head */}
        <path d="M382 146 C 382 122, 402 108, 422 110 C 440 112, 450 124, 456 136 L 482 144 C 492 147, 492 160, 482 164 L 456 170 C 446 180, 432 184, 416 182 C 396 180, 382 166, 382 146 Z" fill={fur} />
        <path d="M456 140 L 482 146 C 488 148, 488 158, 482 161 L 456 166 Z" fill={furLight} opacity="0.75" />
        <circle cx="484" cy="151" r="5.5" fill={C.ink} />
        <circle cx="432" cy="133" r="4" fill={C.ink} />
        <circle cx="433.5" cy="131.5" r="1.2" fill="white" />
        <path d="M460 168 C 466 172, 474 172, 480 168" fill="none" stroke={furShade} strokeWidth="2.5" strokeLinecap="round" />
        {/* ear */}
        <path d="M402 120 C 388 124, 384 146, 390 168 C 402 166, 412 150, 412 132 Z" fill={furShade} />
        {/* harness: chest band, back strap and the therapist's handle */}
        <path d="M338 166 C 346 196, 346 222, 338 244" fill="none" stroke="var(--color-navy-900)" strokeWidth="10" strokeLinecap="round" />
        <path d="M262 166 C 270 196, 270 222, 262 244" fill="none" stroke="var(--color-navy-900)" strokeWidth="8" strokeLinecap="round" />
        <path d="M262 168 L 338 166" stroke="var(--color-navy-900)" strokeWidth="8" strokeLinecap="round" />
        <path d="M284 166 C 284 140, 316 140, 316 166" fill="none" stroke="var(--color-navy-800)" strokeWidth="6" strokeLinecap="round" />
        <circle cx="338" cy="205" r="4" fill={C.amber400} />
      </g>

      {/* Small accents */}
      <path d="M470 236 v18 M461 245 h18" stroke={C.brand500} strokeWidth="3" strokeLinecap="round" />
      <path d="M98 262 v12 M92 268 h12" stroke={C.brand200} strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

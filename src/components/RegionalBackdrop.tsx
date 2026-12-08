import React, { useEffect, useState } from 'react';
import type { ThemeMode, UzbekistanRegionId } from '../types/messenger.ts';
import { getRegionSpec, preloadRegionAsset } from '../data/regions.ts';

interface RegionalBackdropProps {
  region?: UzbekistanRegionId | null;
  theme: ThemeMode;
  variant: 'canvas' | 'sidebar' | 'preview' | 'hero';
  className?: string;
}

const RegionalIllustrationSvg: React.FC<{
  regionId: UzbekistanRegionId;
  theme: ThemeMode;
}> = ({ regionId, theme }) => {
  const strokeMain = theme === 'dark' ? '#8CA4FF' : '#5578FF';
  const strokeSec = theme === 'dark' ? '#C0A4FF' : '#9B79F7';
  const fillFar = theme === 'dark' ? 'rgba(91, 92, 230, 0.22)' : 'rgba(85, 120, 255, 0.14)';
  const fillNear = theme === 'dark' ? 'rgba(124, 58, 237, 0.26)' : 'rgba(155, 121, 247, 0.18)';

  if (regionId === 'andijon') {
    // Bobur bog'i pavilion dome, arched terraces & cypress hills
    return (
      <svg viewBox="0 0 800 450" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
        <defs>
          <linearGradient id="andijon-sky" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={strokeMain} stopOpacity="0.24" />
            <stop offset="100%" stopColor={strokeSec} stopOpacity="0.18" />
          </linearGradient>
        </defs>
        <rect width="800" height="450" fill="url(#andijon-sky)" />
        <path d="M0 320 Q180 230 390 290 T800 265 L800 450 L0 450 Z" fill={fillFar} />
        <path d="M0 375 Q240 315 470 355 T800 340 L800 450 L0 450 Z" fill={fillNear} />
        {/* Bobur memorial hill pavilion */}
        <path
          d="M320 330 L320 260 Q400 185 480 260 L480 330 M355 330 L355 275 Q400 235 445 275 L445 330 M265 345 L535 345 M285 370 L515 370"
          fill="none"
          stroke={strokeMain}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M400 186 L400 162 M130 355 Q138 295 146 355 M165 358 Q174 305 183 358 M625 350 Q634 285 643 350 M662 354 Q670 302 678 354"
          fill="none"
          stroke={strokeSec}
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (regionId === 'jizzax') {
    // Zomin alpine pine peaks & observatory contour ridge
    return (
      <svg viewBox="0 0 800 450" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
        <path d="M0 330 L160 190 L290 275 L455 130 L615 260 L740 185 L800 235 L800 450 L0 450 Z" fill={fillFar} />
        <path
          d="M0 330 L160 190 L290 275 L455 130 L615 260 L740 185 L800 235"
          fill="none"
          stroke={strokeMain}
          strokeWidth="2.4"
        />
        <path d="M0 390 L130 295 L260 360 L410 270 L565 350 L710 285 L800 335 L800 450 L0 450 Z" fill={fillNear} />
        <path
          d="M90 395 L105 340 L120 395 M135 400 L150 355 L165 400 M650 390 L666 330 L682 390 M455 130 L455 104 A14 14 0 0 1 478 118"
          fill="none"
          stroke={strokeSec}
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (regionId === 'namangan') {
    // Axsikent citadel arches & Namangan blooming gardens
    return (
      <svg viewBox="0 0 800 450" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
        <path d="M0 340 Q210 295 430 335 T800 315 L800 450 L0 450 Z" fill={fillFar} />
        <path
          d="M190 340 L190 245 L235 245 L235 215 L295 215 L295 245 L340 245 L340 340 M248 340 L248 282 A22 22 0 0 1 282 282 L282 340"
          fill={fillNear}
          stroke={strokeMain}
          strokeWidth="2.2"
        />
        <path
          d="M360 340 L360 235 L435 205 L510 235 L510 340 M410 340 L410 278 Q435 245 460 278 L460 340"
          fill="none"
          stroke={strokeSec}
          strokeWidth="2.3"
        />
        <path d="M60 395 Q280 350 470 395 T800 385" fill="none" stroke={strokeMain} strokeWidth="2" strokeDasharray="6 6" />
      </svg>
    );
  }

  if (regionId === 'navoiy') {
    // Sarmishsoy gorge cliff strata & ancient petroglyph arcs
    return (
      <svg viewBox="0 0 800 450" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
        <path d="M0 190 L180 235 L285 335 L0 450 Z" fill={fillFar} />
        <path d="M800 170 L600 225 L490 340 L800 450 Z" fill={fillFar} />
        <path d="M0 365 Q230 320 400 345 T800 355 L800 450 L0 450 Z" fill={fillNear} />
        <path
          d="M0 190 L180 235 L285 335 M800 170 L600 225 L490 340 M250 310 Q400 250 550 310"
          fill="none"
          stroke={strokeMain}
          strokeWidth="2.3"
        />
        <circle cx="400" cy="195" r="42" fill="none" stroke={strokeSec} strokeWidth="1.8" strokeDasharray="5 5" />
        <path d="M375 205 Q400 170 425 205" fill="none" stroke={strokeSec} strokeWidth="2.2" />
      </svg>
    );
  }

  if (regionId === 'sirdaryo') {
    // Wide Sirdaryo river curves & illuminated bridge spans
    return (
      <svg viewBox="0 0 800 450" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
        <path d="M0 295 Q220 265 420 290 T800 275 L800 450 L0 450 Z" fill={fillFar} />
        <path
          d="M110 292 Q255 205 400 292 Q545 205 690 292"
          fill="none"
          stroke={strokeMain}
          strokeWidth="2.5"
        />
        <path
          d="M40 292 L760 292 M255 238 L255 292 M400 218 L400 292 M545 238 L545 292"
          fill="none"
          stroke={strokeSec}
          strokeWidth="1.9"
        />
        <path
          d="M0 355 Q230 325 440 365 T800 348 M0 398 Q260 365 510 402 T800 385"
          fill="none"
          stroke={strokeMain}
          strokeWidth="2.2"
          opacity="0.75"
        />
      </svg>
    );
  }

  if (regionId === 'surxondaryo') {
    // Fayoztepa ancient stupa dome & Baysun terraced dunes
    return (
      <svg viewBox="0 0 800 450" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
        <path d="M0 340 Q210 280 430 325 T800 295 L800 450 L0 450 Z" fill={fillFar} />
        <path d="M0 385 Q280 345 530 380 T800 365 L800 450 L0 450 Z" fill={fillNear} />
        {/* Fayoztepa dome & courtyard arches */}
        <path
          d="M335 335 L335 280 Q400 205 465 280 L465 335 M305 335 L495 335 M382 220 L382 185 L418 185 L418 220"
          fill="none"
          stroke={strokeMain}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M175 348 L175 295 Q215 268 255 295 L255 348 M545 348 L545 295 Q585 268 625 295 L625 348"
          fill="none"
          stroke={strokeSec}
          strokeWidth="2"
        />
      </svg>
    );
  }

  // Standard or image-load fallback subtle neon geometric horizon
  return (
    <svg viewBox="0 0 800 450" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
      <path d="M0 320 Q200 250 400 310 T800 275 L800 450 L0 450 Z" fill={fillFar} />
      <path d="M0 370 Q240 310 470 365 T800 345 L800 450 L0 450 Z" fill={fillNear} />
      <path
        d="M0 320 Q200 250 400 310 T800 275"
        fill="none"
        stroke={strokeMain}
        strokeWidth="2"
        opacity="0.7"
      />
      <path
        d="M0 370 Q240 310 470 365 T800 345"
        fill="none"
        stroke={strokeSec}
        strokeWidth="1.8"
        opacity="0.65"
      />
    </svg>
  );
};

export const RegionalBackdrop: React.FC<RegionalBackdropProps> = ({
  region,
  theme,
  variant,
  className = '',
}) => {
  const spec = getRegionSpec(region);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
    preloadRegionAsset(region);
  }, [region]);

  const showPhoto = spec.kind === 'image' && Boolean(spec.imageUrl) && !imgFailed;

  const baseGradient =
    theme === 'dark' ? `bg-gradient-to-br ${spec.darkTint}` : `bg-gradient-to-br ${spec.lightTint}`;

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none overflow-hidden ${baseGradient} ${className}`}
    >
      {showPhoto ? (
        <img
          src={spec.imageUrl}
          alt={spec.landmark}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={`w-full h-full object-cover object-center transition-opacity duration-500 ${
            variant === 'canvas'
              ? theme === 'dark'
                ? 'opacity-25 scale-[1.02]'
                : 'opacity-[0.14] saturate-[1.08] scale-[1.02]'
              : variant === 'sidebar'
                ? theme === 'dark'
                  ? 'opacity-80'
                  : 'opacity-85'
                : 'opacity-100'
          }`}
        />
      ) : (
        <div
          className={`w-full h-full transition-opacity duration-500 ${
            variant === 'canvas'
              ? theme === 'dark'
                ? 'opacity-70'
                : 'opacity-85'
              : 'opacity-100'
          }`}
        >
          <RegionalIllustrationSvg regionId={spec.id} theme={theme} />
        </div>
      )}

      {/* Theme-adaptive readability overlay scrim + subtle neon aura */}
      {variant === 'canvas' && (
        <>
          <div
            className="absolute inset-0"
            style={{
              background:
                theme === 'dark'
                  ? 'radial-gradient(ellipse at 18% 8%, rgba(91, 92, 230, 0.16), transparent 55%), linear-gradient(180deg, rgba(10, 10, 30, 0.68) 0%, rgba(10, 10, 30, 0.80) 100%)'
                  : 'radial-gradient(ellipse at 18% 8%, rgba(85, 120, 255, 0.10), transparent 55%), radial-gradient(ellipse at 85% 92%, rgba(155, 121, 247, 0.10), transparent 55%), linear-gradient(180deg, rgba(255, 255, 255, 0.82) 0%, rgba(255, 255, 255, 0.88) 100%)',
            }}
          />
        </>
      )}

      {variant === 'sidebar' && (
        <div
          className="absolute inset-0"
          style={{
            background:
              theme === 'dark'
                ? 'linear-gradient(180deg, #0e0e26 0%, rgba(14, 14, 38, 0.35) 52%, #0e0e26 100%)'
                : 'linear-gradient(180deg, #ECEFF7 0%, rgba(236, 239, 247, 0.30) 52%, #ECEFF7 100%)',
          }}
        />
      )}

      {variant === 'hero' && (
        <div
          className="absolute inset-0"
          style={{
            background:
              theme === 'dark'
                ? 'linear-gradient(180deg, rgba(14, 12, 41, 0.25) 0%, rgba(9, 9, 26, 0.90) 100%)'
                : 'linear-gradient(180deg, rgba(32, 38, 58, 0.18) 0%, rgba(32, 38, 58, 0.78) 100%)',
          }}
        />
      )}

      {variant === 'preview' && (
        <div
          className="absolute inset-0"
          style={{
            background:
              theme === 'dark'
                ? 'linear-gradient(180deg, transparent 25%, rgba(9, 9, 26, 0.82) 100%)'
                : 'linear-gradient(180deg, transparent 30%, rgba(32, 38, 58, 0.72) 100%)',
          }}
        />
      )}
    </div>
  );
};

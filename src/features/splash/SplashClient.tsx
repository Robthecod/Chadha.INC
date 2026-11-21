import { useCallback, useEffect, useRef, useState } from "react";
import "./splash.css";

/** Last keyframe ends at 3.5s, then the overlay fades out. */
const ANIMATION_MS = 3500;
const FADE_MS = 700;

function replayAnimation(root: HTMLElement) {
  const logo = root.querySelector<SVGElement>("#splash-logo");
  if (!logo) return;

  const clone = logo.cloneNode(true) as SVGElement;
  logo.replaceWith(clone);
}

/**
 * Renders the HERO logo reveal over the app.
 *
 * This component is mounted above `<Routes>`, so in-app navigation never
 * remounts it: the reveal plays exactly once per page load (including a
 * reload) and never again while the user moves between ERP screens.
 */
export function HeroSplash({ onReady }: { onReady: () => void }) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [isVisible, setIsVisible] = useState(true);
  const [mounted, setMounted] = useState(true);
  const readyRef = useRef(false);

  const markReady = useCallback(() => {
    if (readyRef.current) return;
    readyRef.current = true;
    onReady();
  }, [onReady]);

  useEffect(() => {
    const fade = window.setTimeout(() => setIsVisible(false), ANIMATION_MS);
    const done = window.setTimeout(() => {
      setMounted(false);
      markReady();
    }, ANIMATION_MS + FADE_MS);

    return () => {
      window.clearTimeout(fade);
      window.clearTimeout(done);
    };
  }, [markReady]);

  useEffect(() => {
    document.body.style.overflow = isVisible ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [isVisible]);

  if (!mounted) return null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#fff",
        opacity: isVisible ? 1 : 0,
        transition: `opacity ${FADE_MS}ms ease-out`,
        pointerEvents: isVisible ? "auto" : "none",
        zIndex: 9999,
      }}
      aria-hidden={!isVisible}
    >
      <div
        ref={stageRef}
        className="hero-splash-stage"
        aria-label="HERO Auto Spare Parts animated logo reveal"
      >
        <svg id="splash-logo" viewBox="0 0 1440 1024" role="img" aria-labelledby="splash-title">
          <title id="splash-title">HERO Auto Spare Parts</title>
          <desc>
            A red HERO wordmark and AUTO SPARE PARTS tagline inside a yellow diamond with a red
            outline.
          </desc>
          <defs>
            <clipPath id="splash-diamondClip">
              <polygon points="720,18 1395,512 720,1006 45,512" />
            </clipPath>
            <linearGradient id="splash-shine" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="#fff" stopOpacity="0" />
              <stop offset=".48" stopColor="#fff" stopOpacity=".05" />
              <stop offset=".53" stopColor="#fff" stopOpacity=".95" />
              <stop offset=".58" stopColor="#fff" stopOpacity=".12" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
          </defs>
          <polygon className="diamond-fill" points="720,18 1395,512 720,1006 45,512" />
          <polygon className="diamond-line" points="720,18 1395,512 720,1006 45,512" />
          <g className="hero-word" textAnchor="middle">
            <text
              x="720"
              y="590"
              fontFamily="Georgia, 'Times New Roman', serif"
              fontSize="292"
              fontWeight="900"
              letterSpacing="-13"
            >
              HERO
            </text>
            <text
              x="1080"
              y="375"
              fontFamily="Georgia, 'Times New Roman', serif"
              fontSize="42"
              fontWeight="700"
            >
              ®
            </text>
          </g>
          <text
            className="tagline"
            x="720"
            y="662"
            textAnchor="middle"
            fontFamily="Georgia, 'Times New Roman', serif"
            fontSize="52"
            fontWeight="700"
            letterSpacing="2"
          >
            AUTO SPARE PARTS
          </text>
          <g clipPath="url(#splash-diamondClip)">
            <rect
              className="sweep"
              x="-500"
              y="0"
              width="430"
              height="1024"
              fill="url(#splash-shine)"
              transform="skewX(-18)"
            />
          </g>
          <polygon
            className="final-glint"
            points="720,18 1395,512 720,1006 45,512"
            fill="none"
            stroke="#fff"
            strokeWidth="3"
            opacity="0"
          />
        </svg>

        <button
          type="button"
          className="hero-splash-cta"
          aria-label="Replay the logo animation"
          onClick={() => {
            if (stageRef.current) replayAnimation(stageRef.current);
          }}
        >
          Replay animation
        </button>
      </div>
    </div>
  );
}

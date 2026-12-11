import { useEffect, useLayoutEffect, useRef, useState } from "react";

export type FontSizeMode = "auto" | "small" | "medium" | "large";

export const FONT_SIZE_MODES: { value: FontSizeMode; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "small", label: "Small" },
  { value: "medium", label: "Medium" },
  { value: "large", label: "Large" },
];

interface Props {
  gurmukhi: string;
  translation: string;
  englishTranslation?: string;
  showEnglish: boolean;
  sizeMode: FontSizeMode;
}

// Translation size relative to the Gurbani size
const TRANSLATION_RATIO = 0.5;
const MIN_TRANSLATION_SIZE = 14;
const LINE_HEIGHT = 1.4;
// Gap between Gurbani and Punjabi translation
const TRANSLATION_MARGIN_TOP = 31;
// Gap between Punjabi and English translation
const ENGLISH_MARGIN_TOP = 20;
// English size relative to the Punjabi translation size
const ENGLISH_RATIO = 0.75;
const MIN_ENGLISH_SIZE = 13;

// Multipliers of the base size; auto = medium, shrunk when the pankti doesn't fit
const SIZE_SCALE: Record<Exclude<FontSizeMode, "auto">, number> = {
  small: 1,
  medium: 1.175,
  large: 1.7,
};

const translationStyle = {
  // Noto Serif Gurmukhi Regular (bundled as "Listen Punjabi" in listen.css), like gurbani.singhecloud.com
  fontFamily: "GurbaniWebThick, 'Listen Punjabi', serif",
  fontWeight: 400,
  lineHeight: LINE_HEIGHT,
  letterSpacing: "-0.4px",
};

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

const englishStyle = {
  fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif",
  fontWeight: 400,
  lineHeight: 1.45,
};

const translationSizeFor = (gurbaniSize: number) =>
  Math.max(MIN_TRANSLATION_SIZE, Math.round(gurbaniSize * TRANSLATION_RATIO));

const englishSizeFor = (gurbaniSize: number) =>
  Math.max(MIN_ENGLISH_SIZE, Math.round(translationSizeFor(gurbaniSize) * ENGLISH_RATIO));

// Gurmukhi as displayed: trailing vishraam marks are removed
const displayGurmukhi = (gurmukhi: string) =>
  gurmukhi
    .split(" ")
    .map(word => word.replace(/[;,.]$/, ""))
    .join(" ");

function useViewport() {
  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight });

  useEffect(() => {
    const onResize = () => setViewport({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  return viewport;
}

/**
 * Base (small) Gurbani size for the screen, e.g. ~29px on a phone,
 * ~53px on a 1366x768 laptop, ~66px on 1920x1080, capped at 96px.
 */
function baseGurbaniSize(vw: number, vh: number) {
  // Use height too, so short/landscape screens don't get oversized text
  const width = Math.min(vw, vh * 1.8);
  return clamp(20 + width * 0.024, 22, 96);
}

function fixedGurbaniSize(mode: Exclude<FontSizeMode, "auto">, vw: number, vh: number) {
  return Math.round(baseGurbaniSize(vw, vh) * SIZE_SCALE[mode]);
}

/**
 * Largest Gurbani size where Gurbani stays within 2 lines and Gurbani + translation
 * fit in the available height.
 */
function autoGurbaniSize(
  gurmukhi: string,
  translation: string,
  english: string,
  width: number,
  vw: number,
  vh: number,
) {
  // Leave room for the settings button and the bottom dock
  const maxHeight = Math.max(150, vh - (vw < 640 ? 260 : 220));
  const minSize = 16;
  const maxSize = Math.max(minSize, fixedGurbaniSize("medium", vw, vh));

  const box = document.createElement("div");
  Object.assign(box.style, {
    position: "fixed",
    visibility: "hidden",
    pointerEvents: "none",
    left: "-10000px",
    top: "0",
    width: `${width}px`,
  });

  const gurbaniEl = document.createElement("p");
  gurbaniEl.className = "font-gurbani";
  Object.assign(gurbaniEl.style, { margin: "0", lineHeight: String(LINE_HEIGHT) });
  gurbaniEl.textContent = displayGurmukhi(gurmukhi);

  const translationEl = document.createElement("p");
  translationEl.lang = "pa";
  Object.assign(translationEl.style, {
    ...translationStyle,
    lineHeight: String(LINE_HEIGHT),
    fontWeight: "400",
    margin: `${TRANSLATION_MARGIN_TOP}px 0 0`,
  });
  translationEl.textContent = translation;

  const englishEl = document.createElement("p");
  Object.assign(englishEl.style, {
    ...englishStyle,
    fontWeight: "400",
    lineHeight: String(englishStyle.lineHeight),
    margin: `${ENGLISH_MARGIN_TOP}px 0 0`,
  });
  englishEl.textContent = english;

  box.append(gurbaniEl, translationEl);
  if (english) box.append(englishEl);
  document.body.appendChild(box);

  const fits = (size: number) => {
    gurbaniEl.style.fontSize = `${size}px`;
    translationEl.style.fontSize = `${translationSizeFor(size)}px`;
    englishEl.style.fontSize = `${englishSizeFor(size)}px`;
    const gurbaniFitsTwoLines = gurbaniEl.offsetHeight <= size * LINE_HEIGHT * 2 + 1;
    return gurbaniFitsTwoLines && box.offsetHeight <= maxHeight;
  };

  // Binary search the largest size that fits
  let lo = minSize;
  let hi = maxSize;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (fits(mid)) lo = mid;
    else hi = mid - 1;
  }

  document.body.removeChild(box);
  return lo;
}

export default function GurbaniDisplay({ gurmukhi, translation, englishTranslation, showEnglish, sizeMode }: Props) {
  const english = showEnglish ? (englishTranslation ?? "") : "";
  const containerRef = useRef<HTMLDivElement>(null);
  const { width: vw, height: vh } = useViewport();
  const [layout, setLayout] = useState<{ gurbaniSize: number; shouldSplit: boolean } | null>(null);

  // Pre-calculate BEFORE paint
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const containerWidth = container.offsetWidth;

    const gurbaniSize =
      sizeMode === "auto"
        ? autoGurbaniSize(gurmukhi, translation, english, containerWidth, vw, vh)
        : fixedGurbaniSize(sizeMode, vw, vh);

    // Split at the first full vishraam when the pankti doesn't fit on one line
    const measurer = document.createElement("span");
    measurer.style.position = "absolute";
    measurer.style.visibility = "hidden";
    measurer.style.whiteSpace = "nowrap";
    measurer.style.fontSize = `${gurbaniSize}px`;
    measurer.className = "font-gurbani";
    measurer.textContent = displayGurmukhi(gurmukhi);

    document.body.appendChild(measurer);
    const textWidth = measurer.offsetWidth;
    document.body.removeChild(measurer);

    setLayout({ gurbaniSize, shouldSplit: textWidth > containerWidth });
  }, [gurmukhi, translation, english, sizeMode, vw, vh]);

  const renderGurbani = (shouldSplit: boolean) => {
    let splitDone = false;

    return gurmukhi.split(" ").map((word, index) => {
      let color = "#1e1e1e";
      let cleanWord = word;
      let isFullVishraam = false;

      if (word.endsWith(";")) {
        color = "#b3261e";
        cleanWord = word.slice(0, -1);
        isFullVishraam = true;
      } else if (word.endsWith(",") || word.endsWith(".")) {
        color = "#1755a6";
        cleanWord = word.slice(0, -1);
      }

      const insertBreak = shouldSplit && isFullVishraam && !splitDone;

      if (insertBreak) splitDone = true;

      return (
        <span key={index}>
          <span style={{ color }}>{cleanWord}</span>
          {insertBreak ? <br /> : " "}
        </span>
      );
    });
  };

  return (
    <div ref={containerRef} className="text-center flex-1 flex flex-col justify-center">
      {/* Render ONLY after sizes are calculated */}
      {layout && (
        <>
          <p
            className="font-gurbani"
            style={{
              fontSize: `${layout.gurbaniSize}px`,
              lineHeight: LINE_HEIGHT,
            }}
          >
            {renderGurbani(layout.shouldSplit)}
          </p>

          <p
            lang="pa"
            style={{
              ...translationStyle,
              fontSize: `${translationSizeFor(layout.gurbaniSize)}px`,
              color: "#333333",
              marginTop: `${TRANSLATION_MARGIN_TOP}px`,
            }}
          >
            {translation}
          </p>

          {english && (
            <p
              lang="en"
              style={{
                ...englishStyle,
                fontSize: `${englishSizeFor(layout.gurbaniSize)}px`,
                color: "#5e574d",
                marginTop: `${ENGLISH_MARGIN_TOP}px`,
              }}
            >
              {english}
            </p>
          )}
        </>
      )}
    </div>
  );
}

interface Props {
  readerId?: string;
  /** Focused first by the TV remote on the start screen */
  tvDefault?: boolean;
  readerName: string;
  ang: number;
  totalAngs?: number;
  /** Accent colour of the artwork, badge and progress (design options: #E8E2D4, #E8A33D, #4F7CFF) */
  accent?: string;
  onPlay: () => void;
}

const gurmukhiFont = { fontFamily: "'Noto Serif Gurmukhi', serif" };

/** 112 -> ੧੧੨ */
const toGurmukhiNumerals = (value: number) => String(value).replace(/\d/g, d => "੦੧੨੩੪੫੬੭੮੯"[Number(d)]);
const serifFont = { fontFamily: "'Cormorant Garamond', Georgia, serif" };

/** Sehaj Paath media tile shown on the listen page before listening starts (fonts are loaded by the page). */
export default function SehajPaathTile({ readerId, tvDefault, readerName, ang, totalAngs = 1430, accent = "#E8E2D4", onPlay }: Props) {
  const ACCENT = accent;
  const progress = Math.min(100, Math.max(0, (ang / totalAngs) * 100));

  return (
    <>
      {/* The whole tile is one button: click, tap, keyboard or TV remote OK plays it */}
      <div
        role="button"
        tabIndex={0}
        data-tv-nav
        data-reader={readerId}
        data-tv-default={tvDefault || undefined}
        aria-label={`Play Sehaj Paath by ${readerName} from Ang ${ang}`}
        onClick={onPlay}
        className="lp-tile group w-full cursor-pointer overflow-hidden rounded-[10px] bg-[#1B2650] text-[#F2EEE6] text-left transition-transform hover:-translate-y-1"
        style={{ fontFamily: "Inter, system-ui, sans-serif", boxShadow: "0 16px 40px rgba(27,38,80,0.3)" }}
      >
        {/* ARTWORK */}
        <div
          className="relative block w-full bg-[#22336B]"
          // Container units (cqw) size the artwork text by the tile's width, so it scales as one block
          style={{ aspectRatio: "440 / 272", containerType: "inline-size" }}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 440 272"
            preserveAspectRatio="xMidYMid slice"
            className="absolute inset-0 h-full w-full"
          >
            <circle cx="365" cy="289" r="52" fill={ACCENT} opacity="0.9" />
            <circle cx="365" cy="289" r="88" fill="none" stroke={ACCENT} strokeWidth="1.5" opacity="0.55" />
            <circle cx="365" cy="289" r="130" fill="none" stroke={ACCENT} strokeWidth="1.2" opacity="0.35" />
            <circle cx="365" cy="289" r="176" fill="none" stroke={ACCENT} strokeWidth="1" opacity="0.2" />
            <circle cx="365" cy="289" r="225" fill="none" stroke={ACCENT} strokeWidth="1" opacity="0.1" />
          </svg>

          <span
            className="absolute inset-y-0 flex flex-col items-start justify-center gap-0.5 text-left"
            style={{ left: "clamp(22px, 9cqw, 40px)", right: "clamp(16px, 6.5cqw, 28px)" }}
          >
            <span
              lang="pa"
              className="font-bold leading-[1.25] text-[#FFF8EC]"
              style={{ ...gurmukhiFont, fontSize: "clamp(26px, 10cqw, 44px)" }}
            >
              ਸਹਿਜ ਪਾਠ
            </span>
            <span
              lang="pa"
              style={{ ...gurmukhiFont, fontWeight: 500, fontSize: "clamp(14px, 4.5cqw, 20px)", lineHeight: 1.4, color: "#E8B45A" }}
            >
              ਸ੍ਰੀ ਗੁਰੂ ਗ੍ਰੰਥ ਸਾਹਿਬ ਜੀ
            </span>
            <span
              className="italic text-[#B9C4E6]"
              style={{
                ...serifFont,
                fontWeight: 600,
                fontSize: "clamp(20px, 8.5cqw, 36px)",
                lineHeight: 1.15,
                marginTop: "clamp(6px, 3cqw, 14px)",
              }}
            >
              {readerName}
            </span>
          </span>
        </div>

        {/* DETAILS */}
        <div className="flex flex-col gap-4 px-6 pt-5 pb-6">
          <div className="mb-2 flex items-center justify-between gap-3">
            <span
              aria-hidden="true"
              className="flex h-11 w-11 items-center justify-center rounded-full bg-[#E8B45A] transition-[transform,background-color] group-hover:scale-105 group-hover:bg-[#F0C470]"
            >
              <svg width="18" height="18" viewBox="0 0 24 24">
                <path d="M7 4.5v15l13-7.5z" fill="#1B2650" />
              </svg>
            </span>
            <span lang="pa" className="text-[16px] font-medium" style={{ ...gurmukhiFont, color: "#B8B2A7" }}>
              ਅੰਗ {toGurmukhiNumerals(ang)}
            </span>
          </div>

          <div
            className="h-1 rounded-sm bg-white/15"
            role="progressbar"
            aria-label="Sehaj Paath progress"
            aria-valuemin={0}
            aria-valuemax={totalAngs}
            aria-valuenow={ang}
          >
            <div className="h-1 rounded-sm" style={{ width: `${progress}%`, background: ACCENT }} />
          </div>

          <div className="flex flex-wrap gap-2 text-[13px] text-[#A7A39B]">
            <span>Shri Guru Granth Sahib Ji</span>
          </div>
        </div>
      </div>
    </>
  );
}

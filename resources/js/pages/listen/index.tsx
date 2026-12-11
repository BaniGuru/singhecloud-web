import "../../../css/gurbani.css";
import "../../../css/listen.css";
import { useEffect, useRef, useState } from "react";
import { Head, usePage } from "@inertiajs/react";
import GurbaniDisplay, { FONT_SIZE_MODES, type FontSizeMode } from "./GurbaniDisplay";
import SehajPaathTile from "./SehajPaathTile";
import {
  TV_NAV_CLASS,
  TV_NAV_SELECTOR,
  focusTv,
  focusTvDefault,
  isArrow,
  isTvDevice,
  moveTvFocus,
  tvKeyOf,
} from "@/hooks/use-tv-navigation";
import bg1 from "../../../images/sync-bg1.png";

interface Pankti {
  id: string;
  gurmukhi: string;
  translation: string;
  english_translation?: string | null;
  start_time: number;
  end_time: number;
  source_page: number;
}

// Fonts for the welcome tile and player (Bunny Fonts, as used by the rest of the app)
const FONTS_URL =
  "https://fonts.bunny.net/css?family=cormorant-garamond:500i,600i|inter:400,500,600,700|mukta-mahee:400,600,700|noto-serif-gurmukhi:500,700&display=swap";

interface Reader {
  id: string;
  name: string;
  last_ang: number;
}

// Total Angs of Sri Guru Granth Sahib Ji; audio may be available for fewer (last_ang from the API)
const TOTAL_ANGS = 1430;

/**
 * Index of the pankti to show at `time`: the last one that has started, or the next one once it has
 * ended, so the silence before the next pankti is used to show it early.
 */
const panktiIndexAt = (panktis: Pankti[], time: number) => {
  let lo = 0;
  let hi = panktis.length - 1;
  let index = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (panktis[mid].start_time <= time) {
      index = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (time >= panktis[index]?.end_time && index < panktis.length - 1) {
    index++;
  }
  return index;
};

/** Saved Ang of a reader (Bhai Sarwan Singh also reads the older "currentAng" key), within its audio. */
const savedAngFor = (reader: Reader | undefined) => {
  if (!reader) return 1;
  const stored =
    localStorage.getItem(`currentAng:${reader.id}`) ?? (reader.id === "sarwan" ? localStorage.getItem("currentAng") : null);
  const value = parseInt(stored || "1", 10);
  return Math.min(Math.max(Number.isFinite(value) ? value : 1, 1), reader.last_ang);
};

export default function ListenGurbani() {
  const { readers = [] } = usePage<{ readers: Reader[] }>().props;
  const storedReader = localStorage.getItem("listenReader");
  const savedReader = readers.find(r => r.id === storedReader) ?? readers[0];
  const savedAng = savedAngFor(savedReader);
  const storedSizeMode = localStorage.getItem("listenFontSize");
  const savedSizeMode: FontSizeMode = FONT_SIZE_MODES.some(m => m.value === storedSizeMode)
    ? (storedSizeMode as FontSizeMode)
    : "auto";
  const savedShowSettings = localStorage.getItem("showSettings") === "true";
  const savedShowEnglish = localStorage.getItem("listenShowEnglish") === "true";

  const [readerId, setReaderId] = useState(savedReader?.id ?? "sarwan");
  // Tile focused for the TV remote on the start screen: Bhai Sarwan Singh first, then the last one played
  const [homeTile, setHomeTile] = useState(readers.some(r => r.id === "sarwan") ? "sarwan" : readers[0]?.id);
  const [ang, setAng] = useState(savedAng);
  const [panktis, setPanktis] = useState<Pankti[]>([]);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false); // no audio for this Ang (yet)
  const [lastAng, setLastAng] = useState(savedReader?.last_ang ?? TOTAL_ANGS);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [inputAng, setInputAng] = useState(savedAng.toString());

  const [sizeMode, setSizeMode] = useState<FontSizeMode>(savedSizeMode);
  const [showSettings, setShowSettings] = useState(savedShowSettings);
  const [showEnglish, setShowEnglish] = useState(savedShowEnglish);

  const [uiVisible, setUiVisible] = useState(true); // controls both bottom bar & settings visibility
  const [started, setStarted] = useState(false); // themed display is shown once listening starts
  const startedRef = useRef(false);
  const playingRef = useRef(false);

  const audioRef = useRef<HTMLAudioElement>(null);
  const inactivityTimer = useRef<NodeJS.Timeout | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const settingsRef = useRef<HTMLDivElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);

  const toggleEnglish = () => {
    const next = !showEnglish;
    localStorage.setItem("listenShowEnglish", String(next));
    setShowEnglish(next);
    resetInactivity();
  };

  const updateSizeMode = (mode: FontSizeMode) => {
    localStorage.setItem("listenFontSize", mode);
    setSizeMode(mode);
    resetInactivity();
  };

  const resetInactivity = () => {
    setUiVisible(true);
    if (inactivityTimer.current) clearTimeout(inactivityTimer.current);
    inactivityTimer.current = setTimeout(() => {
      // Keep controls visible on the welcome screen and while paused; auto-hide only while playing
      if (!startedRef.current || !playingRef.current) return;
      setUiVisible(false);
      setShowSettings(false);
    }, 4000);
  };

  // Global inactivity tracking
  useEffect(() => {
    const handleMove = () => resetInactivity();
    document.addEventListener("mousemove", handleMove);
    document.addEventListener("touchstart", handleMove); // for mobile

    if (showSettings) panelRef.current?.addEventListener("mousemove", handleMove);

    resetInactivity();

    return () => {
      document.removeEventListener("mousemove", handleMove);
      document.removeEventListener("touchstart", handleMove);
      panelRef.current?.removeEventListener("mousemove", handleMove);
      if (inactivityTimer.current) clearTimeout(inactivityTimer.current);
    };
  }, [showSettings]);

  // Show the player while paused, auto-hide it again once playing
  useEffect(() => {
    playingRef.current = playing;
    if (playing) {
      resetInactivity();
    } else {
      if (inactivityTimer.current) clearTimeout(inactivityTimer.current);
      setUiVisible(true);
    }
  }, [playing]);

  // Keep `playing` in sync with the audio element (failed play, end of Ang, OS media controls)
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);

    return () => {
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
    };
  }, []);

  // Load Ang data
  useEffect(() => {
    let cancelled = false;
    const loadAng = async () => {
      try {
        const res = await fetch(`/api/gurbani/angs/${ang}?reader=${encodeURIComponent(readerId)}`);
        const data = await res.json();
        if (cancelled) return;
        if (data.last_ang) setLastAng(data.last_ang);
        setUnavailable(!res.ok);
        if (!res.ok) {
          setPanktis([]);
          setAudioUrl(null);
          audioRef.current?.pause();
          // No audio for this Ang (yet): go to the last Ang that has audio
          if (data.last_ang && ang > data.last_ang) {
            setAng(data.last_ang);
            setInputAng(String(data.last_ang));
            localStorage.setItem(`currentAng:${readerId}`, String(data.last_ang));
          }
          return;
        }
        setPanktis(data.panktis || []);
        setAudioUrl(data.audio_url);
        setCurrentIndex(0);
      } catch (err) {
        console.error("Failed to load Ang:", err);
      }
    };
    loadAng();
    return () => { cancelled = true; };
  }, [ang, readerId]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (audioContextRef.current) return;

    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new AudioCtx();
    audioContextRef.current = ctx;

    const source = ctx.createMediaElementSource(audio);
    const gain = ctx.createGain();

    gain.gain.value = 1.5;

    source.connect(gain).connect(ctx.destination);
    gainNodeRef.current = gain;

    return () => {
      ctx.close();
    };
  }, []);


  // Audio handling
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !panktis.length || !audioUrl) return;

    if (!audio.src.endsWith(audioUrl)) {
      audio.src = audioUrl;
      audio.playbackRate = 0.9;
      audio.preservesPitch = true;
      audio.muted = false;
      audio.load();
      audio.preload = "auto";
      // Only auto-play (e.g. on next Ang) once the user has started listening
      if (startedRef.current) {
        audio.play()
          .then(() => setPlaying(true))
          .catch(() => setPlaying(false));
      }
    }

    const onTimeUpdate = () => {
      setProgress((audio.currentTime / audio.duration) * 100);
      setCurrentIndex(panktiIndexAt(panktis, audio.currentTime));
    };

    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("ended", nextAng);

    return () => {
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("ended", nextAng);
    };
  }, [panktis, audioUrl, ang, lastAng]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (audioContextRef.current?.state === "suspended") {
      await audioContextRef.current.resume();
    }

    if (!startedRef.current) {
      startedRef.current = true;
      setStarted(true);
      resetInactivity();
    }

    audio.playbackRate = 0.9;
    playing ? audio.pause() : audio.play();
    setPlaying(!playing);
  };

  // Start listening to a reader from its tile (same reader: resume where it was paused)
  const selectReader = async (next: Reader) => {
    if (next.id === readerId && audioUrl) {
      await togglePlay();
      return;
    }

    if (audioContextRef.current?.state === "suspended") {
      await audioContextRef.current.resume();
    }

    if (next.id !== readerId) {
      const nextAng = savedAngFor(next);
      audioRef.current?.pause();
      setPanktis([]);
      setAudioUrl(null);
      setProgress(0);
      setCurrentIndex(0);
      setLastAng(next.last_ang);
      setReaderId(next.id);
      setAng(nextAng);
      setInputAng(String(nextAng));
      localStorage.setItem("listenReader", next.id);
    }

    // Audio starts as soon as the Ang has loaded (the audio effect plays once started)
    startedRef.current = true;
    setStarted(true);
    resetInactivity();
  };

  // Back to the start screen (Sehaj Paath tile); playback resumes from the same place
  const goHome = () => {
    setHomeTile(readerId);
    audioRef.current?.pause();
    startedRef.current = false;
    setStarted(false);
    setShowSettings(false);
    if (inactivityTimer.current) clearTimeout(inactivityTimer.current);
    setUiVisible(true);
  };

  const goToAng = () => {
    showAng(parseInt(inputAng, 10));
  };

  function showAng(val: number) {
    if (!(val >= 1)) val = 1;
    if (val > lastAng) val = lastAng;
    setAng(val);
    setInputAng(val + "");
    localStorage.setItem(`currentAng:${readerId}`, val.toString());
  }

  const nextAng = () => { showAng(Math.min(ang + 1, lastAng)); };
  const prevAng = () => { showAng(Math.max(ang - 1, 1)); };
  const add10Angs = () => { showAng(Math.min(ang + 10, lastAng)); };
  const subtract10Angs = () => { showAng(Math.max(ang - 10, 1)); };

  const seekBy = (seconds: number) => {
    const audio = audioRef.current;
    if (!audio || !audio.duration) return;
    audio.currentTime = Math.min(Math.max(audio.currentTime + seconds, 0), audio.duration);
    resetInactivity();
  };

  const closeSettings = () => {
    setShowSettings(false);
    requestAnimationFrame(() => focusTv(settingsRef.current?.querySelector<HTMLElement>("[data-settings-toggle]")));
  };

  // ---- TV remote / keyboard (Android TV, Fire TV, ...) ----
  // The key listener is added once, so it reads the latest state and handlers from this ref
  const remote = useRef({ started, playing, uiVisible, showSettings, readers, togglePlay, selectReader, goHome, nextAng, prevAng, seekBy, resetInactivity, closeSettings });
  remote.current = { started, playing, uiVisible, showSettings, readers, togglePlay, selectReader, goHome, nextAng, prevAng, seekBy, resetInactivity, closeSettings };

  useEffect(() => {
    const html = document.documentElement;
    const tv = isTvDevice();
    if (tv) html.classList.add(TV_NAV_CLASS);

    // Mouse in use: no TV focus ring. On a TV the "mouse" is the browser's cursor mode (the remote's
    // arrows move a pointer and the page gets no key presses), so keep the ring and let it follow the pointer
    const onMouse = () => {
      if (!tv) html.classList.remove(TV_NAV_CLASS);
    };
    const onPointerOver = (e: MouseEvent) => {
      if (!tv) return;
      const control = (e.target as HTMLElement | null)?.closest<HTMLElement>(TV_NAV_SELECTOR);
      if (control && control !== document.activeElement) control.focus({ preventScroll: true });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Tab") html.classList.add(TV_NAV_CLASS);
      const key = tvKeyOf(e);
      if (!key) return;

      const r = remote.current;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        // typing (e.g. the Ang number): only Escape / Back leaves the field
        if (key === "back" && e.key !== "Backspace") {
          e.preventDefault();
          target.blur();
        }
        return;
      }

      const wasNavigating = html.classList.contains(TV_NAV_CLASS);
      html.classList.add(TV_NAV_CLASS);

      // Media keys
      if (key === "playpause" || key === "play" || key === "pause") {
        e.preventDefault();
        if (!r.started) {
          const tileId = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>("[data-reader]")?.dataset.reader;
          const reader = r.readers.find(x => x.id === tileId) ?? r.readers[0];
          if (reader && key !== "pause") r.selectReader(reader);
        } else if (key === "playpause" || (key === "play") !== r.playing) {
          r.togglePlay();
        }
        return;
      }
      if (key === "next" || key === "prev" || key === "forward" || key === "rewind") {
        if (!r.started) return;
        e.preventDefault();
        if (key === "next") r.nextAng();
        else if (key === "prev") r.prevAng();
        else r.seekBy(key === "forward" ? 10 : -10);
        return;
      }

      // Player hidden while playing: the first press only brings the controls back
      if (r.started && !r.uiVisible && key !== "back") {
        e.preventDefault();
        r.resetInactivity();
        requestAnimationFrame(() => {
          if (!(document.activeElement as HTMLElement | null)?.matches(TV_NAV_SELECTOR)) focusTvDefault();
        });
        return;
      }
      r.resetInactivity();

      const scope: ParentNode = r.showSettings && settingsRef.current ? settingsRef.current : document;
      const active = document.activeElement as HTMLElement | null;
      const onControl = !!active && active.matches(TV_NAV_SELECTOR) && scope.contains(active);

      if (isArrow(key)) {
        e.preventDefault(); // stop the browser scrolling the page
        if (!wasNavigating && onControl) return; // first press just shows where the focus is
        moveTvFocus(key, scope);
        return;
      }

      if (key === "ok") {
        if (!onControl) {
          e.preventDefault();
          focusTvDefault(scope);
          return;
        }
        if (e.key === "Enter" && active!.tagName === "BUTTON") return; // the browser clicks buttons itself
        e.preventDefault();
        active!.click();
        return;
      }

      // Back: close Settings, then leave the player for the tiles; on the tiles it's left to the browser
      if (r.showSettings) {
        e.preventDefault();
        r.closeSettings();
      } else if (r.started) {
        e.preventDefault();
        r.goHome();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousemove", onMouse);
    document.addEventListener("mouseover", onPointerOver);
    return () => {
      document.removeEventListener("mouseover", onPointerOver);
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousemove", onMouse);
    };
  }, []);

  // Focus for the remote: the default control of each screen (a reader tile, or the play button)
  useEffect(() => {
    requestAnimationFrame(() => focusTvDefault());
  }, [started]);

  // Settings opened: focus the selected font size
  useEffect(() => {
    if (!showSettings || !document.documentElement.classList.contains(TV_NAV_CLASS)) return;
    requestAnimationFrame(() => focusTv(panelRef.current?.querySelector<HTMLElement>('[aria-pressed="true"]')));
  }, [showSettings]);


  const pankti = panktis[currentIndex];

  const fadeClass = uiVisible ? "lp-fade" : "lp-fade is-hidden";

  // Click / keyboard seek on the progress bar
  const seekTo = (fraction: number) => {
    const audio = audioRef.current;
    if (!audio || !audio.duration) return;
    audio.currentTime = Math.min(Math.max(fraction, 0), 1) * audio.duration;
    resetInactivity();
  };

  const onProgressClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    seekTo((e.clientX - rect.left) / rect.width);
  };

  const onProgressKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const audio = audioRef.current;
    if (!audio || !audio.duration) return;
    const step = 5 / audio.duration; // 5 seconds
    if (e.key === "ArrowRight") seekTo(audio.currentTime / audio.duration + step);
    else if (e.key === "ArrowLeft") seekTo(audio.currentTime / audio.duration - step);
    else return;
    e.preventDefault();
  };

  return (
    <div className="listen-page">
      <Head title={`Listen Gurbani - Ang ${ang}`}>
        <link rel="preconnect" href="https://fonts.bunny.net" />
        <link href={FONTS_URL} rel="stylesheet" />
      </Head>

      {/* THEME BACKGROUND */}
      <div className="listen-bg" style={{ backgroundImage: `url(${bg1})` }} />

      <div className="relative z-10 min-h-screen flex flex-col justify-center px-6 pb-32 text-[#1e1e1e]">
        {/* HOME */}
        {started && (
          <button
            type="button"
            className={`lp-settings-btn lp-home-btn ${fadeClass}`}
            data-tv-nav
            onClick={goHome}
            aria-label="Home"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 10.5 12 3l9 7.5" />
              <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" />
            </svg>
            <span>Home</span>
          </button>
        )}

        {/* SETTINGS (player only, not on the tile screen) */}
        {started && (
          <div ref={settingsRef} className={`lp-settings ${fadeClass}`}>
            <button
              type="button"
              className="lp-settings-btn"
              data-tv-nav
              data-settings-toggle
              onClick={() => setShowSettings(s => !s)}
              aria-label="Settings"
              aria-expanded={showSettings}
              aria-controls="listen-settings-panel"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68 1.65 1.65 0 0 0 10 3.17V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
              <span>Settings</span>
            </button>

            {/* SETTINGS PANEL */}
            {showSettings && (
              <div ref={panelRef} id="listen-settings-panel" className="lp-panel">
                <div className="flex flex-col gap-2">
                  <span className="lp-panel-label" id="listen-font-size-label">Font Size</span>
                  <div className="lp-options" role="group" aria-labelledby="listen-font-size-label">
                    {FONT_SIZE_MODES.map(mode => (
                      <button
                        key={mode.value}
                        type="button"
                        data-tv-nav
                        onClick={() => updateSizeMode(mode.value)}
                        aria-pressed={sizeMode === mode.value}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="lp-row">
                  <label htmlFor="listen-show-english" className="lp-panel-label">English Translation</label>
                  <button
                    id="listen-show-english"
                    type="button"
                    role="switch"
                    aria-checked={showEnglish}
                    onClick={toggleEnglish}
                    className="lp-switch"
                    data-tv-nav
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* WELCOME SCREEN (before listening starts) */}
        {!started && (
          // Single row: tiles share the width (up to 400px each); on narrow screens the row scrolls sideways
          <div className="-mx-6 max-w-[100vw] overflow-x-auto px-6 py-20 snap-x snap-mandatory">
            <div className="lp-tile-row mx-auto flex w-max gap-10">
              {readers.map(r => (
                <div
                  key={r.id}
                  className="shrink-0 snap-center"
                  style={{ width: "clamp(260px, calc((100vw - 128px) / 3), 400px)" }}
                >
                  <SehajPaathTile
                    readerId={r.id}
                    tvDefault={r.id === homeTile}
                    readerName={r.name}
                    ang={r.id === readerId ? ang : savedAngFor(r)}
                    onPlay={() => selectReader(r)}
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* NO AUDIO FOR THIS ANG */}
        {started && unavailable && (
          <p className="text-center text-xl sm:text-2xl text-[#5e574d]" role="status">
            Audio for Ang {ang} is not available yet.
          </p>
        )}

        {/* DISPLAY PANKTI (after listening starts) */}
        {started && pankti && (
          <GurbaniDisplay
            gurmukhi={pankti.gurmukhi}
            translation={pankti.translation}
            englishTranslation={pankti.english_translation ?? ""}
            showEnglish={showEnglish}
            sizeMode={sizeMode}
          />
        )}

        <audio ref={audioRef} preload="auto" />

        {/* PLAYER (only once listening has started from the tile) */}
        {started && (
          <div className={`lp-player ${fadeClass}`} role="region" aria-label="Player">
            <div className="lp-player-row">
              <div className="lp-ang-nav">
                <span className="lp-ang-label" lang="pa">ਅੰਗ</span>
                <div className="lp-segment">
                  <button type="button" data-tv-nav onClick={prevAng} aria-label="Previous ang">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
                  </button>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={lastAng}
                    value={inputAng}
                    onChange={e => setInputAng(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === "Enter") {
                        goToAng();
                        e.currentTarget.blur();
                      }
                    }}
                    onBlur={() => setInputAng(String(ang))}
                    aria-label="Ang number (press Enter to go)"
                  />
                  <button type="button" data-tv-nav onClick={nextAng} aria-label="Next ang">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6" /></svg>
                  </button>
                </div>
              </div>

              <button type="button" className="lp-play" data-tv-nav data-tv-default onClick={togglePlay} aria-label={playing ? "Pause" : "Play"}>
                {playing ? (
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <rect x="6" y="5" width="4" height="14" rx="1.2" />
                    <rect x="14" y="5" width="4" height="14" rx="1.2" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" />
                  </svg>
                )}
              </button>

              <div className="lp-skips">
                <button type="button" className="lp-chip" data-tv-nav onClick={subtract10Angs} aria-label="10 angs back">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 17l-5-5 5-5M18 17l-5-5 5-5" /></svg>
                  <span className="lp-full" lang="pa">੧੦ ਅੰਗ ਪਿੱਛੇ</span>
                  <span className="lp-short" lang="pa">੧੦ ਅੰਗ</span>
                </button>
                <button type="button" className="lp-chip" data-tv-nav onClick={add10Angs} aria-label="10 angs forward">
                  <span className="lp-full" lang="pa">੧੦ ਅੰਗ ਅੱਗੇ</span>
                  <span className="lp-short" lang="pa">੧੦ ਅੰਗ</span>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M13 17l5-5-5-5M6 17l5-5-5-5" /></svg>
                </button>
              </div>
            </div>

            <div
              className="lp-progress"
              role="slider"
              tabIndex={0}
              aria-label="Seek"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress || 0)}
              onClick={onProgressClick}
              onKeyDown={onProgressKey}
            >
              <div className="lp-progress-fill" style={{ width: `${progress || 0}%` }} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * TV remote (D-pad) navigation helpers.
 *
 * TV browsers (Android TV, Fire TV, ...) don't move focus with the remote's arrows by default, so pages
 * mark their remote-reachable controls with `data-tv-nav` and move focus spatially: an arrow key focuses
 * the nearest control in that direction.
 */

export type TvKey = "left" | "right" | "up" | "down" | "ok" | "back" | "playpause" | "play" | "pause" | "next" | "prev" | "forward" | "rewind";

export const TV_NAV_SELECTOR = "[data-tv-nav]";

/** Class on <html> while the remote/keyboard is in use: shows the TV focus ring. */
export const TV_NAV_CLASS = "tv-nav";

// key names first, then legacy keyCodes (Android D-pad 19-23, media keys, webOS/Tizen back)
const KEYS: Record<string, TvKey> = {
    ArrowLeft: "left", Left: "left",
    ArrowRight: "right", Right: "right",
    ArrowUp: "up", Up: "up",
    ArrowDown: "down", Down: "down",
    Enter: "ok", Select: "ok", Accept: "ok",
    Escape: "back", Esc: "back", GoBack: "back", BrowserBack: "back", Backspace: "back",
    MediaPlayPause: "playpause", MediaPlay: "play", MediaPause: "pause",
    MediaTrackNext: "next", MediaTrackPrevious: "prev",
    MediaFastForward: "forward", MediaRewind: "rewind",
};

const KEY_CODES: Record<number, TvKey> = {
    37: "left", 21: "left",
    39: "right", 22: "right",
    38: "up", 19: "up",
    40: "down", 20: "down",
    13: "ok", 23: "ok", 66: "ok",
    27: "back", 4: "back", 461: "back", 10009: "back",
    179: "playpause", 85: "playpause", 126: "play", 415: "play", 127: "pause",
    176: "next", 87: "next", 425: "next",
    177: "prev", 88: "prev", 424: "prev",
    228: "forward", 90: "forward", 417: "forward",
    227: "rewind", 89: "rewind", 412: "rewind",
};

export function tvKeyOf(event: KeyboardEvent): TvKey | null {
    return KEYS[event.key] ?? KEY_CODES[event.keyCode] ?? null;
}

export const isArrow = (key: TvKey | null): key is "left" | "right" | "up" | "down" =>
    key === "left" || key === "right" || key === "up" || key === "down";

/** Best-effort TV detection from the user agent (Android TV / Google TV, Fire TV, Tizen, webOS, ...). */
export function isTvDevice(): boolean {
    if (typeof navigator === "undefined") return false;
    return /BaniguruTV|Android TV|AndroidTV|GoogleTV|Google TV|\bAFT[A-Z0-9]|SMART-TV|SmartTV|Tizen|Web0S|WebOS|BRAVIA|NetCast|HbbTV|CrKey|Large Screen/i.test(
        navigator.userAgent,
    );
}

function isVisible(el: HTMLElement): boolean {
    if (el.closest("[inert], .is-hidden") || el.hasAttribute("disabled")) return false;
    return el.getClientRects().length > 0;
}

export function tvTargets(scope: ParentNode = document): HTMLElement[] {
    return Array.from(scope.querySelectorAll<HTMLElement>(TV_NAV_SELECTOR)).filter(isVisible);
}

export function focusTv(el: HTMLElement | null | undefined): boolean {
    if (!el) return false;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
    return document.activeElement === el;
}

/** Focus the scope's `[data-tv-default]` control, else its first one. */
export function focusTvDefault(scope: ParentNode = document): boolean {
    const targets = tvTargets(scope);
    return focusTv(targets.find(el => el.hasAttribute("data-tv-default")) ?? targets[0]);
}

type Direction = "left" | "right" | "up" | "down";

const OPPOSITE: Record<Direction, Direction> = { left: "right", right: "left", up: "down", down: "up" };

// Where focus came from: pressing the opposite direction goes back there (like TV apps do)
const cameFrom = new WeakMap<HTMLElement, { direction: Direction; element: HTMLElement }>();

/** Move focus to the nearest control in `direction`. Returns false when there is none. */
export function moveTvFocus(direction: Direction, scope: ParentNode = document): boolean {
    const targets = tvTargets(scope);
    const current = document.activeElement as HTMLElement | null;
    if (!current || !targets.includes(current)) return focusTvDefault(scope);

    const back = cameFrom.get(current);
    if (back && back.direction === direction && targets.includes(back.element)) {
        cameFrom.delete(current);
        return focusTv(back.element);
    }

    const from = current.getBoundingClientRect();
    const fx = from.left + from.width / 2;
    const fy = from.top + from.height / 2;

    let best: HTMLElement | null = null;
    let bestScore = Infinity;
    for (const el of targets) {
        if (el === current) continue;
        const r = el.getBoundingClientRect();
        const dx = r.left + r.width / 2 - fx;
        const dy = r.top + r.height / 2 - fy;
        const horizontal = direction === "left" || direction === "right";
        const main = horizontal ? dx : dy;
        const cross = horizontal ? dy : dx;
        if ((direction === "right" || direction === "down") ? main <= 1 : main >= -1) continue;
        // nearest along the direction, preferring controls in the same row / column
        const score = Math.abs(main) + Math.abs(cross) * 2;
        if (score < bestScore) {
            bestScore = score;
            best = el;
        }
    }

    if (best) cameFrom.set(best, { direction: OPPOSITE[direction], element: current });
    return focusTv(best);
}

// ============================================================================
// Theme Music Player
// Loops the game's theme song. Browsers block autoplay, so playback begins on
// the player's first interaction. Mute preference persists in localStorage.
// ============================================================================

const THEME_SRCS = ['/audio/theme.m4a', '/audio/theme.mp3'];
const STORAGE_KEY = 'vina-chess:music-muted';
const DEFAULT_VOLUME = 0.35;

let audio: HTMLAudioElement | null = null;
let muted = readMutedPref();
let available = true;
let currentSrcIndex = 0;
const listeners = new Set<() => void>();

function readMutedPref(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeMutedPref(value: boolean) {
  try {
    localStorage.setItem(STORAGE_KEY, value ? '1' : '0');
  } catch {
    // Storage unavailable (private mode etc.) — preference just won't persist.
  }
}

function notify() {
  listeners.forEach((fn) => fn());
}

function getAudio(): HTMLAudioElement {
  if (!audio) {
    audio = new Audio();
    audio.loop = true;
    audio.volume = DEFAULT_VOLUME;
    audio.preload = 'auto';

    const loadNext = () => {
      if (currentSrcIndex < THEME_SRCS.length) {
        audio!.src = THEME_SRCS[currentSrcIndex++];
        audio!.load();
      } else {
        available = false;
        notify();
      }
    };

    audio.addEventListener('error', () => {
      loadNext();
    });

    audio.addEventListener('canplay', () => {
      available = true;
      notify();
    });

    loadNext();
  }
  return audio;
}

function tryPlay() {
  if (muted || !available) return;
  getAudio()
    .play()
    .catch(() => {
      // Autoplay blocked — the first-interaction listener will retry.
    });
}

export const music = {
  isMuted: () => muted,
  isAvailable: () => available,

  toggle() {
    muted = !muted;
    writeMutedPref(muted);
    if (muted) audio?.pause();
    else tryPlay();
    notify();
  },

  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  /** Call once at startup: begins playback on the first user gesture. */
  init() {
    getAudio();
    const start = () => {
      tryPlay();
      window.removeEventListener('pointerdown', start);
      window.removeEventListener('keydown', start);
    };
    window.addEventListener('pointerdown', start);
    window.addEventListener('keydown', start);
  },
};

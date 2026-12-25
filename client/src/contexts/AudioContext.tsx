import { createContext, useContext, useRef, useState, useEffect, useCallback, useMemo, useSyncExternalStore } from 'react'
import { useLocation } from 'wouter'
import { indexFromSlug } from '@/utils/songSlug'
import { musicPlays } from '@/lib/playing'

export interface Song {
  title: string
  src: string
  page: string
  slug: string
  /** Optional artist/contributor credit shown in the track list. */
  artist?: string
}

// Order is intentional: opening with the most upbeat/affirming track
// (Better & Better) and ending on Cult to Culture as the closing arc.
// Updated 2026-04-27 per Rye's intended sequence.
export const PLAYLIST: Song[] = [
  { title: "Better & Better & Better", src: "/audio/better-and-better-and-better-hymns-of-the-regeneration.mp3", page: "/team", slug: "better-and-better", artist: "Hymns of the ReGeneration" },
  { title: "We are the Land", src: "/audio/we-are-the-land.mp3", page: "/community", slug: "we-are-the-land", artist: "Hymns of the ReGeneration" },
  { title: "Children of the Earth Tribe", src: "/audio/children-of-the-earth-tribe-hymns-of-the-regeneration.mp3", page: "/local-food", slug: "children-of-the-earth-tribe", artist: "Hymns of the ReGeneration" },
  { title: "Wasteland into Wonderland", src: "/audio/wasteland-into-wonderland.mp3", page: "/land", slug: "wasteland-into-wonderland", artist: "Hymns of the ReGeneration" },
  { title: "Addiction 2 Addition", src: "/audio/addiction-2-addition-hymns-of-the-regeneration.mp3", page: "/game", slug: "addiction-2-addition", artist: "Hymns of the ReGeneration" },
  { title: "ReGen Transition Team", src: "/audio/regen-transition-team.mp3", page: "/play", slug: "regen-transition-team", artist: "Hymns of the ReGeneration" },
  { title: "Cult to Culture", src: "/audio/cult-to-culture-hymns-of-the-regeneration.mp3", page: "/governance", slug: "cult-to-culture", artist: "Hymns of the ReGeneration" },
]

const PERSIST_KEY = 'regen-audio-state-v1'

interface PersistedState {
  index: number
  time: number
  volume: number
  muted?: boolean
}

function loadPersisted(): PersistedState | null {
  try {
    const raw = localStorage.getItem(PERSIST_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as PersistedState
    if (
      typeof parsed.index === 'number' &&
      typeof parsed.time === 'number' &&
      typeof parsed.volume === 'number' &&
      parsed.index >= 0 && parsed.index < PLAYLIST.length
    ) return parsed
  } catch { /* ignore */ }
  return null
}

// Updated 2026-04-27 to match the new playlist order.
const PAGE_START_INDEX: Record<string, number> = {
  "/team": 0,        // Better & Better & Better
  "/quest": 0,       // open with the upbeat first track
  "/community": 1,   // We are the Land
  "/local-food": 2,  // Children of the Earth Tribe
  "/land": 3,        // Wasteland into Wonderland
  "/game": 4,        // Addiction 2 Addition
  "/play": 5,        // ReGen Transition Team
  "/governance": 6,  // Cult to Culture
  "/economy": 6,
  "/tokenomics": 6,
}

interface AudioContextValue {
  isPlaying: boolean
  /** True while the browser is fetching data and playback is stalled. */
  isBuffering: boolean
  currentSong: Song | null
  currentIndex: number
  playlist: Song[]
  togglePlay: () => void
  nextSong: () => void
  prevSong: () => void
  /** Jump straight to a track by index (used by the track list UI). */
  playSong: (index: number) => void
  /** Jump to a track by slug and start playback. Returns false if slug not found. */
  playSongBySlug: (slug: string) => boolean
  /** Jump to a track by slug without starting playback. Returns false if slug not found. */
  queueSongBySlug: (slug: string) => boolean
  volume: number
  setVolume: (v: number) => void
  /** Mute state. Unlike `volume`, muting works on iOS, so it is the
   *  volume affordance we offer there. */
  muted: boolean
  toggleMute: () => void
  duration: number
  currentTime: number
  seek: (t: number) => void
}

// The play position, kept out of the context value. 'timeupdate' fires ~4x/s
// while music plays, and with the time in the value every useAudio()
// component (nav bars, menus, whole pages) re-rendered on each tick.
// useAudio() below subscribes a component only once it reads `currentTime`.
interface TimeStore {
  get: () => number
  set: (t: number) => void
  subscribe: (onChange: () => void) => () => void
}

function createTimeStore(initial: number): TimeStore {
  let time = initial
  const listeners = new Set<() => void>()
  return {
    get: () => time,
    set: (t) => {
      if (t === time) return
      time = t
      listeners.forEach(l => l())
    },
    subscribe: (onChange) => {
      listeners.add(onChange)
      return () => { listeners.delete(onChange) }
    },
  }
}

type AudioCtxValue = Omit<AudioContextValue, 'currentTime'> & { timeStore: TimeStore }

const AudioCtx = createContext<AudioCtxValue | null>(null)

export function AudioProvider({ children }: { children: React.ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  // Read once: it only seeds initial state, and the provider re-renders on
  // every playback tick.
  const [persisted] = useState(() => typeof window !== 'undefined' ? loadPersisted() : null)
  const [timeStore] = useState(() => createTimeStore(persisted?.time ?? 0))
  const [currentIndex, setCurrentIndex] = useState(persisted?.index ?? 0)
  const [isPlaying, setIsPlaying] = useState(false)
  const [isBuffering, setIsBuffering] = useState(false)
  const [volume, setVolumeState] = useState(persisted?.volume ?? 0.7)
  const [muted, setMuted] = useState(persisted?.muted ?? false)
  const [duration, setDuration] = useState(0)
  const [currentTime, setCurrentTime] = useState(persisted?.time ?? 0)
  const [location] = useLocation()
  const hasInteracted = useRef(false)
  const restoredTimeRef = useRef<number>(persisted?.time ?? 0)
  // Which playlist entry the element holds; null until the first play.
  const loadedIndexRef = useRef<number | null>(null)
  const isPlayingRef = useRef(false)
  useEffect(() => { isPlayingRef.current = isPlaying }, [isPlaying])

  // Track consecutive load failures so a corrupted file in the playlist
  // doesn't cause an infinite skip loop. After a full cycle of failures we
  // give up and stop playback.
  const errorChainRef = useRef(0)

  useEffect(() => {
    const audio = new Audio()
    audio.volume = persisted?.volume ?? 0.7
    audio.muted = persisted?.muted ?? false
    // This provider wraps every hub page. The element gets no src until
    // someone plays (loadTrack below): with a src, Chrome fetched about
    // 1.5 MB of the first song during page load even with preload 'none'
    // (Lighthouse on production, 2026-12-17, ADR-83). The saved position is
    // restored on 'loadedmetadata' below.
    audio.preload = 'none'
    audioRef.current = audio

    audio.addEventListener('ended', () => {
      errorChainRef.current = 0
      setCurrentIndex(i => (i + 1) % PLAYLIST.length)
    })
    audio.addEventListener('timeupdate', () => {
      setCurrentTime(audio.currentTime)
      timeStore.set(audio.currentTime)
    })
    audio.addEventListener('durationchange', () => setDuration(audio.duration))
    // Keep React state in sync with the element itself so playback started
    // or paused OUTSIDE our buttons (lock screen, control center, headset
    // buttons via the Media Session API) updates every player UI on screen.
    audio.addEventListener('play', () => {
      isPlayingRef.current = true
      setIsPlaying(true)
    })
    audio.addEventListener('pause', () => {
      // A track finishing fires 'pause' just before 'ended'. That pause is
      // mechanical, not the user's intent, so ignore it: the ended handler
      // advances to the next song and playback resumes.
      if (audio.ended) return
      isPlayingRef.current = false
      setIsPlaying(false)
    })
    // Buffering indicators: 'waiting' fires when playback stalls on the
    // network, 'playing'/'canplay' when data is flowing again.
    audio.addEventListener('waiting', () => setIsBuffering(true))
    audio.addEventListener('playing', () => setIsBuffering(false))
    audio.addEventListener('canplay', () => setIsBuffering(false))
    // Restore the saved play position once metadata is loaded
    audio.addEventListener('loadedmetadata', () => {
      errorChainRef.current = 0
      if (restoredTimeRef.current > 0 && audio.currentTime === 0) {
        try { audio.currentTime = restoredTimeRef.current } catch { /* ignore */ }
        restoredTimeRef.current = 0
      }
    })

    // When a track fails to load (corrupted file, 404, codec mismatch),
    // skip to the next song instead of leaving playback frozen. This is
    // the "ReGen Transition Team song stops playback" symptom Rye flagged
    // on 2026-04-24: the bad file would 'error' but nothing advanced past
    // it, so the next user click was needed to recover.
    audio.addEventListener('error', () => {
      errorChainRef.current += 1
      if (errorChainRef.current >= PLAYLIST.length) {
        // All tracks failed — give up so we don't loop forever.
        errorChainRef.current = 0
        setIsPlaying(false)
        return
      }
      // Auto-advance. Only advance when we were trying to play; if the
      // user paused, leave the failed track loaded as-is.
      if (isPlayingRef.current) {
        setCurrentIndex(i => (i + 1) % PLAYLIST.length)
      }
    })

    return () => {
      audio.pause()
      audio.src = ''
    }
    // Intentionally only on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Persist state to localStorage. Track/volume/mute changes save
  // immediately; play position saves at most every 3 seconds ('timeupdate'
  // fires ~4x/s, and a localStorage write on each one is wasted work).
  const lastTimeSaveRef = useRef(0)
  const currentIndexRef = useRef(currentIndex)
  const persistNow = useCallback(() => {
    if (typeof window === 'undefined') return
    try {
      const audio = audioRef.current
      localStorage.setItem(PERSIST_KEY, JSON.stringify({
        index: currentIndexRef.current,
        // Before the first play nothing is loaded: keep the saved position.
        time: loadedIndexRef.current === null ? restoredTimeRef.current : (audio?.currentTime ?? 0),
        volume: audio?.volume ?? 0.7,
        muted: audio?.muted ?? false,
      } satisfies PersistedState))
      lastTimeSaveRef.current = Date.now()
    } catch { /* ignore quota errors */ }
  }, [])
  useEffect(() => {
    currentIndexRef.current = currentIndex
    persistNow()
  }, [currentIndex, volume, muted, persistNow])
  useEffect(() => {
    if (Date.now() - lastTimeSaveRef.current > 3000) persistNow()
  }, [currentTime, persistNow])
  // Save the exact position when the tab is backgrounded or closed, so
  // "pick up where you left off" is accurate instead of up to 3s behind.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const save = () => persistNow()
    window.addEventListener('pagehide', save)
    document.addEventListener('visibilitychange', save)
    return () => {
      window.removeEventListener('pagehide', save)
      document.removeEventListener('visibilitychange', save)
    }
  }, [persistNow])

  /** Give the element this track (if it holds another, or none yet). Every play goes through here. */
  const loadTrack = useCallback((index: number) => {
    const audio = audioRef.current
    if (!audio || loadedIndexRef.current === index) return audio
    audio.src = PLAYLIST[index].src
    loadedIndexRef.current = index
    audio.load()
    return audio
  }, [])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    // Nothing loads before the first play; a track already loaded stays put.
    if (loadedIndexRef.current === null) {
      // A saved position belongs to the saved track, not one picked since.
      if (currentIndex !== (persisted?.index ?? 0)) restoredTimeRef.current = 0
      return
    }
    if (loadedIndexRef.current === currentIndex) return
    loadTrack(currentIndex)
    // isPlayingRef (not state) so the resume also works when a track just
    // ended: the mechanical 'pause' right before 'ended' is ignored above,
    // leaving the ref true, and the next track starts without a tap.
    if (isPlayingRef.current) {
      audio.play().catch(() => setIsPlaying(false))
    }
  }, [currentIndex, loadTrack])

  useEffect(() => {
    const pagePath = '/' + location.split('/')[1]
    const idx = PAGE_START_INDEX[pagePath]
    if (idx !== undefined && !hasInteracted.current) {
      setCurrentIndex(idx)
    }
  }, [location])

  const togglePlay = useCallback(() => {
    const audio = audioRef.current
    if (!audio) return
    hasInteracted.current = true
    // Drive the element and let its 'play'/'pause' events update state, so
    // this button and the lock-screen controls stay in agreement.
    if (audio.paused) {
      loadTrack(currentIndexRef.current)
      audio.play().catch(() => setIsPlaying(false))
    } else {
      audio.pause()
    }
  }, [loadTrack])

  const nextSong = useCallback(() => {
    hasInteracted.current = true
    setCurrentIndex(i => (i + 1) % PLAYLIST.length)
  }, [])

  const prevSong = useCallback(() => {
    hasInteracted.current = true
    setCurrentIndex(i => (i - 1 + PLAYLIST.length) % PLAYLIST.length)
  }, [])

  const setVolume = useCallback((v: number) => {
    setVolumeState(v)
    const audio = audioRef.current
    if (!audio) return
    audio.volume = v
    // Raising the volume is an unambiguous "I want to hear this" signal.
    if (v > 0 && audio.muted) {
      audio.muted = false
      setMuted(false)
    }
  }, [])

  const toggleMute = useCallback(() => {
    const audio = audioRef.current
    if (!audio) return
    audio.muted = !audio.muted
    setMuted(audio.muted)
  }, [])

  const seek = useCallback((t: number) => {
    const audio = audioRef.current
    if (!audio) return
    // Before the first play there is no track yet: start there once it loads.
    if (loadedIndexRef.current === null) restoredTimeRef.current = t
    audio.currentTime = t
    // Reflect the jump immediately instead of waiting for 'timeupdate',
    // so the seek bar doesn't snap back for a frame after a drag.
    setCurrentTime(t)
    timeStore.set(t)
  }, [timeStore])

  const playSong = useCallback((index: number) => {
    hasInteracted.current = true
    if (index < 0 || index >= PLAYLIST.length) return
    setCurrentIndex(index)
    // Start playback after src swap settles
    setTimeout(() => {
      const audio = loadTrack(index)
      if (!audio) return
      audio.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false))
    }, 0)
  }, [loadTrack])

  const playSongBySlug = useCallback((slug: string) => {
    const i = indexFromSlug(slug)
    if (i === -1) return false
    hasInteracted.current = true
    setCurrentIndex(i)
    setTimeout(() => {
      const audio = loadTrack(i)
      if (!audio) return
      audio.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false))
    }, 0)
    return true
  }, [loadTrack])

  const queueSongBySlug = useCallback((slug: string) => {
    const i = indexFromSlug(slug)
    if (i === -1) return false
    hasInteracted.current = true
    setCurrentIndex(i)
    return true
  }, [])

  // Media Session API: lock screen, control center, and headset controls.
  // This is what makes the player feel native on a phone: the current hymn
  // shows up with artwork on the lock screen, and the hardware controls
  // drive OUR playlist instead of just pausing one file. Typed loosely
  // because older TS dom libs don't ship MediaSession types.
  useEffect(() => {
    if (typeof navigator === 'undefined') return
    const ms = (navigator as any).mediaSession
    const MediaMeta = (window as any).MediaMetadata
    if (!ms || !MediaMeta) return
    const song = PLAYLIST[currentIndex]
    try {
      ms.metadata = new MediaMeta({
        title: song.title,
        artist: song.artist ?? 'Hymns of the ReGeneration',
        album: 'Hymns of the ReGeneration',
        artwork: [
          { src: '/og/hymn-book.jpg', sizes: '1200x630', type: 'image/jpeg' },
          { src: '/og/hymn-book.webp', sizes: '1200x630', type: 'image/webp' },
        ],
      })
    } catch { /* metadata is progressive enhancement */ }
  }, [currentIndex])

  useEffect(() => {
    if (typeof navigator === 'undefined') return
    const ms = (navigator as any).mediaSession
    if (!ms || typeof ms.setActionHandler !== 'function') return
    const handlers: Array<[string, ((d?: any) => void) | null]> = [
      ['play', () => { loadTrack(currentIndexRef.current)?.play().catch(() => setIsPlaying(false)) }],
      ['pause', () => { audioRef.current?.pause() }],
      ['previoustrack', prevSong],
      ['nexttrack', nextSong],
      ['seekto', (d: any) => { if (d && typeof d.seekTime === 'number') seek(d.seekTime) }],
    ]
    for (const [action, handler] of handlers) {
      try { ms.setActionHandler(action, handler) } catch { /* unsupported action */ }
    }
    return () => {
      for (const [action] of handlers) {
        try { ms.setActionHandler(action, null) } catch { /* ignore */ }
      }
    }
  }, [prevSong, nextSong, seek, loadTrack])

  // A new version of the site doesn't cut a song off (lib/playing.ts).
  useEffect(() => {
    musicPlays(isPlaying)
    return () => musicPlays(false)
  }, [isPlaying])

  // Keep the lock-screen progress bar honest after seeks and track changes.
  useEffect(() => {
    if (typeof navigator === 'undefined') return
    const ms = (navigator as any).mediaSession
    if (!ms || typeof ms.setPositionState !== 'function') return
    if (!isFinite(duration) || duration <= 0) return
    try {
      ms.setPositionState({
        duration,
        playbackRate: 1,
        position: Math.min(currentTime, duration),
      })
    } catch { /* progressive enhancement */ }
  }, [duration, currentTime])

  // Memoized so a provider render that changes none of these (a playback
  // tick, a route change) does not re-render every useAudio() component.
  const value = useMemo(() => ({
    isPlaying, isBuffering, currentSong: PLAYLIST[currentIndex], currentIndex,
    playlist: PLAYLIST,
    togglePlay, nextSong, prevSong, playSong, playSongBySlug, queueSongBySlug,
    volume, setVolume, muted, toggleMute,
    duration, seek, timeStore,
  }), [
    isPlaying, isBuffering, currentIndex,
    togglePlay, nextSong, prevSong, playSong, playSongBySlug, queueSongBySlug,
    volume, setVolume, muted, toggleMute,
    duration, seek, timeStore,
  ])

  return (
    <AudioCtx.Provider value={value}>
      {children}
    </AudioCtx.Provider>
  )
}

export function useAudio(): AudioContextValue {
  const ctx = useContext(AudioCtx)
  if (!ctx) throw new Error('useAudio must be used within AudioProvider')
  const { timeStore } = ctx
  // Set the first time this component reads `currentTime` while rendering.
  // Until then a tick doesn't wake it, so a nav bar that only shows
  // play/pause skips the ~4x/s re-render; the seek bars still tick.
  const readsTimeRef = useRef(false)
  const subscribe = useCallback(
    (onChange: () => void) => timeStore.subscribe(() => {
      if (readsTimeRef.current) onChange()
    }),
    [timeStore],
  )
  const currentTime = useSyncExternalStore(subscribe, timeStore.get)
  return useMemo(() => {
    const { timeStore: _timeStore, ...rest } = ctx
    return {
      ...rest,
      get currentTime() {
        readsTimeRef.current = true
        return currentTime
      },
    }
  }, [ctx, currentTime])
}

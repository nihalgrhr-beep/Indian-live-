import React, {useEffect, useMemo, useState} from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Crown,
  Eye,
  Flame,
  Gamepad2,
  Gift,
  Grid2x2,
  Grid3x3,
  Heart,
  Mic,
  Music,
  Plus,
  Radio,
  Search,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Video,
  X,
} from 'lucide-react';
import {INDIAN_LANGUAGES, INDIAN_STATES} from '../lib/catalog';
import {ASSETS, formatCompact} from '../lib/i18n';
import type {AppEvent, AppLang, AppView, BroadcastNotice, LiveRoom, UserProfile} from '../lib/types';

export type HomeThemeId = 'purple' | 'black' | 'pink' | 'blue';

export interface HomeThemePalette {
  id: HomeThemeId;
  label: string;
  pageBgDark: string;
  cardDark: string;
  accentGrad: string;
  accentText: string;
  accentSoft: string;
  ringGrad: string;
  glowShadow: string;
}

export const HOME_THEMES: Record<HomeThemeId, HomeThemePalette> = {
  purple: {
    id: 'purple',
    label: 'Royal Purple',
    pageBgDark: 'dark:bg-[#0b0816]',
    cardDark: 'dark:bg-[#140f28]/90',
    accentGrad: 'from-violet-600 via-fuchsia-500 to-pink-500',
    accentText: 'text-violet-600 dark:text-violet-300',
    accentSoft: 'bg-violet-500/12 border-violet-500/25',
    ringGrad: 'from-violet-500 via-fuchsia-500 to-pink-500',
    glowShadow: 'shadow-[0_8px_30px_rgba(139,92,246,0.35)]',
  },
  black: {
    id: 'black',
    label: 'Premium Black',
    pageBgDark: 'dark:bg-[#070709]',
    cardDark: 'dark:bg-[#121218]/95',
    accentGrad: 'from-rose-500 via-orange-500 to-amber-500',
    accentText: 'text-rose-600 dark:text-rose-400',
    accentSoft: 'bg-rose-500/12 border-rose-500/25',
    ringGrad: 'from-rose-500 via-orange-500 to-amber-400',
    glowShadow: 'shadow-[0_8px_30px_rgba(244,63,94,0.32)]',
  },
  pink: {
    id: 'pink',
    label: 'Neon Pink',
    pageBgDark: 'dark:bg-[#120714]',
    cardDark: 'dark:bg-[#1f0e23]/90',
    accentGrad: 'from-pink-500 via-fuchsia-500 to-purple-600',
    accentText: 'text-pink-600 dark:text-pink-300',
    accentSoft: 'bg-pink-500/12 border-pink-500/25',
    ringGrad: 'from-pink-400 via-fuchsia-500 to-violet-500',
    glowShadow: 'shadow-[0_8px_30px_rgba(236,72,153,0.38)]',
  },
  blue: {
    id: 'blue',
    label: 'Galaxy Blue',
    pageBgDark: 'dark:bg-[#060b18]',
    cardDark: 'dark:bg-[#0e162b]/90',
    accentGrad: 'from-blue-600 via-indigo-500 to-cyan-400',
    accentText: 'text-blue-600 dark:text-sky-300',
    accentSoft: 'bg-sky-500/12 border-sky-500/25',
    ringGrad: 'from-cyan-400 via-blue-500 to-indigo-500',
    glowShadow: 'shadow-[0_8px_30px_rgba(59,130,246,0.35)]',
  },
};

type HomeCategoryTab =
  | 'for_you'
  | 'popular'
  | 'new_hosts'
  | 'trending'
  | 'india'
  | 'following'
  | 'voice';

interface Props {
  lang: AppLang;
  theme: HomeThemePalette;
  userProfile: UserProfile | null;
  rooms: LiveRoom[];
  loadingRooms: boolean;
  events: AppEvent[];
  latestNotice: BroadcastNotice | null;
  onDismissNotice: () => void;
  claimedToday: boolean;
  onClaimDaily: () => void;
  onOpenRoom: (room: LiveRoom) => void;
  onOpenGoLive: () => void;
  onNavigate: (view: AppView) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  langFilter: string;
  onLangFilterChange: (l: string) => void;
  stateFilter: string;
  onStateFilterChange: (s: string) => void;
  voiceModeOnly?: boolean;
}

function getRoomDisplayId(room: LiveRoom): string {
  let hash = 0;
  const src = room.hostId || room.id;
  for (let i = 0; i < src.length; i++) {
    hash = (hash * 31 + src.charCodeAt(i)) % 90000000;
  }
  return String(10000000 + Math.abs(hash));
}

export const HomeView: React.FC<Props> = ({
  lang,
  theme,
  userProfile,
  rooms,
  loadingRooms,
  events,
  latestNotice,
  onDismissNotice,
  claimedToday,
  onClaimDaily,
  onOpenRoom,
  onOpenGoLive,
  onNavigate,
  searchQuery,
  onSearchChange,
  langFilter,
  onLangFilterChange,
  stateFilter,
  onStateFilterChange,
  voiceModeOnly = false,
}) => {
  const [activeTab, setActiveTab] = useState<HomeCategoryTab>(voiceModeOnly ? 'voice' : 'for_you');
  const [gridCols, setGridCols] = useState<2 | 3>(2);
  const [slideIdx, setSlideIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('starlive_fav_rooms');
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (voiceModeOnly) setActiveTab('voice');
  }, [voiceModeOnly]);

  const toggleFavorite = (e: React.MouseEvent, roomId: string) => {
    e.stopPropagation();
    setFavorites((prev) => {
      const next = prev.includes(roomId) ? prev.filter((x) => x !== roomId) : [...prev, roomId];
      try {
        localStorage.setItem('starlive_fav_rooms', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const slides = useMemo(
    () => [
      {
        id: 'popular',
        tag: lang === 'hi' ? 'आज के लोकप्रिय लाइव' : "TODAY'S POPULAR LIVE",
        title: lang === 'hi' ? 'भारत का प्रीमियम लाइव स्टेज' : "India's 2026 Live Creator Stage",
        subtitle:
          lang === 'hi'
            ? 'HD वीडियो स्ट्रीम, 20-सीट वॉइस रूम, PK बैटल और 70% तक पारदर्शी होस्ट कमाई।'
            : 'HD streams, 20-seat voice lounges, PK battles, and transparent 70% creator share.',
        image: ASSETS.heroStudio,
        cta: lang === 'hi' ? 'अभी लाइव देखें' : 'Watch Live',
        onClick: () => rooms[0] && onOpenRoom(rooms[0]),
      },
      {
        id: 'pk',
        tag: lang === 'hi' ? 'हॉट PK एरीना' : 'PK BATTLE ARENA',
        title: lang === 'hi' ? 'साप्ताहिक होस्ट मुकाबला' : 'Weekly Creator PK Clash',
        subtitle:
          lang === 'hi'
            ? 'अपने पसंदीदा होस्ट को सपोर्ट करें, एनिमेटेड गिफ्ट भेजें और रैंकिंग में ऊपर लाएँ।'
            : 'Back your favorite creator with animated gifts and push them to the top rank.',
        image: ASSETS.hostRohan,
        cta: lang === 'hi' ? 'PK रूम देखें' : 'Explore PK',
        onClick: () => {
          const pk = rooms.find((r) => r.mode === 'pk');
          if (pk) onOpenRoom(pk);
        },
      },
      {
        id: 'rewards',
        tag: lang === 'hi' ? 'रोज़ाना बोनस व इवेंट' : 'EVENTS & REWARDS',
        title:
          events[0]?.title ||
          (lang === 'hi' ? 'रोज़ाना लॉगिन रिवॉर्ड पाएं' : 'Claim Daily Login Coins'),
        subtitle:
          events[0]?.description ||
          (lang === 'hi'
            ? 'हर दिन चेक-इन करके मुफ्त कॉइन्स जीतें और खास VIP इवेंट में भाग लें।'
            : 'Check in daily for bonus coins and climb into featured festival events.'),
        image: ASSETS.hostAnanya,
        cta: claimedToday
          ? lang === 'hi'
            ? 'रैंकिंग देखें'
            : 'View Rankings'
          : lang === 'hi'
            ? 'रिवॉर्ड क्लेम करें'
            : 'Claim Reward',
        onClick: () => (claimedToday ? onNavigate('rankings') : onClaimDaily()),
      },
    ],
    [claimedToday, events, lang, onClaimDaily, onNavigate, onOpenRoom, rooms]
  );

  useEffect(() => {
    if (paused) return;
    const id = window.setInterval(() => {
      setSlideIdx((i) => (i + 1) % slides.length);
    }, 5200);
    return () => window.clearInterval(id);
  }, [paused, slides.length]);

  const filteredRooms = useMemo(() => {
    let list = [...rooms];
    if (activeTab === 'voice') {
      list = list.filter((r) => r.mode === 'voice' || r.mode === 'multi_guest');
    } else if (activeTab === 'popular') {
      list.sort((a, b) => (b.viewersCount || 0) - (a.viewersCount || 0));
    } else if (activeTab === 'trending') {
      list.sort((a, b) => (b.giftDiamonds || 0) - (a.giftDiamonds || 0));
    } else if (activeTab === 'india') {
      list = list.filter((r) => Boolean(r.state));
    } else if (activeTab === 'following') {
      list = list.filter((r) => favorites.includes(r.id));
    } else if (activeTab === 'new_hosts') {
      list = [...list].reverse();
    }

    if (langFilter !== 'All') list = list.filter((r) => r.language === langFilter);
    if (stateFilter !== 'All') list = list.filter((r) => r.state === stateFilter);
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (r) =>
          r.title.toLowerCase().includes(q) ||
          r.hostName.toLowerCase().includes(q) ||
          getRoomDisplayId(r).includes(q) ||
          r.language.toLowerCase().includes(q) ||
          (r.state || '').toLowerCase().includes(q) ||
          (r.category || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [activeTab, favorites, langFilter, rooms, searchQuery, stateFilter]);

  const realCount = rooms.filter((r) => !r.isDemoShowcase).length;
  const activeSlide = slides[slideIdx];
  const trendingStrip = useMemo(
    () => [...rooms].sort((a, b) => (b.viewersCount || 0) - (a.viewersCount || 0)).slice(0, 6),
    [rooms]
  );

  const categoryTabs: {id: HomeCategoryTab; label: string}[] = [
    {id: 'for_you', label: lang === 'hi' ? 'आपके लिए' : 'For You'},
    {id: 'popular', label: lang === 'hi' ? 'लोकप्रिय' : 'Popular'},
    {id: 'new_hosts', label: lang === 'hi' ? 'नए होस्ट' : 'New Hosts'},
    {id: 'trending', label: lang === 'hi' ? 'ट्रेंडिंग' : 'Trending'},
    {id: 'india', label: lang === 'hi' ? 'भारत' : 'India'},
    {id: 'following', label: lang === 'hi' ? 'फॉलोइंग' : 'Following'},
    {id: 'voice', label: lang === 'hi' ? 'वॉइस रूम' : 'Voice Rooms'},
  ];

  const quickExplore = [
    {id: 'video', label: lang === 'hi' ? 'वीडियो' : 'Video', icon: Video, grad: 'from-violet-600 to-fuchsia-500'},
    {id: 'pk', label: 'PK Battle', icon: Swords, grad: 'from-rose-600 to-orange-500'},
    {id: 'voice', label: lang === 'hi' ? 'वॉइस' : 'Voice', icon: Mic, grad: 'from-blue-600 to-cyan-500'},
    {id: 'multi', label: lang === 'hi' ? 'पार्टी' : 'Party', icon: Users, grad: 'from-pink-600 to-rose-500'},
    {id: 'music', label: lang === 'hi' ? 'संगीत' : 'Music', icon: Music, grad: 'from-amber-500 to-orange-500'},
    {id: 'game', label: lang === 'hi' ? 'गेमिंग' : 'Gaming', icon: Gamepad2, grad: 'from-emerald-500 to-teal-500'},
  ];

  const renderLiveCard = (room: LiveRoom, compact = false) => {
    const isFav = favorites.includes(room.id);
    const displayId = getRoomDisplayId(room);
    return (
      <div
        key={room.id}
        role="button"
        tabIndex={0}
        onClick={() => onOpenRoom(room)}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onOpenRoom(room)}
        className={`group relative text-left rounded-[22px] overflow-hidden cursor-pointer border border-slate-200 dark:border-white/10 hover:border-fuchsia-500/60 bg-slate-900 transition-all duration-300 ${
          compact ? 'w-[190px] sm:w-[220px] shrink-0 aspect-[3/4]' : 'aspect-[3/4] w-full'
        }`}
      >
        <img
          src={room.hostPhoto || ASSETS.heroStudio}
          alt={room.hostName}
          referrerPolicy="no-referrer"
          loading="lazy"
          className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#090614]/95 via-[#090614]/25 to-[#090614]/45" />

        {/* Top Row: LIVE badge + viewers + Heart */}
        <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={`animate-live-glow inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r ${theme.accentGrad} text-white text-[10px] font-bold uppercase tracking-wide shrink-0 shadow-md`}
            >
              <Radio className="w-2.5 h-2.5" />
              LIVE
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/55 backdrop-blur-md text-white text-[10px] font-mono-num">
              <Eye className="w-2.5 h-2.5" />
              {formatCompact(room.viewersCount)}
            </span>
          </div>
          <button
            onClick={(e) => toggleFavorite(e, room.id)}
            aria-label={isFav ? 'Remove favorite' : 'Add favorite'}
            className="w-8 h-8 rounded-full bg-black/50 backdrop-blur-md flex items-center justify-center text-white hover:scale-110 transition-transform shrink-0"
          >
            <Heart className={`w-3.5 h-3.5 ${isFav ? 'fill-pink-500 text-pink-500' : 'text-white'}`} />
          </button>
        </div>

        {/* Optional Mode Label */}
        {(room.mode === 'pk' || room.mode === 'voice' || room.mode === 'multi_guest') && (
          <div className="absolute top-10 left-2.5">
            <span className="px-2 py-0.5 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-[10px] font-semibold text-amber-300">
              {room.mode === 'pk' ? 'PK Clash' : room.mode === 'voice' ? '20-Seat Voice' : 'Multi-Guest'}
            </span>
          </div>
        )}

        {/* Bottom Frosted Host Info Strip */}
        <div className="absolute bottom-2.5 left-2.5 right-2.5 rounded-2xl bg-black/55 backdrop-blur-md border border-white/12 p-2.5 text-white space-y-1">
          <div className="flex items-center gap-2">
            <div className={`p-[2px] rounded-full bg-gradient-to-tr ${theme.ringGrad} shrink-0`}>
              <img
                src={room.hostPhoto || '/icon.svg'}
                alt={room.hostName}
                className="w-7 h-7 rounded-full object-cover bg-slate-900"
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold truncate">{room.hostName}</div>
              <div className="text-[10px] text-slate-300 font-mono-num truncate">
                ID {displayId} · {room.language}
              </div>
            </div>
          </div>
          <div className="text-[11px] font-medium text-white/95 line-clamp-1">{room.title}</div>
          <div className="flex items-center justify-between text-[10px] text-slate-300">
            <span className="truncate">{room.state || 'India'}</span>
            <span className={room.isDemoShowcase ? 'text-amber-300/90' : 'text-emerald-400 font-semibold'}>
              {room.isDemoShowcase ? 'Showcase' : 'Live DB'}
            </span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Compact Broadcast / Welcome Greeting Strip */}
      {latestNotice && (
        <div className="rounded-2xl bg-white/80 dark:bg-white/[0.06] backdrop-blur-md border border-slate-200 dark:border-white/10 px-4 py-2.5 text-xs flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className={`font-semibold mr-1.5 ${theme.accentText}`}>{latestNotice.title}:</span>
            <span className="text-slate-600 dark:text-slate-300">{latestNotice.body}</span>
          </div>
          <button
            onClick={onDismissNotice}
            className="text-slate-400 hover:text-white shrink-0"
            aria-label="Dismiss notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 1. Smart Search Bar & Layout Controls */}
      <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            id="starlive-home-search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={
              lang === 'hi'
                ? 'नाम, होस्ट ID (6–10 अंक), रूम, भाषा या राज्य खोजें...'
                : 'Search host name, ID (6–10 digits), room, language, or state...'
            }
            className={`w-full min-h-[44px] pl-10 pr-10 rounded-2xl bg-white ${theme.cardDark} border border-slate-200 dark:border-white/12 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/50`}
          />
          {searchQuery && (
            <button
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          <select
            value={langFilter}
            onChange={(e) => onLangFilterChange(e.target.value)}
            aria-label="Filter by language"
            className={`min-h-[44px] px-3 rounded-2xl bg-white ${theme.cardDark} border border-slate-200 dark:border-white/12 text-xs font-medium shrink-0`}
          >
            {INDIAN_LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {l === 'All' ? (lang === 'hi' ? 'सभी भाषा' : 'All Languages') : l}
              </option>
            ))}
          </select>
          <select
            value={stateFilter}
            onChange={(e) => onStateFilterChange(e.target.value)}
            aria-label="Filter by Indian state"
            className={`min-h-[44px] px-3 rounded-2xl bg-white ${theme.cardDark} border border-slate-200 dark:border-white/12 text-xs font-medium shrink-0`}
          >
            {INDIAN_STATES.map((s) => (
              <option key={s} value={s}>
                {s === 'All' ? (lang === 'hi' ? 'सभी राज्य' : 'All States') : s}
              </option>
            ))}
          </select>
          <button
            onClick={() => setGridCols((c) => (c === 2 ? 3 : 2))}
            aria-label="Toggle 2 or 3 column grid"
            className={`min-h-[44px] min-w-[44px] rounded-2xl bg-white ${theme.cardDark} border border-slate-200 dark:border-white/12 flex items-center justify-center shrink-0`}
          >
            {gridCols === 2 ? <Grid3x3 className="w-4 h-4" /> : <Grid2x2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* 2. Top Streamers / Story Circle Row (Screenshot 1 & 2 vibe) */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-display font-bold flex items-center gap-1.5">
            <Sparkles className={`w-4 h-4 ${theme.accentText}`} />
            {lang === 'hi' ? 'टॉप लाइव क्रिएटर्स' : 'Top Live Streamers'}
          </h2>
          <button
            onClick={() => onNavigate('rankings')}
            className={`text-xs font-semibold ${theme.accentText} hover:underline`}
          >
            {lang === 'hi' ? 'सभी देखें' : 'View all'}
          </button>
        </div>
        <div className="flex items-start gap-3.5 overflow-x-auto no-scrollbar pb-1">
          {/* Your Profile / Go Live Circle */}
          <button
            onClick={onOpenGoLive}
            className="flex flex-col items-center gap-1.5 shrink-0 w-[68px]"
          >
            <div className="relative">
              <div className={`w-16 h-16 rounded-full p-[2.5px] bg-gradient-to-tr ${theme.ringGrad}`}>
                <img
                  src={userProfile?.photoURL || ASSETS.heroStudio}
                  alt="Go Live"
                  referrerPolicy="no-referrer"
                  className="w-full h-full rounded-full object-cover bg-slate-900 border-2 border-[#0b0816]"
                />
              </div>
              <span
                className={`absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-gradient-to-r ${theme.accentGrad} text-white flex items-center justify-center border-2 border-[#0b0816]`}
              >
                <Plus className="w-3.5 h-3.5" />
              </span>
            </div>
            <span className="text-[11px] font-medium truncate w-full text-center">
              {lang === 'hi' ? 'लाइव जाएं' : 'Go Live'}
            </span>
          </button>

          {rooms.slice(0, 8).map((r) => (
            <button
              key={`story-${r.id}`}
              onClick={() => onOpenRoom(r)}
              className="flex flex-col items-center gap-1.5 shrink-0 w-[68px] group"
            >
              <div className="relative">
                <div className={`w-16 h-16 rounded-full p-[2.5px] bg-gradient-to-tr ${theme.ringGrad} group-hover:scale-105 transition-transform`}>
                  <img
                    src={r.hostPhoto || ASSETS.heroStudio}
                    alt={r.hostName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full rounded-full object-cover bg-slate-900 border-2 border-white dark:border-[#0b0816]"
                  />
                </div>
                <span
                  className={`absolute -bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-[1px] rounded-full bg-gradient-to-r ${theme.accentGrad} text-white text-[9px] font-bold uppercase shadow`}
                >
                  LIVE
                </span>
              </div>
              <span className="text-[11px] font-medium truncate w-full text-center">
                {r.hostName.split(' ')[0]}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* 3. Auto-Sliding HD Hero Banner Carousel */}
      {!voiceModeOnly && (
        <section
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          className={`relative rounded-[28px] overflow-hidden border border-slate-200 dark:border-white/12 min-h-[210px] sm:min-h-[250px] flex items-end ${theme.glowShadow}`}
        >
          <img
            src={activeSlide.image}
            alt={activeSlide.title}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover transition-all duration-700"
          />
          <div className={`absolute inset-0 bg-gradient-to-tr ${theme.accentGrad} opacity-35 mix-blend-multiply`} />
          <div className="absolute inset-0 bg-gradient-to-t from-[#090614]/95 via-[#090614]/50 to-transparent" />

          <div className="relative z-10 p-5 sm:p-7 w-full flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="max-w-lg space-y-2">
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-gradient-to-r ${theme.accentGrad} text-white text-[10px] font-bold tracking-wider uppercase`}>
                <Flame className="w-3 h-3" /> {activeSlide.tag}
              </span>
              <h1 className="text-2xl sm:text-4xl font-display font-bold text-white leading-tight [text-wrap:balance]">
                {activeSlide.title}
              </h1>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed line-clamp-2">
                {activeSlide.subtitle}
              </p>
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  onClick={activeSlide.onClick}
                  className={`min-h-[42px] px-5 rounded-full bg-gradient-to-r ${theme.accentGrad} text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-lg hover:opacity-95 transition-opacity`}
                >
                  <Video className="w-3.5 h-3.5" /> {activeSlide.cta}
                </button>
                <button
                  onClick={onClaimDaily}
                  className="min-h-[42px] px-4 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Gift className="w-3.5 h-3.5 text-amber-300" />
                  {claimedToday
                    ? lang === 'hi'
                      ? 'क्लेम हो गया'
                      : 'Claimed'
                    : lang === 'hi'
                      ? 'डेली रिवॉर्ड'
                      : 'Daily Bonus'}
                </button>
              </div>
            </div>

            {/* Carousel Controls & Dots */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => setSlideIdx((i) => (i - 1 + slides.length) % slides.length)}
                aria-label="Previous slide"
                className="w-8 h-8 rounded-full bg-black/45 backdrop-blur-md border border-white/15 text-white flex items-center justify-center"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-1.5">
                {slides.map((s, idx) => (
                  <button
                    key={s.id}
                    onClick={() => setSlideIdx(idx)}
                    aria-label={`Go to slide ${idx + 1}`}
                    className={`h-1.5 rounded-full transition-all ${
                      slideIdx === idx ? 'w-5 bg-white' : 'w-1.5 bg-white/40'
                    }`}
                  />
                ))}
              </div>
              <button
                onClick={() => setSlideIdx((i) => (i + 1) % slides.length)}
                aria-label="Next slide"
                className="w-8 h-8 rounded-full bg-black/45 backdrop-blur-md border border-white/15 text-white flex items-center justify-center"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* 4. Explore Categories Icon Row (Screenshot 2 inspired) */}
      <section className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
        {quickExplore.map((cat) => {
          const Icon = cat.icon;
          return (
            <button
              key={cat.id}
              onClick={() => {
                if (cat.id === 'voice' || cat.id === 'multi') setActiveTab('voice');
                else if (cat.id === 'pk') onSearchChange('PK');
                else if (cat.id === 'music') onSearchChange('Music');
                else if (cat.id === 'game') {
                  const pk = rooms.find((r) => r.mode === 'pk');
                  if (pk) onOpenRoom(pk);
                } else {
                  setActiveTab('for_you');
                  onSearchChange('');
                }
              }}
              className={`rounded-2xl bg-white ${theme.cardDark} border border-slate-200 dark:border-white/10 hover:border-fuchsia-500/40 p-3 flex flex-col items-center gap-1.5 transition-colors`}
            >
              <span className={`w-10 h-10 rounded-xl bg-gradient-to-br ${cat.grad} text-white flex items-center justify-center shadow-sm`}>
                <Icon className="w-4.5 h-4.5" />
              </span>
              <span className="text-[11px] font-semibold truncate">{cat.label}</span>
            </button>
          );
        })}
      </section>

      {/* 5. Category Tabs (आपके लिए / लोकप्रिय / नए होस्ट / ट्रेंडिंग / भारत / फॉलोइंग / वॉइस रूम) */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
        {categoryTabs.map((ct) => {
          const active = activeTab === ct.id;
          return (
            <button
              key={ct.id}
              onClick={() => setActiveTab(ct.id)}
              className={`min-h-[38px] px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
                active
                  ? `bg-gradient-to-r ${theme.accentGrad} text-white shadow-md`
                  : `bg-white ${theme.cardDark} border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white`
              }`}
            >
              {ct.label}
            </button>
          );
        })}
      </div>

      {/* Real DB vs Showcase Notice Line */}
      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 px-0.5">
        <span>
          {realCount > 0
            ? `${realCount} Live DB · ${rooms.length - realCount} Showcase`
            : lang === 'hi'
              ? 'लाइव रूम (कोई लाइव होने पर रियल-टाइम यहाँ दिखेगा)'
              : 'Live feeds show real rooms first, followed by Showcase previews'}
        </span>
        <span className="font-mono-num">{filteredRooms.length} rooms</span>
      </div>

      {/* 6. Trending Horizontal Strip (on For You without active search) */}
      {activeTab === 'for_you' && !searchQuery && !voiceModeOnly && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-display font-bold flex items-center gap-1.5">
              <Flame className="w-4 h-4 text-rose-500" />
              {lang === 'hi' ? 'हॉट और ट्रेंडिंग लाइव' : 'Trending & Hot Live'}
            </h2>
            <button
              onClick={() => setActiveTab('trending')}
              className={`text-xs font-semibold ${theme.accentText} inline-flex items-center gap-0.5`}
            >
              {lang === 'hi' ? 'और देखें' : 'See all'} <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
            {trendingStrip.map((r) => renderLiveCard(r, true))}
          </div>
        </section>
      )}

      {/* 7. Main Live Stream Grid (2-col default, toggleable to 3-col!) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-display font-bold flex items-center gap-1.5">
            <Compass className={`w-4 h-4 ${theme.accentText}`} />
            {categoryTabs.find((c) => c.id === activeTab)?.label}
          </h2>
          <button
            onClick={() => onNavigate('ecosystem')}
            className="text-xs font-semibold text-amber-500 inline-flex items-center gap-1"
          >
            <Crown className="w-3.5 h-3.5" /> {lang === 'hi' ? 'होस्ट बनें' : 'Become Host'}
          </button>
        </div>

        {loadingRooms ? (
          <div className={`grid gap-3 ${gridCols === 3 ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4' : 'grid-cols-2 lg:grid-cols-4'}`}>
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="aspect-[3/4] rounded-[22px] skeleton-shimmer border border-white/10" />
            ))}
          </div>
        ) : filteredRooms.length > 0 ? (
          <div
            className={`grid gap-3 sm:gap-4 ${
              gridCols === 3
                ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'
                : 'grid-cols-2 md:grid-cols-3 lg:grid-cols-4'
            }`}
          >
            {filteredRooms.map((room) => renderLiveCard(room))}
          </div>
        ) : (
          <div className={`rounded-3xl bg-white ${theme.cardDark} border border-slate-200 dark:border-white/10 p-10 text-center space-y-3`}>
            <Radio className="w-8 h-8 text-violet-400 mx-auto" />
            <div className="text-sm font-semibold">
              {activeTab === 'following'
                ? lang === 'hi'
                  ? 'अभी आपने कोई लाइव रूम पसंदीदा (Heart) नहीं किया है।'
                  : 'Tap the heart icon on any live card to save it here.'
                : lang === 'hi'
                  ? 'इस फ़िल्टर से मेल खाने वाला कोई लाइव रूम नहीं मिला।'
                  : 'No live rooms match your current filter.'}
            </div>
            <button
              onClick={() => {
                setActiveTab('for_you');
                onSearchChange('');
                onLangFilterChange('All');
                onStateFilterChange('All');
              }}
              className={`min-h-[40px] px-5 rounded-full bg-gradient-to-r ${theme.accentGrad} text-white text-xs font-semibold`}
            >
              {lang === 'hi' ? 'सभी लाइव रूम देखें' : 'Reset Filters'}
            </button>
          </div>
        )}
      </section>

      {/* 8. Featured Events Strip (real Firestore events) */}
      {events.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-display font-bold flex items-center gap-1.5">
              <Trophy className="w-4 h-4 text-amber-400" />
              {lang === 'hi' ? 'खास इवेंट्स और प्रतियोगिताएँ' : 'Featured Events'}
            </h2>
            <button onClick={() => onNavigate('social')} className={`text-xs font-semibold ${theme.accentText}`}>
              {lang === 'hi' ? 'सभी देखें' : 'View all'}
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {events.slice(0, 3).map((ev) => (
              <div
                key={ev.id}
                className={`rounded-2xl bg-white ${theme.cardDark} border border-slate-200 dark:border-white/10 p-4 space-y-1`}
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="uppercase font-bold text-amber-400">{ev.cadence}</span>
                  <span className="font-mono-num text-emerald-400 font-semibold">{ev.prizeLabel}</span>
                </div>
                <div className="text-sm font-semibold">{ev.title}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">{ev.description}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 9. Premium Transparency Footer Strip */}
      <div
        className={`rounded-3xl bg-white ${theme.cardDark} border border-slate-200 dark:border-white/10 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4`}
      >
        <div>
          <div className="text-sm font-display font-bold">
            {lang === 'hi' ? '100% पारदर्शिता · सुरक्षित 1 नंबर = 1 ID' : '100% Transparency · Protected 1 Number = 1 ID'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {lang === 'hi'
              ? 'आपका अकाउंट, मोबाइल नंबर और OTP हमेशा सुरक्षित रहते हैं। केवल आपको ही अपनी निजी जानकारी दिखती है।'
              : 'Your account, mobile number, and OTP are always protected. Only you can view your private information.'}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            onClick={() => onNavigate('wallet')}
            className={`min-h-[40px] px-4 rounded-full bg-gradient-to-r ${theme.accentGrad} text-white text-xs font-semibold`}
          >
            {lang === 'hi' ? 'वॉलेट व निकासी' : 'Wallet & Payouts'}
          </button>
          <button
            onClick={() => onNavigate('profile')}
            className="min-h-[40px] px-4 rounded-full border border-slate-300 dark:border-white/15 text-xs font-semibold"
          >
            {lang === 'hi' ? 'सुरक्षा केंद्र' : 'Security Center'}
          </button>
        </div>
      </div>
    </div>
  );
};

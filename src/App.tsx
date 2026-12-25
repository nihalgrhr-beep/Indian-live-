import {useEffect, useMemo, useState} from 'react';
import {
  Bell,
  Building2,
  Check,
  Coins,
  Compass,
  Home,
  MessageCircle,
  Mic,
  Moon,
  Palette,
  Plus,
  Search,
  Shield,
  Sun,
  Trophy,
  User,
  Users,
  Video,
  Wallet,
  X,
} from 'lucide-react';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import {db} from './lib/firebase';
import {useAuth} from './context/AuthContext';
import {ASSETS, t} from './lib/i18n';
import {INDIAN_LANGUAGES, INDIAN_STATES, SHOWCASE_ROOMS} from './lib/catalog';
import type {
  AppEvent,
  AppView,
  BroadcastNotice,
  LiveRoom,
  RoomMode,
  SystemConfig,
  UserProfile,
} from './lib/types';
import {HOME_THEMES, HomeView, type HomeThemeId} from './components/HomeView';
import {LiveRoomModal} from './components/LiveRoomModal';
import {WalletView} from './components/WalletView';
import {RankingsView, SocialView} from './components/SocialAndRankView';
import {EcosystemView} from './components/EcosystemView';
import {ProfileView} from './components/ProfileView';
import {AdminPanel} from './components/AdminPanel';
import {OfflineIndicator, PWAInstallButton} from './components/PWAInstallButton';

export default function App() {
  const {
    user,
    profile,
    isAdmin,
    lang,
    setLang,
    darkMode,
    toggleDarkMode,
    signIn,
    toast,
    notify,
    claimDailyReward,
  } = useAuth();

  const [view, setView] = useState<AppView>('home');
  const [liveRooms, setLiveRooms] = useState<LiveRoom[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [events, setEvents] = useState<AppEvent[]>([]);
  const [homeTheme, setHomeTheme] = useState<HomeThemeId>(() => {
    try {
      const saved = localStorage.getItem('starlive_home_theme') as HomeThemeId | null;
      return saved && saved in HOME_THEMES ? saved : 'purple';
    } catch {
      return 'purple';
    }
  });
  const [showThemePicker, setShowThemePicker] = useState(false);
  const [activeRoom, setActiveRoom] = useState<{room: LiveRoom; broadcaster: boolean} | null>(null);
  const [showGoLive, setShowGoLive] = useState(false);
  const [goTitle, setGoTitle] = useState('');
  const [goMode, setGoMode] = useState<RoomMode>('video');
  const [goLang, setGoLang] = useState('Hindi');
  const [goState, setGoState] = useState('Maharashtra');
  const [goVisibility, setGoVisibility] = useState<'public' | 'vip' | 'private'>('public');

  const [searchQuery, setSearchQuery] = useState('');
  const [langFilter, setLangFilter] = useState('All');
  const [stateFilter, setStateFilter] = useState('All');
  const [sysConfig, setSysConfig] = useState<SystemConfig>({
    maintenanceMode: false,
    liveEnabled: true,
    bannerText: '',
  });
  const [latestNotice, setLatestNotice] = useState<BroadcastNotice | null>(null);
  const [lookedUpUser, setLookedUpUser] = useState<UserProfile | null>(null);

  const theme = HOME_THEMES[homeTheme];

  const selectHomeTheme = (next: HomeThemeId) => {
    setHomeTheme(next);
    try {
      localStorage.setItem('starlive_home_theme', next);
    } catch {
      // ignore storage quota errors
    }
  };

  const focusHomeSearch = () => {
    setView('home');
    window.setTimeout(() => {
      const el = document.getElementById('starlive-home-search');
      if (el) {
        el.scrollIntoView({behavior: 'smooth', block: 'center'});
        el.focus();
      }
    }, 60);
  };

  const loadRooms = async () => {
    try {
      const snap = await getDocs(
        query(collection(db, 'rooms'), where('status', '==', 'live'), limit(30))
      );
      setLiveRooms(snap.docs.map((d) => ({id: d.id, ...(d.data() as Omit<LiveRoom, 'id'>)})));
    } catch {
      setLiveRooms([]);
    } finally {
      setLoadingRooms(false);
    }
  };

  const lookupUserByNumericId = async (numericId: string) => {
    const clean = numericId.replace(/\D/g, '');
    if (clean.length < 6) return;
    try {
      const snap = await getDocs(
        query(collection(db, 'users'), where('numericId', '==', clean), where('status', '==', 'active'), limit(1))
      );
      setLookedUpUser(snap.empty ? null : (snap.docs[0].data() as UserProfile));
    } catch {
      setLookedUpUser(null);
    }
  };

  useEffect(() => {
    loadRooms();
    // Load global system config, latest broadcast notice, and featured events once
    getDoc(doc(db, 'config', 'system'))
      .then((snap) => {
        if (snap.exists()) {
          setSysConfig((prev) => ({...prev, ...(snap.data() as Partial<SystemConfig>)}));
        }
      })
      .catch(() => {});
    getDocs(query(collection(db, 'broadcasts'), orderBy('createdAt', 'desc'), limit(1)))
      .then((snap) => {
        if (!snap.empty) {
          setLatestNotice({id: snap.docs[0].id, ...(snap.docs[0].data() as BroadcastNotice)});
        }
      })
      .catch(() => {});
    getDocs(query(collection(db, 'events'), orderBy('createdAt', 'desc'), limit(6)))
      .then((snap) => {
        setEvents(snap.docs.map((d) => ({id: d.id, ...(d.data() as Omit<AppEvent, 'id'>)})));
      })
      .catch(() => {
        setEvents([]);
      });

    // Support shared profile deep link: /?u=<numericId>
    const params = new URLSearchParams(window.location.search);
    const sharedUid = params.get('u');
    if (sharedUid) {
      lookupUserByNumericId(sharedUid);
    }
  }, []);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (/^[0-9]{6,10}$/.test(trimmed)) {
      lookupUserByNumericId(trimmed);
    } else if (!new URLSearchParams(window.location.search).get('u')) {
      setLookedUpUser(null);
    }
  }, [searchQuery]);

  const allRooms = useMemo(() => {
    return [...liveRooms, ...SHOWCASE_ROOMS];
  }, [liveRooms]);

  const startBroadcast = async () => {
    if (!user || !profile) {
      signIn();
      return;
    }
    if ((sysConfig.maintenanceMode || !sysConfig.liveEnabled) && !isAdmin) {
      notify(
        lang === 'hi'
          ? 'सिस्टम मेंटेनेंस के कारण नया लाइव अभी अस्थायी रूप से बंद है।'
          : 'Starting new live streams is temporarily paused for maintenance.',
        'error'
      );
      return;
    }
    if (profile.status === 'banned' || profile.accountLocked) {
      notify(
        lang === 'hi'
          ? 'आपका अकाउंट लॉक या प्रतिबंधित है। लाइव शुरू नहीं किया जा सकता।'
          : 'Your account is locked or restricted from going live.',
        'error'
      );
      return;
    }
    const title = goTitle.trim() || `${profile.displayName}'s Live Room`;
    try {
      const docRef = await addDoc(collection(db, 'rooms'), {
        hostId: user.uid,
        hostName: (profile.displayName || 'StarLive Host').slice(0, 60),
        hostPhoto: profile.photoURL || ASSETS.heroStudio,
        title: title.slice(0, 100),
        mode: goMode,
        visibility: goVisibility,
        hasPassword: goVisibility === 'private',
        language: goLang,
        state: goState,
        theme: 'obsidian',
        category: goMode === 'pk' ? 'PK Battle' : goMode === 'voice' ? 'Voice Room' : 'Live Video',
        viewersCount: 1,
        likesCount: 0,
        giftDiamonds: 0,
        pkActive: goMode === 'pk',
        pkOpponentName: 'Challenger',
        pkScoreA: 0,
        pkScoreB: 0,
        status: 'live',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const created: LiveRoom = {
        id: docRef.id,
        hostId: user.uid,
        hostName: profile.displayName || 'StarLive Host',
        hostPhoto: profile.photoURL || ASSETS.heroStudio,
        title,
        mode: goMode,
        visibility: goVisibility,
        hasPassword: goVisibility === 'private',
        language: goLang,
        state: goState,
        viewersCount: 1,
        likesCount: 0,
        giftDiamonds: 0,
        pkActive: goMode === 'pk',
        status: 'live',
      };
      setShowGoLive(false);
      setGoTitle('');
      setActiveRoom({room: created, broadcaster: true});
      loadRooms();
    } catch {
      notify(lang === 'hi' ? 'लाइव शुरू करने में समस्या आई।' : 'Could not start live room.', 'error');
    }
  };

  const today = new Date().toISOString().slice(0, 10);
  const claimedToday = profile?.lastClaimDate === today;

  const navItems: {id: AppView; label: string; icon: React.ElementType}[] = [
    {id: 'home', label: t(lang, 'home'), icon: Home},
    {id: 'voice', label: t(lang, 'voice'), icon: Mic},
    {id: 'social', label: t(lang, 'social'), icon: Users},
    {id: 'rankings', label: t(lang, 'rankings'), icon: Trophy},
    {id: 'wallet', label: t(lang, 'wallet'), icon: Wallet},
    {id: 'ecosystem', label: t(lang, 'ecosystem'), icon: Building2},
    {id: 'profile', label: t(lang, 'profile'), icon: User},
    ...(isAdmin ? [{id: 'admin' as AppView, label: t(lang, 'admin'), icon: Shield}] : []),
  ];

  return (
    <div
      className={`relative min-h-screen bg-[#f6f5fa] ${theme.pageBgDark} text-slate-900 dark:text-slate-100 overflow-x-clip`}
    >
      {/* Subtle Ambient Radial Glow Backdrop (dark mode only) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-0 hidden dark:block opacity-45"
        style={{
          backgroundImage:
            homeTheme === 'blue'
              ? 'radial-gradient(600px circle at 15% 5%, rgba(56,189,248,0.18), transparent 60%), radial-gradient(700px circle at 85% 20%, rgba(79,70,229,0.2), transparent 60%)'
              : homeTheme === 'pink'
                ? 'radial-gradient(600px circle at 15% 5%, rgba(236,72,153,0.22), transparent 60%), radial-gradient(700px circle at 85% 20%, rgba(168,85,247,0.2), transparent 60%)'
                : homeTheme === 'black'
                  ? 'radial-gradient(600px circle at 15% 5%, rgba(244,63,94,0.16), transparent 60%), radial-gradient(700px circle at 85% 25%, rgba(245,158,11,0.12), transparent 60%)'
                  : 'radial-gradient(650px circle at 12% 4%, rgba(139,92,246,0.26), transparent 60%), radial-gradient(700px circle at 88% 18%, rgba(236,72,153,0.2), transparent 60%)',
        }}
      />

      {/* Global Top Bar (frosted glass, single-line) */}
      <header className="sticky top-0 z-30 h-14 lg:h-16 bg-white/85 dark:bg-[#0b0816]/80 backdrop-blur-xl border-b border-slate-200/80 dark:border-white/10">
        <div className="max-w-7xl mx-auto h-full px-3 sm:px-4 lg:px-6 flex items-center justify-between gap-2 sm:gap-4">
          {/* Left: StarLive Brand */}
          <button
            onClick={() => setView('home')}
            className="text-lg sm:text-xl font-display font-bold tracking-tight whitespace-nowrap shrink-0 flex items-center gap-1"
          >
            <span className={`bg-gradient-to-r ${theme.accentGrad} bg-clip-text text-transparent`}>
              StarLive
            </span>
            <span className="text-amber-400 text-base">★</span>
          </button>

          {/* Center: Desktop Quick Navigation */}
          <nav className="hidden lg:flex items-center gap-5 text-sm font-medium text-slate-600 dark:text-slate-300">
            {[
              {id: 'home' as AppView, label: lang === 'hi' ? 'डिस्कवर' : 'Discover'},
              {id: 'voice' as AppView, label: t(lang, 'voice')},
              {id: 'social' as AppView, label: lang === 'hi' ? 'फॉलोइंग' : 'Following'},
              {id: 'rankings' as AppView, label: t(lang, 'rankings')},
              {id: 'wallet' as AppView, label: t(lang, 'wallet')},
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => setView(item.id)}
                className={`relative py-1 whitespace-nowrap shrink-0 transition-colors ${
                  view === item.id
                    ? `${theme.accentText} font-semibold`
                    : 'hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {item.label}
                {view === item.id && (
                  <span
                    className={`absolute -bottom-1 left-0 right-0 h-0.5 rounded-full bg-gradient-to-r ${theme.accentGrad}`}
                  />
                )}
              </button>
            ))}
          </nav>

          {/* Right: Action Icons + Language + Theme Customizer + Primary CTA */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              onClick={focusHomeSearch}
              aria-label={lang === 'hi' ? 'खोजें' : 'Search'}
              className="w-9 h-9 rounded-full flex items-center justify-center text-slate-600 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
            >
              <Search className="w-[18px] h-[18px]" />
            </button>
            <button
              onClick={() => setView('social')}
              aria-label={lang === 'hi' ? 'संदेश' : 'Messages'}
              className="hidden sm:flex w-9 h-9 rounded-full items-center justify-center text-slate-600 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
            >
              <MessageCircle className="w-[18px] h-[18px]" />
            </button>
            <button
              onClick={() => setView('profile')}
              aria-label={lang === 'hi' ? 'सूचनाएँ' : 'Notifications'}
              className="relative w-9 h-9 rounded-full flex items-center justify-center text-slate-600 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
            >
              <Bell className="w-[18px] h-[18px]" />
              {latestNotice && (
                <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-pink-500 ring-2 ring-white dark:ring-[#0b0816]" />
              )}
            </button>
            <button
              onClick={() => setLang(lang === 'hi' ? 'en' : 'hi')}
              aria-label="Toggle language"
              className="h-9 px-2 rounded-full text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 whitespace-nowrap shrink-0 transition-colors"
            >
              {lang === 'hi' ? 'EN' : 'हि'}
            </button>

            {/* Theme Customizer Popover Trigger */}
            <div className="relative">
              <button
                onClick={() => setShowThemePicker((p) => !p)}
                aria-label={lang === 'hi' ? 'थीम बदलें' : 'Customize theme'}
                className={`w-9 h-9 rounded-full flex items-center justify-center border transition-colors ${
                  showThemePicker
                    ? `${theme.accentSoft} ${theme.accentText}`
                    : 'border-transparent text-slate-600 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10'
                }`}
              >
                <Palette className="w-[18px] h-[18px]" />
              </button>
              {showThemePicker && (
                <>
                  <button
                    aria-label="Close theme menu"
                    onClick={() => setShowThemePicker(false)}
                    className="fixed inset-0 z-40 cursor-default"
                  />
                  <div
                    className={`absolute right-0 mt-2 w-56 z-50 rounded-2xl bg-white ${theme.cardDark} backdrop-blur-xl border border-slate-200 dark:border-white/12 shadow-2xl p-3 space-y-2.5`}
                  >
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 px-1">
                      {lang === 'hi' ? 'रंग थीम चुनें' : 'Choose Theme Palette'}
                    </div>
                    <div className="space-y-1">
                      {(Object.keys(HOME_THEMES) as HomeThemeId[]).map((id) => {
                        const opt = HOME_THEMES[id];
                        const selected = homeTheme === id;
                        return (
                          <button
                            key={id}
                            onClick={() => {
                              selectHomeTheme(id);
                              setShowThemePicker(false);
                            }}
                            className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between text-xs font-medium transition-colors ${
                              selected
                                ? `${opt.accentSoft} border text-slate-900 dark:text-white`
                                : 'hover:bg-slate-100 dark:hover:bg-white/8 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            <span className="flex items-center gap-2.5">
                              <span
                                className={`w-4 h-4 rounded-full bg-gradient-to-br ${opt.accentGrad} ring-2 ring-white/30`}
                              />
                              <span>{opt.label}</span>
                            </span>
                            {selected && <Check className="w-3.5 h-3.5" />}
                          </button>
                        );
                      })}
                    </div>
                    <div className="border-t border-slate-200 dark:border-white/10 pt-2">
                      <button
                        onClick={toggleDarkMode}
                        className="w-full px-2.5 py-2 rounded-xl flex items-center justify-between text-xs font-medium hover:bg-slate-100 dark:hover:bg-white/8"
                      >
                        <span className="flex items-center gap-2">
                          {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
                          <span>{darkMode ? (lang === 'hi' ? 'लाइट मोड' : 'Light Mode') : (lang === 'hi' ? 'डार्क मोड' : 'Dark Mode')}</span>
                        </span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

            <PWAInstallButton lang={lang} compact apkUrl={sysConfig.apkDownloadUrl} />

            {user ? (
              <button
                onClick={() => setShowGoLive(true)}
                className={`hidden sm:inline-flex min-h-[38px] px-3.5 rounded-full bg-gradient-to-r ${theme.accentGrad} ${theme.glowShadow} text-white text-xs font-semibold items-center gap-1.5 whitespace-nowrap shrink-0 hover:brightness-110 transition`}
              >
                <Video className="w-3.5 h-3.5" />
                <span>{t(lang, 'goLive')}</span>
              </button>
            ) : (
              <button
                onClick={signIn}
                className={`min-h-[36px] px-3.5 rounded-full bg-gradient-to-r ${theme.accentGrad} ${theme.glowShadow} text-white text-xs font-semibold whitespace-nowrap shrink-0 hover:brightness-110 transition`}
              >
                {t(lang, 'signIn')}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Layout: Sidebar on Desktop + Expansive Content Area */}
      <div className="relative z-10 max-w-7xl mx-auto px-3 sm:px-4 lg:px-6 pt-4 sm:pt-5 pb-28 lg:pb-12 flex gap-6">
        <aside className="hidden lg:flex flex-col w-56 shrink-0 space-y-5">
          <div className={`rounded-3xl bg-white/80 ${theme.cardDark} backdrop-blur-xl border border-slate-200/80 dark:border-white/10 p-2.5 space-y-1`}>
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setView(item.id)}
                  className={`w-full min-h-[42px] px-3.5 rounded-2xl flex items-center gap-3 text-sm font-medium transition-all whitespace-nowrap ${
                    active
                      ? `bg-gradient-to-r ${theme.accentGrad} text-white shadow-md font-semibold`
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/8 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className={`rounded-3xl bg-white/80 ${theme.cardDark} backdrop-blur-xl border border-slate-200/80 dark:border-white/10 p-3.5 space-y-3`}>
            {profile && (
              <button
                onClick={() => setView('wallet')}
                className="w-full rounded-2xl bg-slate-100/90 dark:bg-white/[0.05] border border-slate-200/80 dark:border-white/10 p-3 text-left hover:border-violet-500/40 transition-colors"
              >
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{t(lang, 'coins')}</div>
                <div className="text-lg font-bold font-mono-num text-amber-500 flex items-center gap-1.5 mt-0.5">
                  <Coins className="w-4 h-4" /> {profile.coins.toLocaleString('en-IN')}
                </div>
              </button>
            )}
            <div className="flex items-center gap-2">
              <button
                onClick={() => setLang(lang === 'hi' ? 'en' : 'hi')}
                className="flex-1 min-h-[38px] rounded-2xl border border-slate-200 dark:border-white/12 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-white/8"
              >
                {lang === 'hi' ? 'English' : 'हिन्दी'}
              </button>
              <button
                onClick={toggleDarkMode}
                aria-label="Toggle dark mode"
                className="min-h-[38px] min-w-[38px] rounded-2xl border border-slate-200 dark:border-white/12 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/8"
              >
                {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>
            <PWAInstallButton lang={lang} apkUrl={sysConfig.apkDownloadUrl} />
          </div>
        </aside>

        {/* Main Content Canvas */}
        <main className="flex-1 min-w-0">
          {(sysConfig.maintenanceMode || sysConfig.bannerText) && (
            <div className="mb-4 rounded-xl bg-amber-500/12 border border-amber-500/35 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
              <span>
                {sysConfig.maintenanceMode && <strong className="mr-1.5">[Maintenance Mode]</strong>}
                {sysConfig.bannerText ||
                  (lang === 'hi'
                    ? 'सिस्टम मेंटेनेंस जारी है। कुछ सुविधाएँ अस्थायी रूप से सीमित हो सकती हैं।'
                    : 'Scheduled maintenance is active. Some live features may be temporarily paused.')}
              </span>
            </div>
          )}

          {lookedUpUser && (
            <div className={`mb-4 rounded-2xl bg-white/90 ${theme.cardDark} backdrop-blur-xl border border-emerald-500/40 p-4 flex items-center justify-between gap-4 text-xs`}>
              <div className="flex items-center gap-3">
                <img
                  src={lookedUpUser.photoURL || '/icon.svg'}
                  alt={lookedUpUser.displayName}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-full object-cover bg-slate-900 ring-2 ring-emerald-500/50"
                />
                <div>
                  <div className="font-semibold text-sm">{lookedUpUser.displayName}</div>
                  <div className="text-slate-500 dark:text-slate-400 font-mono-num">
                    ID {lookedUpUser.numericId} · {lookedUpUser.role} · {lookedUpUser.language || 'Hindi'}
                    {lookedUpUser.phoneVerified ? ' · OTP Verified' : ''}
                  </div>
                </div>
              </div>
              <button
                onClick={() => {
                  setLookedUpUser(null);
                  setSearchQuery('');
                  if (window.location.search.includes('u=')) {
                    window.history.replaceState({}, '', window.location.pathname);
                  }
                }}
                className="min-h-[34px] px-3 rounded-xl border border-slate-300 dark:border-white/15 font-semibold"
              >
                {lang === 'hi' ? 'बंद करें' : 'Close'}
              </button>
            </div>
          )}

          {lookedUpUser && (
            <div className={`mb-4 rounded-2xl bg-white/90 ${theme.cardDark} backdrop-blur-xl border border-emerald-500/40 p-4 flex items-center justify-between gap-4 text-xs`}>
              <div className="flex items-center gap-3">
                <img
                  src={lookedUpUser.photoURL || '/icon.svg'}
                  alt={lookedUpUser.displayName}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-full object-cover bg-slate-900 ring-2 ring-emerald-500/50"
                />
                <div>
                  <div className="font-semibold text-sm">{lookedUpUser.displayName}</div>
                  <div className="text-slate-500 dark:text-slate-400 font-mono-num">
                    ID {lookedUpUser.numericId} · {lookedUpUser.role} · {lookedUpUser.language || 'Hindi'}
                    {lookedUpUser.phoneVerified ? ' · OTP Verified' : ''}
                  </div>
                </div>
              </div>
              <button
                onClick={() => {
                  setLookedUpUser(null);
                  setSearchQuery('');
                  if (window.location.search.includes('u=')) {
                    window.history.replaceState({}, '', window.location.pathname);
                  }
                }}
                className="min-h-[34px] px-3 rounded-xl border border-slate-300 dark:border-white/15 font-semibold"
              >
                {lang === 'hi' ? 'बंद करें' : 'Close'}
              </button>
            </div>
          )}

          {(view === 'home' || view === 'voice') && (
            <HomeView
              lang={lang}
              theme={theme}
              userProfile={profile}
              rooms={allRooms}
              loadingRooms={loadingRooms}
              events={events}
              latestNotice={latestNotice}
              onDismissNotice={() => setLatestNotice(null)}
              claimedToday={claimedToday}
              onClaimDaily={claimDailyReward}
              onOpenRoom={(room) => setActiveRoom({room, broadcaster: room.hostId === user?.uid})}
              onOpenGoLive={() => setShowGoLive(true)}
              onNavigate={setView}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              langFilter={langFilter}
              onLangFilterChange={setLangFilter}
              stateFilter={stateFilter}
              onStateFilterChange={setStateFilter}
              voiceModeOnly={view === 'voice'}
            />
          )}

          {view === 'social' && <SocialView />}
          {view === 'rankings' && <RankingsView />}
          {view === 'wallet' && <WalletView />}
          {view === 'ecosystem' && <EcosystemView />}
          {view === 'profile' && <ProfileView />}
          {view === 'admin' && isAdmin && <AdminPanel />}
        </main>
      </div>

      {/* Mobile Fixed 5-Item Frosted Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/90 dark:bg-[#0f0b1e]/92 backdrop-blur-xl border-t border-slate-200/80 dark:border-white/12 grid grid-cols-5 items-center px-1 pb-[env(safe-area-inset-bottom)]">
        {[
          {id: 'home' as AppView, label: lang === 'hi' ? 'होम' : 'Home', icon: Home},
          {id: 'voice' as AppView, label: lang === 'hi' ? 'डिस्कवर' : 'Discover', icon: Compass},
          {id: 'go' as const, label: lang === 'hi' ? 'लाइव' : 'Create Live', icon: Plus},
          {id: 'social' as AppView, label: lang === 'hi' ? 'संदेश' : 'Messages', icon: MessageCircle},
          {id: 'profile' as AppView, label: lang === 'hi' ? 'प्रोफाइल' : 'Profile', icon: User},
        ].map((item) => {
          const Icon = item.icon;
          if (item.id === 'go') {
            return (
              <button
                key="go"
                onClick={() => setShowGoLive(true)}
                aria-label="Create Live"
                className="flex flex-col items-center justify-center min-h-[44px] -mt-5"
              >
                <span
                  className={`w-13 h-13 rounded-full bg-gradient-to-br ${theme.accentGrad} ${theme.glowShadow} text-white flex items-center justify-center ring-4 ring-white dark:ring-[#0b0816] active:scale-95 transition-transform`}
                >
                  <Plus className="w-6 h-6 stroke-[2.5]" />
                </span>
                <span className={`text-[10px] font-semibold mt-0.5 truncate ${theme.accentText}`}>
                  {lang === 'hi' ? 'लाइव' : 'Live'}
                </span>
              </button>
            );
          }
          const active = view === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setView(item.id)}
              className={`flex flex-col items-center justify-center min-h-[44px] transition-colors ${
                active ? theme.accentText : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-semibold mt-0.5 truncate max-w-[64px]">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Go Live Launcher Modal */}
      {showGoLive && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-display font-bold">
                {lang === 'hi' ? 'अपना लाइव रूम शुरू करें' : 'Start Your Live Room'}
              </h2>
              <button onClick={() => setShowGoLive(false)} className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              value={goTitle}
              onChange={(e) => setGoTitle(e.target.value)}
              placeholder={lang === 'hi' ? 'लाइव टाइटल लिखें...' : 'Enter live stream title...'}
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15 text-sm"
            />
            <div className="grid grid-cols-2 gap-3 text-xs">
              <select
                value={goMode}
                onChange={(e) => setGoMode(e.target.value as RoomMode)}
                className="min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15"
              >
                <option value="video">HD Video Live</option>
                <option value="voice">20-Seat Voice Room</option>
                <option value="pk">PK Battle Mode</option>
                <option value="multi_guest">Multi-Guest Room</option>
              </select>
              <select
                value={goVisibility}
                onChange={(e) => setGoVisibility(e.target.value as 'public' | 'vip' | 'private')}
                className="min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15"
              >
                <option value="public">Public Room</option>
                <option value="vip">VIP Only</option>
                <option value="private">Private (Password)</option>
              </select>
              <select
                value={goLang}
                onChange={(e) => setGoLang(e.target.value)}
                className="min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15"
              >
                {INDIAN_LANGUAGES.filter((l) => l !== 'All').map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
              <select
                value={goState}
                onChange={(e) => setGoState(e.target.value)}
                className="min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15"
              >
                {INDIAN_STATES.filter((s) => s !== 'All').map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <button
              onClick={startBroadcast}
              className={`w-full min-h-[46px] rounded-2xl bg-gradient-to-r ${theme.accentGrad} ${theme.glowShadow} hover:brightness-110 text-white text-sm font-semibold transition`}
            >
              {lang === 'hi' ? 'अभी लाइव जाएँ' : 'Go Live Now'}
            </button>
          </div>
        </div>
      )}

      {/* Active Live Room Overlay */}
      {activeRoom && (
        <LiveRoomModal
          room={activeRoom.room}
          isBroadcaster={activeRoom.broadcaster}
          onClose={() => {
            setActiveRoom(null);
            loadRooms();
          }}
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed top-18 right-4 z-[60] max-w-sm rounded-xl px-4 py-3 text-xs font-semibold shadow-xl border ${
            toast.tone === 'error'
              ? 'bg-rose-600 text-white border-rose-500'
              : toast.tone === 'success'
                ? 'bg-emerald-600 text-white border-emerald-500'
                : 'bg-slate-900 text-white border-white/15'
          }`}
        >
          {toast.message}
        </div>
      )}

      <OfflineIndicator lang={lang} />
    </div>
  );
}

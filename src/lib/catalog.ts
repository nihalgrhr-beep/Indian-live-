import type {GiftItem, LiveRoom} from './types';
import {ASSETS} from './i18n';

export const INDIAN_LANGUAGES = [
  'All',
  'Hindi',
  'English',
  'Tamil',
  'Telugu',
  'Bengali',
  'Marathi',
  'Punjabi',
  'Gujarati',
  'Kannada',
  'Malayalam',
];

export const INDIAN_STATES = [
  'All',
  'Maharashtra',
  'Delhi NCR',
  'Uttar Pradesh',
  'Karnataka',
  'West Bengal',
  'Gujarat',
  'Rajasthan',
  'Tamil Nadu',
  'Telangana',
  'Punjab',
];

export const TRANSPARENCY_RULES = {
  diamondToInr: 0.7, // 1000 diamonds = ₹700 gross
  hostSharePct: 70,
  agencySharePct: 10,
  platformSharePct: 20,
  independentHostSharePct: 75,
  gstPct: 18,
  tdsPct: 10, // Sample transparent TDS disclosure above threshold
  minWithdrawInr: 500,
  maxWithdrawInr: 50000,
  processingWindow: '24–48 hours',
};

export const DEFAULT_GIFTS: GiftItem[] = [
  {id: 'g-rose', name: 'Red Rose', nameHi: 'लाल गुलाब', category: 'small', coins: 10, hostDiamonds: 7, agencyDiamonds: 1, icon: '🌹', active: true},
  {id: 'g-chai', name: 'Masala Chai', nameHi: 'मसाला चाय', category: 'small', coins: 20, hostDiamonds: 14, agencyDiamonds: 2, icon: '☕', active: true},
  {id: 'g-heart', name: 'Star Heart', nameHi: 'स्टार हार्ट', category: 'animated', coins: 50, hostDiamonds: 35, agencyDiamonds: 5, icon: '💖', active: true},
  {id: 'g-diya', name: 'Diwali Diya', nameHi: 'दिवाली दीया', category: 'festival', coins: 99, hostDiamonds: 69, agencyDiamonds: 10, icon: '🪔', active: true},
  {id: 'g-cake', name: 'Birthday Cake', nameHi: 'जन्मदिन केक', category: 'birthday', coins: 199, hostDiamonds: 139, agencyDiamonds: 20, icon: '🎂', active: true},
  {id: 'g-holi', name: 'Holi Splash', nameHi: 'होली रंग', category: 'festival', coins: 299, hostDiamonds: 209, agencyDiamonds: 30, icon: '🎨', active: true},
  {id: 'g-car', name: 'Sports Car', nameHi: 'स्पोर्ट्स कार', category: 'large', coins: 999, hostDiamonds: 699, agencyDiamonds: 100, icon: '🏎️', active: true},
  {id: 'g-jet', name: 'Private Jet', nameHi: 'प्राइवेट जेट', category: 'vip', coins: 2500, hostDiamonds: 1750, agencyDiamonds: 250, icon: '✈️', active: true},
  {id: 'g-crown', name: 'Royal Maharaja Crown', nameHi: 'शाही महाराजा ताज', category: '3d', coins: 5000, hostDiamonds: 3500, agencyDiamonds: 500, icon: '👑', imageUrl: ASSETS.royalCrown, active: true},
  {id: 'g-palace', name: 'Golden Palace', nameHi: 'स्वर्ण महल', category: 'limited', coins: 10000, hostDiamonds: 7000, agencyDiamonds: 1000, icon: '🏰', active: true},
];

export const RECHARGE_PACKAGES = [
  {id: 'pk-100', coins: 100, bonusCoins: 0, baseInr: 84, gstInr: 15, totalInr: 99, tag: 'Starter'},
  {id: 'pk-500', coins: 500, bonusCoins: 25, baseInr: 423, gstInr: 76, totalInr: 499, tag: 'Popular'},
  {id: 'pk-1200', coins: 1200, bonusCoins: 80, baseInr: 847, gstInr: 152, totalInr: 999, tag: 'Best Value'},
  {id: 'pk-3500', coins: 3500, bonusCoins: 300, baseInr: 2118, gstInr: 381, totalInr: 2499, tag: 'Creator Pack'},
  {id: 'pk-7500', coins: 7500, bonusCoins: 750, baseInr: 4236, gstInr: 763, totalInr: 4999, tag: 'VIP Pack'},
];

export const STORE_ITEMS = [
  {id: 'frame-gold', kind: 'frame', name: '24K Star Halo Frame', nameHi: 'गोल्डन स्टार फ्रेम', coins: 299, preview: 'ring-amber-400', desc: 'Golden avatar ring for rooms & profile'},
  {id: 'frame-rose', kind: 'frame', name: 'Crimson Royal Frame', nameHi: 'क्रिमसन रॉयल फ्रेम', coins: 499, preview: 'ring-rose-500', desc: 'Stand out in top gifter lists'},
  {id: 'frame-diamond', kind: 'frame', name: 'Diamond Aura Frame', nameHi: 'डायमंड ऑरा फ्रेम', coins: 899, preview: 'ring-sky-400', desc: 'Exclusive SVIP luminous frame'},
  {id: 'bubble-amber', kind: 'bubble', name: 'Saffron Chat Bubble', nameHi: 'केसरिया चैट बबल', coins: 199, preview: 'bg-amber-500/20', desc: 'Custom highlighted live chat messages'},
  {id: 'theme-mumbai', kind: 'theme', name: 'Mumbai Twilight Room', nameHi: 'मुंबई ट्वाइलाइट थीम', coins: 399, preview: 'bg-slate-900', desc: 'Luxury night-sky backdrop for your live room'},
  {id: 'vip-1', kind: 'vip', name: 'VIP 1 Membership (30d)', nameHi: 'VIP 1 मेंबरशिप (30 दिन)', coins: 799, preview: 'bg-amber-500', desc: 'VIP badge, entrance highlight, exclusive gifts'},
  {id: 'vip-5', kind: 'vip', name: 'SVIP 5 Membership (30d)', nameHi: 'SVIP 5 मेंबरशिप (30 दिन)', coins: 2999, preview: 'bg-rose-600', desc: 'SVIP crown badge, priority room seat, custom frame'},
];

export const SHOWCASE_ROOMS: LiveRoom[] = [
  {
    id: 'showcase-priya-music',
    hostId: 'demo-priya',
    hostName: 'Priya Sharma',
    hostPhoto: ASSETS.hostPriya,
    title: 'Acoustic Bollywood Unplugged Night',
    mode: 'video',
    visibility: 'public',
    language: 'Hindi',
    state: 'Maharashtra',
    category: 'Music',
    viewersCount: 1842,
    likesCount: 9420,
    giftDiamonds: 14250,
    status: 'live',
    isDemoShowcase: true,
  },
  {
    id: 'showcase-rohan-pk',
    hostId: 'demo-rohan',
    hostName: 'Rohan Verma',
    hostPhoto: ASSETS.hostRohan,
    title: 'Friday PK Clash: Mumbai vs Delhi',
    mode: 'pk',
    visibility: 'public',
    language: 'Hindi',
    state: 'Delhi NCR',
    category: 'PK Battle',
    viewersCount: 2610,
    likesCount: 15800,
    giftDiamonds: 28900,
    pkActive: true,
    pkOpponentName: 'Vikram Singh',
    pkScoreA: 1420,
    pkScoreB: 1180,
    status: 'live',
    isDemoShowcase: true,
  },
  {
    id: 'showcase-ananya-fest',
    hostId: 'demo-ananya',
    hostName: 'Ananya Nair',
    hostPhoto: ASSETS.hostAnanya,
    title: 'Festive Style & Dance Chai Session',
    mode: 'multi_guest',
    visibility: 'public',
    language: 'English',
    state: 'Karnataka',
    category: 'Lifestyle',
    viewersCount: 1290,
    likesCount: 6810,
    giftDiamonds: 9840,
    status: 'live',
    isDemoShowcase: true,
  },
  {
    id: 'showcase-kabir-voice',
    hostId: 'demo-kabir',
    hostName: 'Kabir Malhotra',
    hostPhoto: ASSETS.hostKabir,
    title: 'Late Night Shayari & 20-Seat Voice Lounge',
    mode: 'voice',
    visibility: 'public',
    language: 'Hindi',
    state: 'Uttar Pradesh',
    category: 'Voice Room',
    viewersCount: 945,
    likesCount: 4120,
    giftDiamonds: 6320,
    status: 'live',
    isDemoShowcase: true,
  },
];

export const ROOM_THEMES = [
  {id: 'obsidian', name: 'Obsidian Stage', bg: 'from-[#0b0c10] via-[#17121b] to-[#0b0c10]'},
  {id: 'amber', name: 'Golden Mehfil', bg: 'from-[#1a1308] via-[#2b1a0c] to-[#0f0c08]'},
  {id: 'crimson', name: 'Festival Night', bg: 'from-[#1d0a12] via-[#2c111e] to-[#0d0a10]'},
  {id: 'indigo', name: 'Midnight Studio', bg: 'from-[#090f1d] via-[#111c33] to-[#090c14]'},
];

export const DAILY_MISSIONS = [
  {id: 'm-checkin', title: 'Daily Check-In', titleHi: 'रोज़ाना लॉगिन चेक-इन', rewardCoins: 50, target: 1},
  {id: 'm-watch', title: 'Join a Live or Voice Room', titleHi: 'एक लाइव या वॉइस रूम देखें', rewardCoins: 30, target: 1},
  {id: 'm-chat', title: 'Send a Live Chat Message', titleHi: 'लाइव चैट में संदेश भेजें', rewardCoins: 20, target: 1},
  {id: 'm-gift', title: 'Send Any Virtual Gift', titleHi: 'कोई भी वर्चुअल गिफ्ट भेजें', rewardCoins: 75, target: 1},
];

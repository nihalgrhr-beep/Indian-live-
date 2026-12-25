import type {AppLang} from './types';

export const ASSETS = {
  heroStudio: '/src/assets/images/hero_stage_concert_1798137303410.jpg',
  hostPriya: '/src/assets/images/host_priya_live_1798137303675.jpg',
  hostRohan: '/src/assets/images/host_rohan_gaming_1798137305414.jpg',
  hostAnanya: '/src/assets/images/host_ananya_dance_1798137304231.jpg',
  hostKabir: '/src/assets/images/host_kabir_voice_1798137304969.jpg',
  royalCrown: '/src/assets/images/gift_royal_crown_1798137304264.jpg',
};

export const copy: Record<AppLang, Record<string, string>> = {
  hi: {
    brand: 'StarLive',
    home: 'होम',
    voice: 'वॉइस रूम',
    social: 'सोशल',
    rankings: 'रैंकिंग',
    wallet: 'वॉलेट',
    ecosystem: 'होस्ट और एजेंसी',
    profile: 'प्रोफ़ाइल',
    admin: 'एडमिन पैनल',
    goLive: 'लाइव जाएँ',
    signIn: 'Google से लॉगिन',
    signOut: 'लॉगआउट',
    heroTitle: 'भारत का अपना लाइव स्टेज',
    heroSub: 'HD वीडियो लाइव, 20-सीट वॉइस चैट रूम, PK बैटल, वर्चुअल गिफ्ट और 100% पारदर्शी कमाई।',
    watchLive: 'लाइव देखें',
    dailyReward: 'रोज़ाना रिवॉर्ड',
    claimNow: 'क्लेम करें',
    claimedToday: 'आज क्लेम हो चुका',
    searchPlaceholder: 'होस्ट, रूम, ID या भाषा खोजें...',
    all: 'सभी',
    popular: 'लोकप्रिय',
    pkBattles: 'PK बैटल',
    multiGuest: 'मल्टी गेस्ट',
    newHosts: 'नए होस्ट',
    trending: 'ट्रेंडिंग',
    coins: 'कॉइन्स',
    diamonds: 'डायमंड्स',
    hostWallet: 'होस्ट कमाई वॉलेट',
    agencyWallet: 'एजेंसी कमीशन वॉलेट',
    recharge: 'रिचार्ज करें',
    withdraw: 'पैसे निकालें (Withdraw)',
    transparencyTitle: '100% पारदर्शिता गारंटी',
    noHiddenFees: 'कोई छिपा हुआ शुल्क नहीं — हर गिफ्ट, कमीशन और GST साफ दिखता है।',
    installApp: 'Android ऐप इंस्टॉल करें',
    offlineBanner: 'ऑफ़लाइन मोड — कैश्ड डेटा दिख रहा है।',
    loginRequired: 'इस सुविधा के लिए कृपया पहले Google से लॉगिन करें।',
    support: 'सहायता और रिपोर्ट',
    aiAssist: 'AI सहायता केंद्र',
    sendGift: 'गिफ्ट भेजें',
    translate: 'अनुवाद',
    report: 'रिपोर्ट',
  },
  en: {
    brand: 'StarLive',
    home: 'Home',
    voice: 'Voice',
    social: 'Social',
    rankings: 'Rankings',
    wallet: 'Wallet',
    ecosystem: 'Creators',
    profile: 'Profile',
    admin: 'Admin',
    goLive: 'Go Live',
    signIn: 'Sign in with Google',
    signOut: 'Sign Out',
    heroTitle: "India's Live Creator Stage",
    heroSub: 'HD video streams, 20-seat voice rooms, PK battles, animated gifts, and 100% transparent creator earnings.',
    watchLive: 'Watch Live',
    dailyReward: 'Daily Reward',
    claimNow: 'Claim Now',
    claimedToday: 'Claimed Today',
    searchPlaceholder: 'Search hosts, rooms, ID, or language...',
    all: 'All',
    popular: 'Popular',
    pkBattles: 'PK Battles',
    multiGuest: 'Multi-Guest',
    newHosts: 'New Hosts',
    trending: 'Trending',
    coins: 'Coins',
    diamonds: 'Diamonds',
    hostWallet: 'Host Earnings',
    agencyWallet: 'Agency Wallet',
    recharge: 'Recharge',
    withdraw: 'Withdraw',
    transparencyTitle: '100% Transparency Guarantee',
    noHiddenFees: 'Zero hidden fees — every gift split, GST line, and commission is visible upfront.',
    installApp: 'Install App',
    offlineBanner: 'Offline mode — showing cached data.',
    loginRequired: 'Please sign in with Google to use this feature.',
    support: 'Support & Reports',
    aiAssist: 'AI Help Center',
    sendGift: 'Send Gift',
    translate: 'Translate',
    report: 'Report',
  },
};

export function t(lang: AppLang, key: string): string {
  return copy[lang][key] ?? copy.en[key] ?? key;
}

export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatCompact(num: number): string {
  if (num >= 100000) return `${(num / 100000).toFixed(1)}L`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return String(num);
}

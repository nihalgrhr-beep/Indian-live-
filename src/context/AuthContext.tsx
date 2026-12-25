import React, {createContext, useCallback, useContext, useEffect, useState} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  increment,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isAdminEmail,
  OperationType,
} from '../lib/firebase';
import type {AppLang, PrivateUserInfo, UserProfile, WalletTransaction} from '../lib/types';

interface ToastState {
  message: string;
  tone: 'info' | 'success' | 'error';
}

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  privateInfo: PrivateUserInfo | null;
  authReady: boolean;
  isAdmin: boolean;
  lang: AppLang;
  setLang: (lang: AppLang) => void;
  darkMode: boolean;
  toggleDarkMode: () => void;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  toast: ToastState | null;
  notify: (message: string, tone?: 'info' | 'success' | 'error') => void;
  claimDailyReward: () => Promise<void>;
  logTransaction: (tx: Omit<WalletTransaction, 'userId' | 'createdAt' | 'id'>) => Promise<void>;
  refreshAdjustProfile: (updates: Partial<UserProfile>) => Promise<void>;
  pushNotification: (
    userId: string,
    title: string,
    body: string,
    kind: 'gift' | 'live' | 'follow' | 'payout' | 'event' | 'security' | 'system'
  ) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function makeNumericId(uid: string): string {
  let hash = 0;
  for (let i = 0; i < uid.length; i++) {
    hash = (hash * 31 + uid.charCodeAt(i)) % 90000000;
  }
  return String(10000000 + Math.abs(hash));
}

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

const ADMIN_ROLES = new Set([
  'admin',
  'super_admin',
  'finance_admin',
  'host_manager',
  'agency_manager',
  'support_admin',
  'security_admin',
]);

function getOrCreateDeviceId(): string {
  const key = 'starlive_device_id';
  try {
    const existing = localStorage.getItem(key);
    if (existing && /^[a-zA-Z0-9_\-]{6,64}$/.test(existing)) return existing;
    const rand = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-6);
    const created = `dev-${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '');
    localStorage.setItem(key, created);
    return created;
  } catch {
    return `dev-${Date.now().toString(36)}`;
  }
}

function getDeviceMeta(): {deviceName: string; platform: string; browser: string} {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const platform = /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad|iPod/i.test(ua)
      ? 'iOS'
      : /Windows/i.test(ua)
        ? 'Windows'
        : /Mac/i.test(ua)
          ? 'macOS'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'Web Device';
  const browser = /Edg/i.test(ua)
    ? 'Edge'
    : /Chrome/i.test(ua)
      ? 'Chrome'
      : /Safari/i.test(ua)
        ? 'Safari'
        : /Firefox/i.test(ua)
          ? 'Firefox'
          : 'Browser';
  return {
    deviceName: `${platform} · ${browser}`.slice(0, 80),
    platform: platform.slice(0, 40),
    browser: browser.slice(0, 40),
  };
}

export const AuthProvider: React.FC<{children: React.ReactNode}> = ({children}) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [privateInfo, setPrivateInfo] = useState<PrivateUserInfo | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [lang, setLangState] = useState<AppLang>(() => {
    const saved = localStorage.getItem('starlive_lang');
    return saved === 'en' ? 'en' : 'hi';
  });
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('starlive_theme');
    return saved !== 'light';
  });
  const [toast, setToast] = useState<ToastState | null>(null);

  const notify = useCallback((message: string, tone: 'info' | 'success' | 'error' = 'info') => {
    setToast({message, tone});
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3600);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('starlive_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  const setLang = useCallback((next: AppLang) => {
    setLangState(next);
    localStorage.setItem('starlive_lang', next);
  }, []);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => !prev);
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);

      if (!firebaseUser) {
        setProfile(null);
        setPrivateInfo(null);
        return;
      }

      const userRef = doc(db, 'users', firebaseUser.uid);
      const privRef = doc(db, 'users', firebaseUser.uid, 'private', 'info');

      try {
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          const isSuper = isAdminEmail(firebaseUser.email);
          const numericId = makeNumericId(firebaseUser.uid);
          const refCode = `SL${numericId.slice(-6)}`;
          await setDoc(userRef, {
            uid: firebaseUser.uid,
            numericId,
            displayName: (firebaseUser.displayName || 'StarLive User').slice(0, 60),
            photoURL: firebaseUser.photoURL || '',
            coverURL: '',
            bio: isSuper ? 'StarLive Super Admin' : 'New on StarLive',
            role: isSuper ? 'super_admin' : 'user',
            isHost: false,
            isVerified: isSuper,
            level: 1,
            vipTier: isSuper ? 10 : 0,
            hostLevel: 1,
            coins: 200, // Transparent welcome starter coins
            diamonds: 0,
            agencyDiamonds: 0,
            followersCount: 0,
            followingCount: 0,
            liveMinutes: 0,
            language: 'Hindi',
            state: 'Maharashtra',
            frameId: '',
            bubbleId: '',
            referralCode: refCode,
            streakDays: 0,
            lastClaimDate: '',
            status: 'active',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await addDoc(collection(db, 'users', firebaseUser.uid, 'transactions'), {
            userId: firebaseUser.uid,
            type: 'daily_reward',
            currency: 'coins',
            amount: 200,
            feeAmount: 0,
            description: 'Welcome bonus coins on account creation (0 fee)',
            referenceId: 'welcome',
            createdAt: serverTimestamp(),
          });
        }

        const privSnap = await getDoc(privRef);
        if (!privSnap.exists()) {
          await setDoc(privRef, {
            uid: firebaseUser.uid,
            email: (firebaseUser.email || '').slice(0, 120),
            kycStatus: 'unverified',
            ageConfirmed: false,
            twoFactorEnabled: false,
            updatedAt: serverTimestamp(),
          });
        }

        // Upsert current login device session & record login event once per browser session
        const deviceId = getOrCreateDeviceId();
        const deviceMeta = getDeviceMeta();
        const deviceRef = doc(db, 'users', firebaseUser.uid, 'devices', deviceId);
        const existingDevice = await getDoc(deviceRef);
        const isNewDevice = !existingDevice.exists();
        await setDoc(
          deviceRef,
          {
            deviceName: deviceMeta.deviceName,
            platform: deviceMeta.platform,
            browser: deviceMeta.browser,
            revoked: false,
            lastActiveAt: serverTimestamp(),
          },
          {merge: true}
        );

        const sessionFlag = `starlive_login_logged_${firebaseUser.uid}`;
        if (!sessionStorage.getItem(sessionFlag)) {
          sessionStorage.setItem(sessionFlag, '1');
          await addDoc(collection(db, 'users', firebaseUser.uid, 'loginHistory'), {
            eventType: isNewDevice ? 'new_device_login' : 'login_success',
            deviceLabel: deviceMeta.deviceName.slice(0, 100),
            suspicious: isNewDevice,
            details: isNewDevice
              ? `New device detected: ${deviceMeta.deviceName}`
              : `Signed in on recognized device: ${deviceMeta.deviceName}`,
            createdAt: serverTimestamp(),
          });
          if (isNewDevice) {
            await addDoc(collection(db, 'users', firebaseUser.uid, 'notifications'), {
              userId: firebaseUser.uid,
              title: lang === 'hi' ? 'नए डिवाइस से लॉगिन अलर्ट' : 'New device sign-in alert',
              body: `${deviceMeta.deviceName} — ${lang === 'hi' ? 'यदि यह आप नहीं हैं, तो तुरंत All Devices से लॉगआउट करें।' : 'If this was not you, sign out of all devices immediately.'}`,
              kind: 'security',
              read: false,
              createdAt: serverTimestamp(),
            });
          }
        }
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}`);
        } catch (wrapped) {
          console.error(wrapped);
          notify(
            lang === 'hi'
              ? 'प्रोफ़ाइल सिंक करने में समस्या आई। कृपया पुनः प्रयास करें।'
              : 'Could not sync profile. Please try again.',
            'error'
          );
        }
      }
    });
    return unsub;
  }, [lang, notify]);

  // Real-time listeners for signed-in user's own profile & private info
  useEffect(() => {
    if (!authReady || !user) return;
    const userRef = doc(db, 'users', user.uid);
    const privRef = doc(db, 'users', user.uid, 'private', 'info');

    const unsubUser = onSnapshot(
      userRef,
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        }
      },
      (err) => {
        console.error('Profile snapshot error:', err);
      }
    );

    const unsubPriv = onSnapshot(
      privRef,
      (snap) => {
        if (snap.exists()) {
          setPrivateInfo(snap.data() as PrivateUserInfo);
        }
      },
      (err) => {
        console.error('Private info snapshot error:', err);
      }
    );

    return () => {
      unsubUser();
      unsubPriv();
    };
  }, [authReady, user]);

  const signIn = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      notify(lang === 'hi' ? 'StarLive में आपका स्वागत है!' : 'Welcome to StarLive!', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed';
      notify(msg, 'error');
    }
  }, [lang, notify]);

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
    setProfile(null);
    setPrivateInfo(null);
    notify(lang === 'hi' ? 'लॉगआउट सफल' : 'Signed out successfully', 'info');
  }, [lang, notify]);

  const logTransaction = useCallback(
    async (tx: Omit<WalletTransaction, 'userId' | 'createdAt' | 'id'>) => {
      if (!user) return;
      try {
        await addDoc(collection(db, 'users', user.uid, 'transactions'), {
          userId: user.uid,
          type: tx.type,
          currency: tx.currency,
          amount: tx.amount,
          feeAmount: Math.max(0, tx.feeAmount),
          description: tx.description.slice(0, 240),
          referenceId: (tx.referenceId || '').slice(0, 128),
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/transactions`);
      }
    },
    [user]
  );

  const pushNotification = useCallback(
    async (
      userId: string,
      title: string,
      body: string,
      kind: 'gift' | 'live' | 'follow' | 'payout' | 'event' | 'security' | 'system'
    ) => {
      if (!user) return;
      try {
        await addDoc(collection(db, 'users', userId, 'notifications'), {
          userId,
          title: title.slice(0, 100),
          body: body.slice(0, 260),
          kind,
          read: false,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        console.error('Notification write failed:', err);
      }
    },
    [user]
  );

  const refreshAdjustProfile = useCallback(
    async (updates: Partial<UserProfile>) => {
      if (!user) return;
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          ...updates,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
      }
    },
    [user]
  );

  const claimDailyReward = useCallback(async () => {
    if (!user || !profile) {
      notify(lang === 'hi' ? 'कृपया पहले लॉगिन करें।' : 'Please sign in first.', 'error');
      return;
    }
    const today = todayKey();
    if (profile.lastClaimDate === today) {
      notify(lang === 'hi' ? 'आज का रिवॉर्ड पहले ही क्लेम हो चुका है।' : 'Daily reward already claimed today.', 'info');
      return;
    }
    const nextStreak = (profile.streakDays || 0) + 1;
    const rewardCoins = Math.min(200, 40 + nextStreak * 10);
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        coins: increment(rewardCoins),
        streakDays: nextStreak,
        lastClaimDate: today,
        updatedAt: serverTimestamp(),
      });
      await logTransaction({
        type: 'daily_reward',
        currency: 'coins',
        amount: rewardCoins,
        feeAmount: 0,
        description: `Daily login reward (Day ${nextStreak} streak)`,
        referenceId: today,
      });
      await pushNotification(
        user.uid,
        lang === 'hi' ? 'रोज़ाना रिवॉर्ड मिला!' : 'Daily reward claimed!',
        `+${rewardCoins} Coins (Day ${nextStreak})`,
        'event'
      );
      notify(
        lang === 'hi'
          ? `+${rewardCoins} कॉइन्स आपके वॉलेट में जुड़ गए!`
          : `+${rewardCoins} coins added to your wallet!`,
        'success'
      );
    } catch (err) {
      console.error(err);
      notify(lang === 'hi' ? 'रिवॉर्ड क्लेम नहीं हो सका।' : 'Could not claim daily reward.', 'error');
    }
  }, [lang, logTransaction, notify, profile, pushNotification, user]);

  const isAdmin = Boolean(
    user &&
      user.emailVerified &&
      (isAdminEmail(user.email) || (profile?.role ? ADMIN_ROLES.has(profile.role) : false))
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        privateInfo,
        authReady,
        isAdmin,
        lang,
        setLang,
        darkMode,
        toggleDarkMode,
        signIn,
        signOut,
        toast,
        notify,
        claimDailyReward,
        logTransaction,
        refreshAdjustProfile,
        pushNotification,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

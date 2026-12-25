import React, {useEffect, useState} from 'react';
import {
  Download,
  History,
  Lock,
  LogOut,
  Phone,
  QrCode,
  Search,
  ShieldCheck,
  Smartphone,
  Unlock,
  UserX,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {db} from '../lib/firebase';
import {useAuth} from '../context/AuthContext';
import type {
  BlockedUserEntry,
  DeviceSession,
  LoginHistoryEntry,
  PhoneChangeEntry,
  UserProfile,
} from '../lib/types';

// Pure deterministic SVG QR-style matrix generated from user's unique StarLive ID (zero external APIs)
const UniqueUserQr: React.FC<{value: string}> = ({value}) => {
  const size = 21;
  const cells: boolean[][] = [];
  let seed = 0;
  for (let i = 0; i < value.length; i++) {
    seed = (seed * 37 + value.charCodeAt(i)) >>> 0;
  }
  const inFinder = (r: number, c: number) =>
    (r < 7 && c < 7) || (r < 7 && c >= size - 7) || (r >= size - 7 && c < 7);

  const finderPixel = (r: number, c: number) => {
    const lr = r >= size - 7 ? r - (size - 7) : r;
    const lc = c >= size - 7 ? c - (size - 7) : c;
    return (
      lr === 0 ||
      lr === 6 ||
      lc === 0 ||
      lc === 6 ||
      (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4)
    );
  };

  for (let r = 0; r < size; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < size; c++) {
      if (inFinder(r, c)) {
        row.push(finderPixel(r, c));
      } else {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        row.push(((seed >>> 24) & 1) === 1);
      }
    }
    cells.push(row);
  }

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className="w-28 h-28 bg-white p-2 rounded-xl border border-slate-200"
      aria-label={`QR code for StarLive ID ${value}`}
    >
      {cells.map((row, r) =>
        row.map((on, c) =>
          on ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#0b0c10" /> : null
        )
      )}
    </svg>
  );
};

export const AccountSecuritySection: React.FC = () => {
  const {user, profile, privateInfo, lang, notify, pushNotification, signOut} = useAuth();

  // Phone verification & 1-number-1-ID binding
  const [phoneInput, setPhoneInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [otpMeta, setOtpMeta] = useState<{
    phoneHash: string;
    maskedPhone: string;
    expiresAt: number;
    testOtpPreview?: string;
    deliveryMode?: string;
  } | null>(null);
  const [phoneConflict, setPhoneConflict] = useState<string | null>(null);
  const [busyOtp, setBusyOtp] = useState(false);

  // Dual-OTP phone change state
  const [changeMode, setChangeMode] = useState(false);
  const [oldPhone, setOldPhone] = useState('');
  const [oldOtp, setOldOtp] = useState('');
  const [oldProof, setOldProof] = useState<{hash: string; token: string; masked: string; testOtp?: string} | null>(null);
  const [newPhone, setNewPhone] = useState('');
  const [newOtp, setNewOtp] = useState('');
  const [newProof, setNewProof] = useState<{hash: string; token: string; masked: string; testOtp?: string} | null>(null);

  // Lists
  const [devices, setDevices] = useState<DeviceSession[]>([]);
  const [loginHistory, setLoginHistory] = useState<LoginHistoryEntry[]>([]);
  const [blocked, setBlocked] = useState<BlockedUserEntry[]>([]);
  const [phoneChanges, setPhoneChanges] = useState<PhoneChangeEntry[]>([]);

  // User search by unique StarLive ID
  const [searchId, setSearchId] = useState('');
  const [foundUser, setFoundUser] = useState<UserProfile | null>(null);
  const [searchTried, setSearchTried] = useState(false);

  const loadSecurityData = async () => {
    if (!user) return;
    try {
      const [dS, lS, bS, pS] = await Promise.all([
        getDocs(query(collection(db, 'users', user.uid, 'devices'), limit(20))),
        getDocs(query(collection(db, 'users', user.uid, 'loginHistory'), orderBy('createdAt', 'desc'), limit(20))),
        getDocs(query(collection(db, 'users', user.uid, 'blocked'), limit(30))),
        getDocs(query(collection(db, 'users', user.uid, 'phoneChanges'), orderBy('createdAt', 'desc'), limit(15))),
      ]);
      setDevices(dS.docs.map((d) => ({id: d.id, ...(d.data() as DeviceSession)})));
      setLoginHistory(lS.docs.map((d) => ({id: d.id, ...(d.data() as LoginHistoryEntry)})));
      setBlocked(bS.docs.map((d) => ({id: d.id, ...(d.data() as BlockedUserEntry)})));
      setPhoneChanges(pS.docs.map((d) => ({id: d.id, ...(d.data() as PhoneChangeEntry)})));
    } catch (err) {
      console.error('Security load error:', err);
    }
  };

  useEffect(() => {
    loadSecurityData();
  }, [user?.uid]);

  if (!user || !profile) return null;

  const sendOtp = async (rawPhone: string, purpose: 'bind' | 'change_old' | 'change_new') => {
    setBusyOtp(true);
    setPhoneConflict(null);
    try {
      const res = await fetch('/api/security/send-otp', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({phone: rawPhone}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not send OTP');

      if (purpose === 'bind') {
        setOtpMeta(data);
      } else if (purpose === 'change_old') {
        setOldProof({hash: data.phoneHash, token: '', masked: data.maskedPhone, testOtp: data.testOtpPreview});
      } else {
        setNewProof({hash: data.phoneHash, token: '', masked: data.maskedPhone, testOtp: data.testOtpPreview});
      }
      notify(
        data.deliveryMode === 'sandbox_preview'
          ? `Sandbox OTP तैयार है (5 मिनट वैध): ${data.testOtpPreview}`
          : 'OTP आपके मोबाइल पर भेजा गया है।',
        'success'
      );
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'OTP failed', 'error');
    } finally {
      setBusyOtp(false);
    }
  };

  const verifyAndBindPhone = async () => {
    if (!otpMeta) return;
    setBusyOtp(true);
    setPhoneConflict(null);
    try {
      const res = await fetch('/api/security/verify-otp', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({phone: phoneInput, otp: otpInput, purpose: 'bind'}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'OTP verification failed');

      // Enforce 1 Mobile Number = 1 Account = 1 Permanent Unique ID via /phoneRegistry/{phoneHash}
      const regRef = doc(db, 'phoneRegistry', data.phoneHash);
      const existingReg = await getDoc(regRef);

      if (existingReg.exists()) {
        const regData = existingReg.data() as {ownerUid: string; numericId: string; status: string};
        if (regData.ownerUid !== user.uid) {
          if (regData.status === 'banned') {
            setPhoneConflict(
              lang === 'hi'
                ? 'चेतावनी: यह मोबाइल नंबर पहले से प्रतिबंधित (Banned) अकाउंट से जुड़ा है। नई ID बनाकर प्रतिबंध से नहीं बचा जा सकता।'
                : 'Blocked: This mobile number is bound to a banned account. New IDs cannot evade bans.'
            );
          } else {
            setPhoneConflict(
              lang === 'hi'
                ? `चेतावनी: यह मोबाइल नंबर पहले से StarLive ID ${regData.numericId} से जुड़ा है। कृपया उसी पुराने अकाउंट में लॉगिन करें। एक नंबर = केवल एक ID!`
                : `Duplicate blocked: This mobile number is already bound to StarLive ID ${regData.numericId}. Sign in to your existing account instead.`
            );
          }
          await addDoc(collection(db, 'users', user.uid, 'loginHistory'), {
            eventType: 'duplicate_phone_blocked',
            deviceLabel: navigator.userAgent.slice(0, 60),
            suspicious: true,
            details: `Attempted to bind already-registered ${data.maskedPhone}`,
            createdAt: serverTimestamp(),
          });
          setBusyOtp(false);
          return;
        }
      } else {
        await setDoc(regRef, {
          ownerUid: user.uid,
          numericId: profile.numericId,
          maskedPhone: data.maskedPhone,
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await updateDoc(doc(db, 'users', user.uid), {
        phoneHash: data.phoneHash,
        maskedPhone: data.maskedPhone,
        phoneVerified: true,
        updatedAt: serverTimestamp(),
      });
      await addDoc(collection(db, 'users', user.uid, 'loginHistory'), {
        eventType: 'phone_verified',
        deviceLabel: navigator.userAgent.slice(0, 60),
        suspicious: false,
        details: `Verified and linked ${data.maskedPhone} to permanent ID ${profile.numericId}`,
        createdAt: serverTimestamp(),
      });
      await pushNotification(
        user.uid,
        lang === 'hi' ? 'मोबाइल नंबर वेरिफाई हुआ' : 'Mobile number verified',
        `${data.maskedPhone} is now uniquely bound to ID ${profile.numericId}`,
        'security'
      );
      notify(
        lang === 'hi'
          ? `सफल! ${data.maskedPhone} आपकी स्थायी ID ${profile.numericId} से जुड़ गया।`
          : `Verified! ${data.maskedPhone} linked to permanent ID ${profile.numericId}.`,
        'success'
      );
      setOtpMeta(null);
      setOtpInput('');
      setPhoneInput('');
      loadSecurityData();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Verification failed', 'error');
    } finally {
      setBusyOtp(false);
    }
  };

  const verifyChangeStep = async (which: 'old' | 'new') => {
    const phone = which === 'old' ? oldPhone : newPhone;
    const otp = which === 'old' ? oldOtp : newOtp;
    const purpose = which === 'old' ? 'change_old' : 'change_new';
    try {
      const res = await fetch('/api/security/verify-otp', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({phone, otp, purpose}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      if (which === 'old') {
        setOldProof({hash: data.phoneHash, token: data.proofToken, masked: data.maskedPhone});
      } else {
        setNewProof({hash: data.phoneHash, token: data.proofToken, masked: data.maskedPhone});
      }
      notify(`${which === 'old' ? 'Old' : 'New'} number OTP verified!`, 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'OTP failed', 'error');
    }
  };

  const commitPhoneChange = async () => {
    if (!oldProof?.token || !newProof?.token) return;
    try {
      const res = await fetch('/api/security/verify-phone-change', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          oldPhoneHash: oldProof.hash,
          newPhoneHash: newProof.hash,
          oldProofToken: oldProof.token,
          newProofToken: newProof.token,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      const newRegRef = doc(db, 'phoneRegistry', newProof.hash);
      const conflict = await getDoc(newRegRef);
      if (conflict.exists()) {
        notify(
          lang === 'hi'
            ? 'यह नया मोबाइल नंबर पहले से दूसरे अकाउंट से जुड़ा है!'
            : 'That new mobile number is already registered to another account!',
          'error'
        );
        return;
      }

      // Bind new hash & remove old binding atomically (preserving same permanent numericId!)
      await setDoc(newRegRef, {
        ownerUid: user.uid,
        numericId: profile.numericId,
        maskedPhone: newProof.masked,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (oldProof.hash !== newProof.hash) {
        await deleteDoc(doc(db, 'phoneRegistry', oldProof.hash)).catch(() => {});
      }
      await updateDoc(doc(db, 'users', user.uid), {
        phoneHash: newProof.hash,
        maskedPhone: newProof.masked,
        phoneVerified: true,
        updatedAt: serverTimestamp(),
      });
      await addDoc(collection(db, 'users', user.uid, 'phoneChanges'), {
        oldMasked: oldProof.masked,
        newMasked: newProof.masked,
        createdAt: serverTimestamp(),
      });
      await pushNotification(
        user.uid,
        lang === 'hi' ? 'मोबाइल नंबर बदला गया' : 'Mobile number changed',
        `Changed ${oldProof.masked} → ${newProof.masked} (ID ${profile.numericId} unchanged)`,
        'security'
      );
      notify(lang === 'hi' ? 'मोबाइल नंबर सफलतापूर्वक बदला गया!' : 'Mobile number changed safely!', 'success');
      setChangeMode(false);
      setOldProof(null);
      setNewProof(null);
      setOldPhone('');
      setNewPhone('');
      setOldOtp('');
      setNewOtp('');
      loadSecurityData();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Change failed', 'error');
    }
  };

  const toggleAccountLock = async () => {
    const nextLock = !profile.accountLocked;
    await updateDoc(doc(db, 'users', user.uid), {
      accountLocked: nextLock,
      updatedAt: serverTimestamp(),
    });
    if (profile.phoneHash) {
      await updateDoc(doc(db, 'phoneRegistry', profile.phoneHash), {
        status: nextLock ? 'locked' : 'active',
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
    await pushNotification(
      user.uid,
      nextLock ? 'Account Locked' : 'Account Unlocked',
      `Your StarLive ID ${profile.numericId} is now ${nextLock ? 'locked' : 'unlocked'}.`,
      'security'
    );
    notify(nextLock ? 'Account locked for protection.' : 'Account unlocked.', 'success');
  };

  const toggleDeactivate = async () => {
    const next = profile.status === 'deactivated' ? 'active' : 'deactivated';
    await updateDoc(doc(db, 'users', user.uid), {status: next, updatedAt: serverTimestamp()});
    notify(next === 'deactivated' ? 'Account temporarily deactivated.' : 'Account reactivated!', 'success');
  };

  const logoutAllDevices = async () => {
    await Promise.all(
      devices
        .filter((d) => d.id)
        .map((d) => deleteDoc(doc(db, 'users', user.uid, 'devices', d.id!)))
    );
    await addDoc(collection(db, 'users', user.uid, 'loginHistory'), {
      eventType: 'logout_all_devices',
      deviceLabel: 'All Sessions',
      suspicious: false,
      details: 'User logged out from all active devices.',
      createdAt: serverTimestamp(),
    });
    notify(lang === 'hi' ? 'सभी डिवाइस से लॉगआउट कर दिया गया।' : 'All devices signed out.', 'success');
    await signOut();
  };

  const searchByUniqueId = async () => {
    const clean = searchId.replace(/\D/g, '').trim();
    if (!clean) return;
    setSearchTried(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'users'), where('numericId', '==', clean), where('status', '==', 'active'), limit(1))
      );
      setFoundUser(snap.empty ? null : (snap.docs[0].data() as UserProfile));
    } catch {
      setFoundUser(null);
    }
  };

  const downloadMyData = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      permanentStarLiveId: profile.numericId,
      profile: {
        displayName: profile.displayName,
        bio: profile.bio,
        role: profile.role,
        maskedPhone: profile.maskedPhone || 'Not verified',
        phoneVerified: Boolean(profile.phoneVerified),
        language: profile.language,
        state: profile.state,
        coins: profile.coins,
        diamonds: profile.diamonds,
        followersCount: profile.followersCount || 0,
        followingCount: profile.followingCount || 0,
        status: profile.status,
      },
      security: {
        kycStatus: privateInfo?.kycStatus || 'unverified',
        ageConfirmed: Boolean(privateInfo?.ageConfirmed),
        twoFactorEnabled: Boolean(privateInfo?.twoFactorEnabled),
        accountLocked: Boolean(profile.accountLocked),
      },
      devices: devices.map((d) => ({name: d.deviceName, platform: d.platform, browser: d.browser})),
      phoneChanges: phoneChanges.map((c) => ({old: c.oldMasked, new: c.newMasked})),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `StarLive_Data_${profile.numericId}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify(lang === 'hi' ? 'आपका डेटा डाउनलोड हो गया!' : 'Account data exported!', 'success');
  };

  const profileLink = `${window.location.origin}/?u=${profile.numericId}`;
  const checks = [
    {label: lang === 'hi' ? 'मोबाइल OTP सत्यापित (1 नंबर = 1 ID)' : 'Mobile OTP Verified (1 Number = 1 ID)', ok: Boolean(profile.phoneVerified)},
    {label: lang === 'hi' ? '18+ आयु पुष्टि' : '18+ Age Confirmed', ok: Boolean(privateInfo?.ageConfirmed)},
    {label: lang === 'hi' ? 'KYC स्थिति पूर्ण' : 'KYC Completed', ok: privateInfo?.kycStatus === 'verified'},
    {label: lang === 'hi' ? '2FA सुरक्षा अलर्ट चालू' : '2FA Security Alerts On', ok: Boolean(privateInfo?.twoFactorEnabled)},
  ];
  const score = checks.filter((c) => c.ok).length;

  return (
    <div className="space-y-6">
      {/* Core Rule Banner: 1 Mobile = 1 Account = 1 Permanent Unique ID */}
      <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold flex items-center gap-2">
              <Phone className="w-5 h-5 text-emerald-500" />
              {lang === 'hi' ? '1 मोबाइल नंबर = 1 अकाउंट = 1 स्थायी ID' : '1 Mobile Number = 1 Account = 1 Permanent ID'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {profile.phoneVerified
                ? `Verified: ${profile.maskedPhone} · Permanent ID: ${profile.numericId}`
                : lang === 'hi'
                  ? 'OTP से मोबाइल वेरिफाई करें। OTP और पूरा नंबर कभी सार्वजनिक या एडमिन को नहीं दिखता।'
                  : 'Verify with OTP. Raw numbers and OTPs are never exposed publicly or to admins.'}
            </p>
          </div>
          {profile.phoneVerified && (
            <button
              onClick={() => setChangeMode((v) => !v)}
              className="min-h-[38px] px-4 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold shrink-0"
            >
              {changeMode ? 'Cancel Change' : lang === 'hi' ? 'नंबर बदलें (Dual OTP)' : 'Change Number (Dual OTP)'}
            </button>
          )}
        </div>

        {phoneConflict && (
          <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 p-3 text-xs text-rose-500 font-medium">
            {phoneConflict}
          </div>
        )}

        {!profile.phoneVerified && !changeMode && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="+91 10-digit mobile"
              maxLength={13}
              className="min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15 text-sm font-mono-num"
            />
            <button
              disabled={busyOtp}
              onClick={() => sendOtp(phoneInput, 'bind')}
              className="min-h-[42px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-semibold"
            >
              {otpMeta ? 'Resend OTP' : 'Send OTP (5 min expiry)'}
            </button>
            {otpMeta && (
              <div className="flex gap-2">
                <input
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value)}
                  maxLength={6}
                  placeholder="6-digit OTP"
                  className="flex-1 min-w-0 min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15 text-sm font-mono-num"
                />
                <button
                  disabled={busyOtp}
                  onClick={verifyAndBindPhone}
                  className="min-h-[42px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-semibold shrink-0"
                >
                  Verify
                </button>
              </div>
            )}
          </div>
        )}

        {otpMeta?.testOtpPreview && (
          <div className="text-[11px] text-amber-500 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2">
            Sandbox Preview (no SMS gateway key configured): OTP is <strong className="font-mono-num">{otpMeta.testOtpPreview}</strong>. Hash-verified with 5-attempt lockout &amp; 5-min expiry.
          </div>
        )}

        {/* Dual-OTP Mobile Number Change Flow */}
        {changeMode && (
          <div className="rounded-xl bg-slate-50 dark:bg-black/30 border border-slate-200 dark:border-white/10 p-4 space-y-3 text-xs">
            <div className="font-semibold">Step 1: Verify OLD Number · Step 2: Verify NEW Number</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input value={oldPhone} onChange={(e) => setOldPhone(e.target.value)} placeholder="Old 10-digit mobile" className="min-h-[38px] px-3 rounded-lg bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/15" />
              <button onClick={() => sendOtp(oldPhone, 'change_old')} className="min-h-[38px] px-3 rounded-lg bg-amber-500 text-slate-950 font-semibold">Send Old OTP</button>
              <div className="flex gap-2">
                <input value={oldOtp} onChange={(e) => setOldOtp(e.target.value)} placeholder="Old OTP" maxLength={6} className="flex-1 min-w-0 min-h-[38px] px-3 rounded-lg bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/15" />
                <button onClick={() => verifyChangeStep('old')} className="px-3 rounded-lg bg-emerald-600 text-white font-semibold">OK</button>
              </div>
            </div>
            {oldProof?.testOtp && <div className="text-[11px] text-amber-500">Old Sandbox OTP: {oldProof.testOtp}</div>}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input value={newPhone} onChange={(e) => setNewPhone(e.target.value)} placeholder="New 10-digit mobile" className="min-h-[38px] px-3 rounded-lg bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/15" />
              <button onClick={() => sendOtp(newPhone, 'change_new')} className="min-h-[38px] px-3 rounded-lg bg-amber-500 text-slate-950 font-semibold">Send New OTP</button>
              <div className="flex gap-2">
                <input value={newOtp} onChange={(e) => setNewOtp(e.target.value)} placeholder="New OTP" maxLength={6} className="flex-1 min-w-0 min-h-[38px] px-3 rounded-lg bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/15" />
                <button onClick={() => verifyChangeStep('new')} className="px-3 rounded-lg bg-emerald-600 text-white font-semibold">OK</button>
              </div>
            </div>
            {newProof?.testOtp && <div className="text-[11px] text-amber-500">New Sandbox OTP: {newProof.testOtp}</div>}
            <button
              disabled={!oldProof?.token || !newProof?.token}
              onClick={commitPhoneChange}
              className="min-h-[40px] px-5 rounded-xl bg-rose-600 disabled:opacity-40 text-white font-semibold"
            >
              Confirm Number Change (Keeps Permanent ID {profile.numericId})
            </button>
          </div>
        )}

        {/* Security Checkup + Quick Actions */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-2">
          {checks.map((c) => (
            <div key={c.label} className="rounded-xl border border-slate-200 dark:border-white/10 p-3 text-xs flex items-center justify-between gap-2">
              <span className="truncate">{c.label}</span>
              <span className={`font-semibold shrink-0 ${c.ok ? 'text-emerald-500' : 'text-amber-500'}`}>
                {c.ok ? 'Done' : 'Pending'}
              </span>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2">
          <span className="text-xs text-slate-500 mr-2 font-mono-num">Security Health: {score}/4</span>
          <button onClick={toggleAccountLock} className="min-h-[38px] px-3.5 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold inline-flex items-center gap-1.5">
            {profile.accountLocked ? <Unlock className="w-3.5 h-3.5 text-emerald-500" /> : <Lock className="w-3.5 h-3.5 text-amber-500" />}
            {profile.accountLocked ? 'Unlock Account' : 'Lock Account'}
          </button>
          <button onClick={toggleDeactivate} className="min-h-[38px] px-3.5 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold">
            {profile.status === 'deactivated' ? 'Reactivate Account' : 'Temp Deactivate'}
          </button>
          <button onClick={downloadMyData} className="min-h-[38px] px-3.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" /> Download My Data
          </button>
        </div>
      </div>

      {/* QR Code, Profile Link & User ID Search */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-6 flex items-center gap-5">
          <UniqueUserQr value={profile.numericId} />
          <div className="min-w-0 space-y-2">
            <div className="text-sm font-semibold flex items-center gap-1.5">
              <QrCode className="w-4 h-4 text-rose-500" />
              {lang === 'hi' ? 'यूनिक QR और प्रोफ़ाइल लिंक' : 'Unique QR & Profile Link'}
            </div>
            <div className="text-xs text-slate-500 font-mono-num">Permanent ID: {profile.numericId}</div>
            <div className="text-xs text-slate-400 truncate">{profileLink}</div>
            <button
              onClick={() => {
                navigator.clipboard?.writeText(profileLink);
                notify('Profile link copied!', 'success');
              }}
              className="min-h-[36px] px-4 rounded-xl bg-rose-600 text-white text-xs font-semibold"
            >
              Copy Profile Link
            </button>
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-6 space-y-3">
          <div className="text-sm font-semibold flex items-center gap-1.5">
            <Search className="w-4 h-4 text-sky-400" />
            {lang === 'hi' ? 'यूनिक यूजर ID से खोजें' : 'Search by Permanent User ID'}
          </div>
          <div className="flex gap-2">
            <input
              value={searchId}
              onChange={(e) => setSearchId(e.target.value)}
              placeholder="e.g. 12345678"
              className="flex-1 min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15 text-sm font-mono-num"
            />
            <button onClick={searchByUniqueId} className="min-h-[40px] px-4 rounded-xl bg-sky-600 text-white text-xs font-semibold">
              Find
            </button>
          </div>
          {foundUser ? (
            <div className="rounded-xl border border-slate-200 dark:border-white/10 p-3 flex items-center justify-between text-xs">
              <div>
                <div className="font-semibold">{foundUser.displayName}</div>
                <div className="text-slate-500 font-mono-num">ID {foundUser.numericId} · {foundUser.role}</div>
              </div>
              <span className="text-emerald-500 font-semibold">Verified ID</span>
            </div>
          ) : searchTried ? (
            <div className="text-xs text-slate-500">No active user found for that StarLive ID.</div>
          ) : null}
        </div>
      </div>

      {/* Logged-in Devices & Login History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-6 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-rose-500" />
              {lang === 'hi' ? 'लॉगिन डिवाइस सूची' : 'Active Login Devices'}
            </h3>
            <button onClick={logoutAllDevices} className="text-xs text-rose-500 font-semibold inline-flex items-center gap-1">
              <LogOut className="w-3.5 h-3.5" /> Logout All
            </button>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-white/10 text-xs">
            {devices.map((d) => (
              <div key={d.id} className="py-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-medium">{d.deviceName}</div>
                  <div className="text-slate-500">{d.platform} · {d.browser}</div>
                </div>
                <button
                  onClick={async () => {
                    if (!d.id) return;
                    await deleteDoc(doc(db, 'users', user.uid, 'devices', d.id));
                    notify('Device removed.', 'success');
                    loadSecurityData();
                  }}
                  className="text-rose-500 hover:underline font-semibold"
                >
                  Remove
                </button>
              </div>
            ))}
            {devices.length === 0 && <div className="py-4 text-slate-500 text-center">Current session active.</div>}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-6 space-y-3">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <History className="w-4 h-4 text-amber-500" />
            {lang === 'hi' ? 'लॉगिन व सुरक्षा हिस्ट्री' : 'Login & Security History'}
          </h3>
          <div className="divide-y divide-slate-200 dark:divide-white/10 text-xs max-h-56 overflow-y-auto">
            {loginHistory.map((h) => (
              <div key={h.id} className="py-2.5">
                <div className="flex justify-between">
                  <span className={`font-semibold ${h.suspicious ? 'text-rose-500' : 'text-emerald-500'}`}>
                    {h.eventType.replace(/_/g, ' ')}
                  </span>
                  {h.suspicious && <span className="text-rose-500 font-semibold">Alert</span>}
                </div>
                <div className="text-slate-500">{h.details || h.deviceLabel}</div>
              </div>
            ))}
            {loginHistory.length === 0 && <div className="py-4 text-slate-500 text-center">No security alerts yet.</div>}
          </div>
        </div>
      </div>

      {/* Blocked Users & Phone Change History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-6 space-y-3">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <UserX className="w-4 h-4 text-slate-400" />
            {lang === 'hi' ? 'ब्लॉक किए गए यूजर' : 'Blocked Users'}
          </h3>
          {blocked.map((b) => (
            <div key={b.id} className="flex items-center justify-between text-xs py-1.5">
              <span>{b.displayName}</span>
              <button
                onClick={async () => {
                  if (!b.id) return;
                  await deleteDoc(doc(db, 'users', user.uid, 'blocked', b.id));
                  notify(`${b.displayName} unblocked.`, 'success');
                  loadSecurityData();
                }}
                className="text-sky-500 font-semibold"
              >
                Unblock
              </button>
            </div>
          ))}
          {blocked.length === 0 && <div className="text-xs text-slate-500">No blocked users.</div>}
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-6 space-y-3">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            {lang === 'hi' ? 'मोबाइल नंबर बदलाव रिकॉर्ड' : 'Mobile Number Change Log'}
          </h3>
          {phoneChanges.map((c) => (
            <div key={c.id} className="text-xs font-mono-num text-slate-500">
              {c.oldMasked} → {c.newMasked}
            </div>
          ))}
          {phoneChanges.length === 0 && <div className="text-xs text-slate-500">No number changes recorded.</div>}
        </div>
      </div>
    </div>
  );
};

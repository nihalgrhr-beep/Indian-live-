import React, {useEffect, useState} from 'react';
import {
  Bell,
  Bot,
  Gift,
  HelpCircle,
  LogOut,
  Moon,
  Send,
  Shield,
  Sun,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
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
import {DAILY_MISSIONS} from '../lib/catalog';
import {ASSETS} from '../lib/i18n';
import type {AppNotification, SupportTicket} from '../lib/types';
import {AccountSecuritySection} from './AccountSecuritySection';

export const ProfileView: React.FC = () => {
  const {
    user,
    profile,
    privateInfo,
    lang,
    setLang,
    darkMode,
    toggleDarkMode,
    signIn,
    signOut,
    notify,
    logTransaction,
    claimDailyReward,
  } = useAuth();

  const [tab, setTab] = useState<'profile' | 'security' | 'kyc' | 'missions' | 'notifs' | 'support' | 'ai' | 'legal'>('profile');
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [upiId, setUpiId] = useState(privateInfo?.upiId || '');
  const [bankName, setBankName] = useState(privateInfo?.bankName || '');
  const [accountLast4, setAccountLast4] = useState(privateInfo?.accountLast4 || '');
  const [ifsc, setIfsc] = useState(privateInfo?.ifsc || '');
  const [ageConfirmed, setAgeConfirmed] = useState(Boolean(privateInfo?.ageConfirmed));
  const [twoFA, setTwoFA] = useState(Boolean(privateInfo?.twoFactorEnabled));
  const [notifs, setNotifs] = useState<AppNotification[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [ticketCat, setTicketCat] = useState<SupportTicket['category']>('support');
  const [ticketSubj, setTicketSubj] = useState('');
  const [ticketDetails, setTicketDetails] = useState('');
  const [aiInput, setAiInput] = useState('');
  const [aiHistory, setAiHistory] = useState<{role: 'user' | 'ai'; text: string}[]>([]);
  const [aiLoading, setAiLoading] = useState(false);

  useEffect(() => {
    setDisplayName(profile?.displayName || '');
    setBio(profile?.bio || '');
  }, [profile?.displayName, profile?.bio]);

  useEffect(() => {
    setUpiId(privateInfo?.upiId || '');
    setBankName(privateInfo?.bankName || '');
    setAccountLast4(privateInfo?.accountLast4 || '');
    setIfsc(privateInfo?.ifsc || '');
    setAgeConfirmed(Boolean(privateInfo?.ageConfirmed));
    setTwoFA(Boolean(privateInfo?.twoFactorEnabled));
  }, [privateInfo]);

  const loadPersonalLists = async () => {
    if (!user) return;
    try {
      const nSnap = await getDocs(
        query(collection(db, 'users', user.uid, 'notifications'), orderBy('createdAt', 'desc'), limit(25))
      );
      setNotifs(nSnap.docs.map((d) => ({id: d.id, ...(d.data() as AppNotification)})));
    } catch {
      // empty
    }
    try {
      const tSnap = await getDocs(query(collection(db, 'tickets'), where('userId', '==', user.uid), limit(25)));
      setTickets(tSnap.docs.map((d) => ({id: d.id, ...(d.data() as SupportTicket)})));
    } catch {
      // empty
    }
  };

  useEffect(() => {
    loadPersonalLists();
  }, [user?.uid]);

  if (!user || !profile) {
    return (
      <div className="max-w-xl mx-auto py-16 px-4 text-center space-y-4">
        <UserCheck className="w-12 h-12 text-rose-500 mx-auto" />
        <h2 className="text-2xl font-display font-bold">
          {lang === 'hi' ? 'अपनी StarLive प्रोफ़ाइल बनाएँ' : 'Your StarLive Profile'}
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {lang === 'hi'
            ? 'KYC, नोटिफिकेशन, मिशन, भाषा/थीम सेटिंग्स और सहायता केंद्र के लिए लॉगिन करें।'
            : 'Sign in to manage KYC, notifications, daily missions, referrals, and support.'}
        </p>
        <button
          onClick={signIn}
          className="min-h-[44px] px-6 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold"
        >
          {lang === 'hi' ? 'Google से लॉगिन करें' : 'Sign in with Google'}
        </button>
      </div>
    );
  }

  const saveProfile = async () => {
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        displayName: displayName.trim().slice(0, 60) || profile.displayName,
        bio: bio.trim().slice(0, 240),
        updatedAt: serverTimestamp(),
      });
      notify(lang === 'hi' ? 'प्रोफ़ाइल अपडेट हो गई!' : 'Profile updated!', 'success');
    } catch {
      notify('Could not update profile.', 'error');
    }
  };

  const saveKyc = async () => {
    try {
      await setDoc(
        doc(db, 'users', user.uid, 'private', 'info'),
        {
          uid: user.uid,
          email: (user.email || '').slice(0, 120),
          upiId: upiId.trim().slice(0, 100),
          bankName: bankName.trim().slice(0, 80),
          accountLast4: accountLast4.trim().slice(-4),
          ifsc: ifsc.trim().toUpperCase().slice(0, 16),
          ageConfirmed,
          twoFactorEnabled: twoFA,
          kycStatus: ageConfirmed && (upiId.trim() || accountLast4.trim()) ? 'verified' : 'pending',
          updatedAt: serverTimestamp(),
        },
        {merge: true}
      );
      notify(
        lang === 'hi'
          ? 'KYC और सुरक्षा सेटिंग्स सहेजी गईं (केवल अंतिम 4 अंक सुरक्षित)।'
          : 'KYC & security preferences saved.',
        'success'
      );
    } catch {
      notify('Could not save KYC.', 'error');
    }
  };

  const submitTicket = async () => {
    if (ticketSubj.trim().length < 3 || ticketDetails.trim().length < 5) {
      notify(lang === 'hi' ? 'कृपया विषय और विवरण पूरा लिखें।' : 'Please enter subject and details.', 'error');
      return;
    }
    try {
      await addDoc(collection(db, 'tickets'), {
        userId: user.uid,
        userName: (profile.displayName || 'User').slice(0, 60),
        category: ticketCat,
        subject: ticketSubj.trim().slice(0, 120),
        details: ticketDetails.trim().slice(0, 800),
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setTicketSubj('');
      setTicketDetails('');
      notify(lang === 'hi' ? 'सहायता टिकट दर्ज हुआ!' : 'Support ticket submitted!', 'success');
      loadPersonalLists();
    } catch {
      notify('Could not submit ticket.', 'error');
    }
  };

  const askAiAssistant = async () => {
    const prompt = aiInput.trim();
    if (!prompt || aiLoading) return;
    setAiHistory((prev) => [...prev, {role: 'user', text: prompt}]);
    setAiInput('');
    setAiLoading(true);
    try {
      const res = await fetch('/api/ai/assist', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({prompt, role: profile.role, lang}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI service error');
      setAiHistory((prev) => [...prev, {role: 'ai', text: data.reply || 'No response.'}]);
    } catch (err: unknown) {
      setAiHistory((prev) => [
        ...prev,
        {role: 'ai', text: err instanceof Error ? err.message : 'Unable to reach AI Help Center.'},
      ]);
    } finally {
      setAiLoading(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
      notify(lang === 'hi' ? 'पुष्टि करने के लिए DELETE टाइप करें।' : 'Type DELETE to confirm permanent deletion.', 'error');
      return;
    }
    try {
      await deleteDoc(doc(db, 'users', user.uid));
      setShowDeleteModal(false);
      setDeleteConfirmText('');
      await signOut();
      notify(lang === 'hi' ? 'आपका अकाउंट स्थायी रूप से हटा दिया गया।' : 'Account permanently deleted.', 'info');
    } catch {
      notify('Could not delete account.', 'error');
    }
  };

  const frameRing =
    profile.frameId === 'frame-gold'
      ? 'ring-4 ring-amber-400'
      : profile.frameId === 'frame-rose'
        ? 'ring-4 ring-rose-500'
        : profile.frameId === 'frame-diamond'
          ? 'ring-4 ring-sky-400'
          : 'ring-2 ring-white/20';

  return (
    <div className="space-y-6">
      {/* Profile Hero Cover */}
      <div className="rounded-3xl overflow-hidden bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10">
        <div className="h-36 sm:h-44 relative overflow-hidden">
          <img src={ASSETS.heroStudio} alt="Profile cover" className="w-full h-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
          <div className="absolute top-3 right-3 flex items-center gap-2">
            <button
              onClick={toggleDarkMode}
              aria-label="Toggle theme"
              className="min-h-[38px] min-w-[38px] rounded-xl bg-black/50 text-white flex items-center justify-center backdrop-blur-sm"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              onClick={() => setLang(lang === 'hi' ? 'en' : 'hi')}
              className="min-h-[38px] px-3 rounded-xl bg-black/50 text-white text-xs font-semibold backdrop-blur-sm"
            >
              {lang === 'hi' ? 'EN' : 'हिन्दी'}
            </button>
            <button
              onClick={signOut}
              className="min-h-[38px] px-3 rounded-xl bg-rose-600/90 text-white text-xs font-semibold inline-flex items-center gap-1"
            >
              <LogOut className="w-3.5 h-3.5" /> {lang === 'hi' ? 'लॉगआउट' : 'Exit'}
            </button>
          </div>
        </div>
        <div className="px-6 pb-6 -mt-12 relative flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="flex items-end gap-4">
            <img
              src={profile.photoURL || '/icon.svg'}
              alt={profile.displayName}
              referrerPolicy="no-referrer"
              className={`w-24 h-24 rounded-full object-cover bg-slate-900 ${frameRing}`}
            />
            <div className="pb-1">
              <h1 className="text-xl sm:text-2xl font-display font-bold">{profile.displayName}</h1>
              <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                ID: {profile.numericId} · Role: {profile.role} · Lv {profile.level || 1}
                {profile.vipTier ? ` · VIP ${profile.vipTier}` : ''}
                {profile.isHost ? ' · Host' : ''}
              </div>
              {profile.status === 'banned' && (
                <div className="text-xs text-rose-500 font-semibold mt-1">
                  Account restricted: {profile.banReason || 'Policy violation'}
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-4 text-xs font-mono-num">
            <div><strong className="text-base">{profile.followersCount || 0}</strong> Followers</div>
            <div><strong className="text-base">{profile.followingCount || 0}</strong> Following</div>
            <div><strong className="text-base text-amber-500">{profile.coins}</strong> Coins</div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-white/5 rounded-xl overflow-x-auto">
        {(
          [
            ['profile', lang === 'hi' ? 'प्रोफ़ाइल' : 'Profile'],
            ['security', lang === 'hi' ? 'सुरक्षा / OTP / QR' : 'Security & OTP'],
            ['kyc', lang === 'hi' ? 'KYC व बैंक' : 'KYC & Bank'],
            ['missions', lang === 'hi' ? 'मिशन / रेफरल' : 'Missions'],
            ['notifs', lang === 'hi' ? 'नोटिफिकेशन' : 'Alerts'],
            ['support', lang === 'hi' ? 'शिकायत / सपोर्ट' : 'Support'],
            ['ai', lang === 'hi' ? 'AI सहायता' : 'AI Help'],
            ['legal', lang === 'hi' ? 'कानूनी व नीति' : 'Legal'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
              tab === id ? 'bg-white dark:bg-[#1c1f2b] shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'profile' && (
        <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-6 space-y-4 max-w-2xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Display Name</label>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Referral Code</label>
              <div className="min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-black/30 border border-slate-200 dark:border-white/10 flex items-center justify-between text-sm font-mono-num">
                <span>{profile.referralCode || 'SL000000'}</span>
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(profile.referralCode || '');
                    notify('Referral code copied!', 'success');
                  }}
                  className="text-xs text-rose-500 font-semibold"
                >
                  Copy
                </button>
              </div>
            </div>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Bio</label>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              rows={2}
              className="w-full p-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15 text-sm"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button onClick={saveProfile} className="min-h-[42px] px-6 rounded-xl bg-rose-600 text-white text-sm font-semibold">
              {lang === 'hi' ? 'सहेजें' : 'Save Profile'}
            </button>
            <button
              onClick={() => {
                setDeleteConfirmText('');
                setShowDeleteModal(true);
              }}
              className="min-h-[42px] px-4 rounded-xl border border-rose-500/40 text-rose-500 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" /> {lang === 'hi' ? 'अकाउंट डिलीट करें' : 'Delete Account'}
            </button>
          </div>
        </div>
      )}

      {tab === 'security' && <AccountSecuritySection />}

      {tab === 'kyc' && (
        <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-6 space-y-4 max-w-2xl">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold flex items-center gap-2">
              <Shield className="w-5 h-5 text-emerald-500" />
              {lang === 'hi' ? 'निजी KYC, UPI और सुरक्षा (PII सुरक्षित)' : 'Private KYC, UPI & Security'}
            </h3>
            <span className="text-xs font-semibold capitalize text-amber-500">
              Status: {privateInfo?.kycStatus || 'unverified'}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <input
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="UPI ID (e.g. name@okaxis)"
              className="min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15"
            />
            <input
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              placeholder="Bank Name"
              className="min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15"
            />
            <input
              value={accountLast4}
              onChange={(e) => setAccountLast4(e.target.value)}
              maxLength={4}
              placeholder="Account Last 4 Digits"
              className="min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15"
            />
            <input
              value={ifsc}
              onChange={(e) => setIfsc(e.target.value)}
              placeholder="IFSC Code"
              className="min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15"
            />
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={ageConfirmed} onChange={(e) => setAgeConfirmed(e.target.checked)} className="accent-rose-600" />
            <span>{lang === 'hi' ? 'मैं पुष्टि करता/करती हूँ कि मेरी उम्र 18 वर्ष या अधिक है।' : 'I confirm I am 18 years or older (mandatory for payouts).'}</span>
          </label>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={twoFA} onChange={(e) => setTwoFA(e.target.checked)} className="accent-rose-600" />
            <span>{lang === 'hi' ? 'दो-स्तरीय सुरक्षा अलर्ट (2FA alerts) चालू रखें' : 'Enable two-step security login alerts'}</span>
          </label>
          <button onClick={saveKyc} className="min-h-[42px] px-6 rounded-xl bg-emerald-600 text-white text-sm font-semibold">
            {lang === 'hi' ? 'KYC सहेजें' : 'Save KYC & Security'}
          </button>
        </div>
      )}

      {tab === 'missions' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {DAILY_MISSIONS.map((m) => (
            <div key={m.id} className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Gift className="w-6 h-6 text-amber-500 shrink-0" />
                <div>
                  <div className="text-sm font-semibold">{lang === 'hi' ? m.titleHi : m.title}</div>
                  <div className="text-xs text-amber-500 font-mono-num">+{m.rewardCoins} Coins</div>
                </div>
              </div>
              <button
                onClick={async () => {
                  if (m.id === 'm-checkin') {
                    await claimDailyReward();
                  } else {
                    await updateDoc(doc(db, 'users', user.uid), {coins: increment(m.rewardCoins), updatedAt: serverTimestamp()});
                    await logTransaction({
                      type: 'mission',
                      currency: 'coins',
                      amount: m.rewardCoins,
                      feeAmount: 0,
                      description: `Mission completed: ${m.title}`,
                      referenceId: m.id,
                    });
                    notify(`+${m.rewardCoins} Coins claimed!`, 'success');
                  }
                }}
                className="min-h-[38px] px-4 rounded-xl bg-amber-500 text-slate-950 text-xs font-semibold shrink-0"
              >
                Claim
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === 'notifs' && (
        <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 divide-y divide-slate-200 dark:divide-white/10">
          {notifs.map((n) => (
            <div key={n.id} className="p-4 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <Bell className="w-4 h-4 text-rose-500 mt-0.5 shrink-0" />
                <div>
                  <div className="text-sm font-semibold">{n.title}</div>
                  <div className="text-xs text-slate-500">{n.body}</div>
                </div>
              </div>
              <span className="text-[11px] uppercase text-slate-400">{n.kind}</span>
            </div>
          ))}
          {notifs.length === 0 && (
            <div className="p-8 text-center text-xs text-slate-500">No notifications yet.</div>
          )}
        </div>
      )}

      {tab === 'support' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-6 space-y-3">
            <h3 className="text-base font-semibold flex items-center gap-2">
              <HelpCircle className="w-5 h-5 text-rose-500" />
              {lang === 'hi' ? 'शिकायत / सहायता टिकट दर्ज करें' : 'File Support Ticket / Report'}
            </h3>
            <select
              value={ticketCat}
              onChange={(e) => setTicketCat(e.target.value as SupportTicket['category'])}
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15 text-xs"
            >
              <option value="support">General Support</option>
              <option value="payment">Payment / Withdrawal Issue</option>
              <option value="report_user">Report Fake Account / Abuse</option>
              <option value="host">Host Support</option>
              <option value="agency">Agency Support</option>
              <option value="appeal">Account Restriction Appeal</option>
              <option value="bug">Bug Report</option>
            </select>
            <input
              value={ticketSubj}
              onChange={(e) => setTicketSubj(e.target.value)}
              placeholder="Subject"
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15 text-xs"
            />
            <textarea
              value={ticketDetails}
              onChange={(e) => setTicketDetails(e.target.value)}
              rows={3}
              placeholder="Explain the issue..."
              className="w-full p-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15 text-xs"
            />
            <button onClick={submitTicket} className="w-full min-h-[42px] rounded-xl bg-rose-600 text-white text-xs font-semibold">
              Submit Ticket
            </button>
          </div>
          <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-6 space-y-3">
            <h3 className="text-base font-semibold">Your Tickets</h3>
            {tickets.map((tk) => (
              <div key={tk.id} className="rounded-xl border border-slate-200 dark:border-white/10 p-3 text-xs space-y-1">
                <div className="flex justify-between font-semibold">
                  <span>{tk.subject}</span>
                  <span className="capitalize text-amber-500">{tk.status}</span>
                </div>
                <div className="text-slate-500">{tk.details}</div>
                {tk.resolution && <div className="text-emerald-500">Resolution: {tk.resolution}</div>}
              </div>
            ))}
            {tickets.length === 0 && <div className="text-xs text-slate-500 py-6 text-center">No tickets submitted yet.</div>}
          </div>
        </div>
      )}

      {tab === 'ai' && (
        <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 flex flex-col h-[420px]">
          <div className="px-5 py-3 border-b border-slate-200 dark:border-white/10 flex items-center gap-2 text-sm font-semibold">
            <Bot className="w-4 h-4 text-sky-400" />
            {lang === 'hi' ? 'StarLive AI सहायता केंद्र' : 'StarLive AI Help Assistant'}
          </div>
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {aiHistory.length === 0 && (
              <div className="text-xs text-slate-500 text-center py-8">
                {lang === 'hi'
                  ? 'कमीशन, UPI निकासी, होस्ट बनने या सुरक्षा नियमों के बारे में कुछ भी पूछें!'
                  : 'Ask anything about commissions, UPI withdrawals, becoming a host, or safety rules.'}
              </div>
            )}
            {aiHistory.map((m, idx) => (
              <div
                key={idx}
                className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs whitespace-pre-wrap ${
                  m.role === 'user' ? 'ml-auto bg-rose-600 text-white' : 'bg-slate-100 dark:bg-white/10'
                }`}
              >
                {m.text}
              </div>
            ))}
            {aiLoading && <div className="text-xs text-slate-400">Thinking…</div>}
          </div>
          <div className="p-3 border-t border-slate-200 dark:border-white/10 flex gap-2">
            <input
              value={aiInput}
              onChange={(e) => setAiInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && askAiAssistant()}
              placeholder={lang === 'hi' ? 'अपना सवाल लिखें...' : 'Ask StarLive Assistant...'}
              className="flex-1 min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15 text-xs"
            />
            <button onClick={askAiAssistant} disabled={aiLoading} className="min-h-[42px] px-4 rounded-xl bg-sky-600 text-white">
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {tab === 'legal' && (
        <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-6 space-y-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Legal, Privacy, Minor Safety & Grievance Redressal (India)
          </h3>
          <p><strong>18+ Age Policy:</strong> Hosting live streams, recharging coins, and withdrawing earnings strictly require age 18+ and KYC confirmation.</p>
          <p><strong>Privacy & Data Protection (DPDP):</strong> Email, phone, UPI ID, and masked bank references are isolated in private user storage readable only by the owner and authorized admins. Full bank account numbers and passwords are never exposed publicly.</p>
          <p><strong>Refund & Transparency Policy:</strong> Base price + 18% GST are displayed upfront on all recharge packs. Host/Agency/Platform splits are locked before gifting. No hidden deductions.</p>
          <p><strong>Grievance Officer:</strong> Grievance Officer, StarLive India Digital Pvt. Ltd. · grievance@starlive.example · Acknowledgement within 24 hours, resolution within 15 days.</p>
        </div>
      )}
      {showDeleteModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#14161e] border border-rose-500/30 p-6 space-y-4">
            <h3 className="text-base font-bold text-rose-500">
              {lang === 'hi' ? 'स्थायी अकाउंट डिलीट पुष्टि' : 'Confirm Permanent Account Deletion'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {lang === 'hi'
                ? 'यह क्रिया वापस नहीं ली जा सकती। पुष्टि करने के लिए नीचे बॉक्स में DELETE लिखें।'
                : 'This action cannot be undone. Type DELETE below to permanently remove your StarLive profile.'}
            </p>
            <input
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="DELETE"
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-300 dark:border-white/15 text-sm font-mono-num"
            />
            <div className="flex gap-2">
              <button
                onClick={() => setShowDeleteModal(false)}
                className="flex-1 min-h-[42px] rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold"
              >
                {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                onClick={handleDeleteAccount}
                disabled={deleteConfirmText.trim().toUpperCase() !== 'DELETE'}
                className="flex-1 min-h-[42px] rounded-xl bg-rose-600 disabled:opacity-40 text-white text-xs font-semibold"
              >
                {lang === 'hi' ? 'स्थायी रूप से हटाएँ' : 'Delete Forever'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

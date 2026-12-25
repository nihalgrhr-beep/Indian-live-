import React, {useEffect, useState} from 'react';
import {
  Building2,
  Crown,
  ShoppingBag,
  Star,
  Users,
} from 'lucide-react';
import {
  addDoc,
  collection,
  doc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {db} from '../lib/firebase';
import {useAuth} from '../context/AuthContext';
import {STORE_ITEMS, TRANSPARENCY_RULES} from '../lib/catalog';
import type {Agency, FamilyGroup, GiftRecord, LiveRoom, SupportTicket, WithdrawalRequest} from '../lib/types';
import {HostMonitoringPanel} from './HostMonitoringPanel';

export const EcosystemView: React.FC = () => {
  const {user, profile, privateInfo, lang, notify, logTransaction, signIn} = useAuth();
  const [tab, setTab] = useState<'host' | 'agency' | 'family' | 'store'>('host');
  const [agencies, setAgencies] = useState<Agency[]>([]);
  const [families, setFamilies] = useState<FamilyGroup[]>([]);
  const [receivedGifts, setReceivedGifts] = useState<GiftRecord[]>([]);
  const [myRooms, setMyRooms] = useState<LiveRoom[]>([]);
  const [myWithdrawals, setMyWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [myTickets, setMyTickets] = useState<SupportTicket[]>([]);
  const [newAgencyName, setNewAgencyName] = useState('');
  const [newAgencyTier, setNewAgencyTier] = useState<'standard' | 'gold' | 'super'>('standard');
  const [newFamilyName, setNewFamilyName] = useState('');
  const [newFamilyType, setNewFamilyType] = useState<'family' | 'club'>('family');
  const [contractAccepted, setContractAccepted] = useState(Boolean(privateInfo?.hostContractAcceptedAt));

  const loadAll = async () => {
    try {
      const aSnap = await getDocs(query(collection(db, 'agencies'), limit(20)));
      setAgencies(aSnap.docs.map((d) => ({id: d.id, ...(d.data() as Agency)})));
    } catch {
      // empty
    }
    try {
      const fSnap = await getDocs(query(collection(db, 'families'), limit(20)));
      setFamilies(fSnap.docs.map((d) => ({id: d.id, ...(d.data() as FamilyGroup)})));
    } catch {
      // empty
    }
    if (user) {
      try {
        const [gSnap, rSnap, wSnap, tSnap] = await Promise.all([
          getDocs(query(collection(db, 'giftHistory'), where('receiverId', '==', user.uid), limit(50))),
          getDocs(query(collection(db, 'rooms'), where('hostId', '==', user.uid), limit(40))),
          getDocs(query(collection(db, 'withdrawals'), where('userId', '==', user.uid), limit(30))),
          getDocs(query(collection(db, 'tickets'), where('userId', '==', user.uid), limit(25))),
        ]);
        setReceivedGifts(gSnap.docs.map((d) => ({id: d.id, ...(d.data() as GiftRecord)})));
        setMyRooms(rSnap.docs.map((d) => ({id: d.id, ...(d.data() as Omit<LiveRoom, 'id'>)})));
        setMyWithdrawals(wSnap.docs.map((d) => ({id: d.id, ...(d.data() as WithdrawalRequest)})));
        setMyTickets(tSnap.docs.map((d) => ({id: d.id, ...(d.data() as SupportTicket)})));
      } catch {
        // empty
      }
    }
  };

  useEffect(() => {
    loadAll();
  }, [user?.uid]);

  const registerHost = async () => {
    if (!user || !profile) {
      signIn();
      return;
    }
    if (!contractAccepted) {
      notify(lang === 'hi' ? 'कृपया डिजिटल होस्ट कॉन्ट्रैक्ट स्वीकार करें।' : 'Please accept the digital host contract.', 'error');
      return;
    }
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        isHost: true,
        hostLevel: profile.hostLevel || 1,
        updatedAt: serverTimestamp(),
      });
      await setDoc(
        doc(db, 'users', user.uid, 'private', 'info'),
        {
          uid: user.uid,
          kycStatus: privateInfo?.kycStatus || 'unverified',
          ageConfirmed: privateInfo?.ageConfirmed ?? true,
          hostContractAcceptedAt: new Date().toISOString(),
          updatedAt: serverTimestamp(),
        },
        {merge: true}
      );
      notify(lang === 'hi' ? 'आप अब StarLive वेरिफाइड होस्ट हैं!' : 'Host registration complete!', 'success');
    } catch {
      notify('Could not register as host.', 'error');
    }
  };

  const createAgency = async () => {
    if (!user || !newAgencyName.trim()) return;
    const code = `AG${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    try {
      await addDoc(collection(db, 'agencies'), {
        ownerId: user.uid,
        name: newAgencyName.trim().slice(0, 80),
        code,
        tier: newAgencyTier,
        commissionRatePct: newAgencyTier === 'super' ? 15 : newAgencyTier === 'gold' ? 12 : 10,
        hostCount: 1,
        totalEarningsInr: 0,
        verified: false,
        createdAt: serverTimestamp(),
      });
      setNewAgencyName('');
      notify(lang === 'hi' ? `एजेंसी बन गई! कोड: ${code}` : `Agency created! Code: ${code}`, 'success');
      loadAll();
    } catch {
      notify('Could not create agency.', 'error');
    }
  };

  const applyToAgency = async (ag: Agency) => {
    if (!user || !profile || !ag.id) {
      signIn();
      return;
    }
    try {
      await addDoc(collection(db, 'agencyApplications'), {
        applicantId: user.uid,
        applicantName: (profile.displayName || 'Host').slice(0, 60),
        agencyId: ag.id,
        agencyName: ag.name.slice(0, 80),
        note: 'Applying to join as active live host',
        status: 'pending',
        createdAt: serverTimestamp(),
      });
      notify(lang === 'hi' ? `${ag.name} में आवेदन भेज दिया गया!` : `Application sent to ${ag.name}!`, 'success');
    } catch {
      notify('Could not submit application.', 'error');
    }
  };

  const createFamily = async () => {
    if (!user || !newFamilyName.trim()) return;
    try {
      await addDoc(collection(db, 'families'), {
        leaderId: user.uid,
        name: newFamilyName.trim().slice(0, 60),
        groupType: newFamilyType,
        description: 'Official StarLive community group.',
        score: 100,
        memberCount: 1,
        createdAt: serverTimestamp(),
      });
      setNewFamilyName('');
      notify(lang === 'hi' ? 'फैमिली/क्लब बन गया!' : 'Family/Club created!', 'success');
      loadAll();
    } catch {
      notify('Could not create group.', 'error');
    }
  };

  const buyStoreItem = async (item: (typeof STORE_ITEMS)[number]) => {
    if (!user || !profile) {
      signIn();
      return;
    }
    if ((profile.coins || 0) < item.coins) {
      notify(lang === 'hi' ? 'अपर्याप्त कॉइन्स! वॉलेट से रिचार्ज करें।' : 'Insufficient coins! Recharge in Wallet.', 'error');
      return;
    }
    try {
      const updates: Record<string, unknown> = {
        coins: increment(-item.coins),
        updatedAt: serverTimestamp(),
      };
      if (item.kind === 'frame') updates.frameId = item.id;
      if (item.kind === 'bubble') updates.bubbleId = item.id;
      if (item.id === 'vip-1') updates.vipTier = Math.max(profile.vipTier || 0, 1);
      if (item.id === 'vip-5') updates.vipTier = Math.max(profile.vipTier || 0, 5);
      await updateDoc(doc(db, 'users', user.uid), updates);
      await logTransaction({
        type: 'store_purchase',
        currency: 'coins',
        amount: -item.coins,
        feeAmount: 0,
        description: `Digital Store purchase: ${item.name}`,
        referenceId: item.id,
      });
      notify(lang === 'hi' ? `${item.nameHi} खरीदा गया और प्रोफ़ाइल पर लागू हुआ!` : `${item.name} unlocked and equipped!`, 'success');
    } catch {
      notify('Purchase failed.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl lg:text-3xl font-display font-bold">
          {lang === 'hi' ? 'होस्ट, एजेंसी, फैमिली और स्टोर' : 'Host, Agency, Family & Store'}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          {lang === 'hi' ? 'क्रिएटर कमाई केंद्र, सुपर एजेंसी मैनेजमेंट, क्लब और VIP डिजिटल मार्केटप्लेस।' : 'Creator dashboard, super agency recruitment, families, and VIP digital store.'}
        </p>
      </div>

      <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-white/5 rounded-xl overflow-x-auto">
        {(
          [
            ['host', lang === 'hi' ? 'होस्ट सेंटर' : 'Host Center', Star],
            ['agency', lang === 'hi' ? 'एजेंसी सेंटर' : 'Agency Center', Building2],
            ['family', lang === 'hi' ? 'फैमिली और क्लब' : 'Families & Clubs', Users],
            ['store', lang === 'hi' ? 'डिजिटल स्टोर / VIP' : 'Store & VIP', ShoppingBag],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
              tab === id ? 'bg-white dark:bg-[#1c1f2b] shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Icon className="w-3.5 h-3.5" /> {label}
          </button>
        ))}
      </div>

      {tab === 'host' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-6 space-y-4">
              <h3 className="text-lg font-semibold">
                {lang === 'hi' ? 'होस्ट रजिस्ट्रेशन और डिजिटल कॉन्ट्रैक्ट' : 'Host Registration & Digital Contract'}
              </h3>
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-xl bg-slate-50 dark:bg-black/30 p-3">
                  <div className="text-xs text-slate-500">Host Level</div>
                  <div className="text-xl font-bold font-mono-num mt-1">{profile?.hostLevel || 1}/100</div>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-black/30 p-3">
                  <div className="text-xs text-slate-500">Live Mins</div>
                  <div className="text-xl font-bold font-mono-num mt-1">{profile?.liveMinutes || 0}</div>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-black/30 p-3">
                  <div className="text-xs text-slate-500">Commission</div>
                  <div className="text-xl font-bold font-mono-num mt-1 text-emerald-500">
                    {TRANSPARENCY_RULES.hostSharePct}%
                  </div>
                </div>
              </div>
              <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={contractAccepted}
                  onChange={(e) => setContractAccepted(e.target.checked)}
                  className="mt-0.5 accent-rose-600"
                />
                <span>
                  {lang === 'hi'
                    ? 'मैं StarLive के 18+ नियम, पारदर्शी कमीशन (70% होस्ट / 10% एजेंसी / 20% प्लेटफ़ॉर्म) और सामुदायिक सुरक्षा शर्तों से सहमत हूँ।'
                    : 'I confirm 18+ age eligibility, transparent revenue split (70% Host / 10% Agency / 20% Platform), and StarLive community safety rules.'}
                </span>
              </label>
              <button
                onClick={registerHost}
                className="w-full min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold"
              >
                {profile?.isHost
                  ? lang === 'hi' ? 'होस्ट सक्रिय है (अपडेट करें)' : 'Host Active (Update Agreement)'
                  : lang === 'hi' ? 'होस्ट बनें' : 'Register as Host'}
              </button>
            </div>

            <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-6 space-y-3">
              <h3 className="text-lg font-semibold">
                {lang === 'hi' ? 'प्राप्त गिफ्ट कमाई (Received Gifts)' : 'Received Gift History'}
              </h3>
              {receivedGifts.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  {lang === 'hi' ? 'लाइव जाएँ — दर्शकों से मिले सभी गिफ्ट यहाँ दिखेंगे।' : 'Go live to receive gifts and track diamond splits here.'}
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-white/10">
                  {receivedGifts.map((g) => (
                    <div key={g.id} className="py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-medium">{g.senderName} sent {g.giftName}</div>
                        <div className="text-slate-500 font-mono-num">
                          {g.coins} coins · Platform {g.platformFeeCoins}
                        </div>
                      </div>
                      <span className="font-mono-num font-semibold text-sky-400">+{g.hostDiamonds}♦</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {profile && (
            <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-6 space-y-4">
              <h3 className="text-lg font-semibold">
                {lang === 'hi' ? 'मेरी होस्ट परफॉर्मेंस व कमाई रिपोर्ट' : 'My Host Performance & Earnings Report'}
              </h3>
              <HostMonitoringPanel
                hosts={[profile]}
                rooms={myRooms}
                giftRecords={receivedGifts}
                withdrawals={myWithdrawals}
                agencies={agencies}
                tickets={myTickets}
                lang={lang}
                selfMode
              />
            </div>
          )}
        </div>
      )}

      {tab === 'agency' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-5 flex flex-col sm:flex-row gap-3">
            <input
              value={newAgencyName}
              onChange={(e) => setNewAgencyName(e.target.value)}
              placeholder={lang === 'hi' ? 'अपनी एजेंसी का नाम लिखें' : 'New agency name'}
              className="flex-1 min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/10 text-xs"
            />
            <select
              value={newAgencyTier}
              onChange={(e) => setNewAgencyTier(e.target.value as 'standard' | 'gold' | 'super')}
              className="min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/10 text-xs"
            >
              <option value="standard">Standard (10%)</option>
              <option value="gold">Gold (12%)</option>
              <option value="super">Super Agency (15%)</option>
            </select>
            <button onClick={createAgency} className="min-h-[42px] px-5 rounded-xl bg-rose-600 text-white text-xs font-semibold">
              {lang === 'hi' ? 'एजेंसी बनाएँ' : 'Create Agency'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {agencies.map((ag) => (
              <div key={ag.id} className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-base font-semibold">{ag.name}</span>
                  <span className="text-xs font-semibold text-amber-500 uppercase">{ag.tier}</span>
                </div>
                <div className="text-xs text-slate-500 font-mono-num">
                  Code: {ag.code} · Hosts: {ag.hostCount} · Commission: {ag.commissionRatePct}%
                </div>
                <button
                  onClick={() => applyToAgency(ag)}
                  className="mt-2 min-h-[38px] px-4 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold"
                >
                  {lang === 'hi' ? 'होस्ट आवेदन भेजें' : 'Apply to Join'}
                </button>
              </div>
            ))}
            {agencies.length === 0 && (
              <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-8 text-center text-xs text-slate-500 md:col-span-2">
                No agencies created yet. Create the first agency or Super Agency above.
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'family' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-5 flex flex-col sm:flex-row gap-3">
            <input
              value={newFamilyName}
              onChange={(e) => setNewFamilyName(e.target.value)}
              placeholder={lang === 'hi' ? 'फैमिली या क्लब का नाम' : 'Family or club name'}
              className="flex-1 min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/10 text-xs"
            />
            <select
              value={newFamilyType}
              onChange={(e) => setNewFamilyType(e.target.value as 'family' | 'club')}
              className="min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/10 text-xs"
            >
              <option value="family">Family</option>
              <option value="club">Club</option>
            </select>
            <button onClick={createFamily} className="min-h-[42px] px-5 rounded-xl bg-amber-500 text-slate-950 text-xs font-semibold">
              {lang === 'hi' ? 'बनाएँ' : 'Create'}
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {families.map((f) => (
              <div key={f.id} className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-5 flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold">{f.name}</div>
                  <div className="text-xs text-slate-500 capitalize">
                    {f.groupType} · {f.memberCount} members · Score {f.score}
                  </div>
                </div>
                <button
                  onClick={async () => {
                    if (!f.id) return;
                    await updateDoc(doc(db, 'families', f.id), {memberCount: increment(1), score: increment(10)});
                    notify(`Joined ${f.name}!`, 'success');
                    loadAll();
                  }}
                  className="min-h-[38px] px-4 rounded-xl bg-rose-600 text-white text-xs font-semibold"
                >
                  Join
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'store' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {STORE_ITEMS.map((item) => (
            <div key={item.id} className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-5 flex flex-col justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className={`w-12 h-12 rounded-2xl shrink-0 flex items-center justify-center ring-2 ${item.preview}`}>
                  <Crown className="w-5 h-5 text-amber-400" />
                </div>
                <div>
                  <div className="text-sm font-semibold">{lang === 'hi' ? item.nameHi : item.name}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{item.desc}</div>
                </div>
              </div>
              <button
                onClick={() => buyStoreItem(item)}
                className="w-full min-h-[42px] rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-semibold font-mono-num"
              >
                Buy · {item.coins} Coins
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

import React, {useEffect, useState} from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BadgeIndianRupee,
  CheckCircle2,
  Coins,
  Download,
  FileText,
  Gem,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import {
  addDoc,
  collection,
  doc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {db, handleFirestoreError, OperationType} from '../lib/firebase';
import {useAuth} from '../context/AuthContext';
import {RECHARGE_PACKAGES, TRANSPARENCY_RULES} from '../lib/catalog';
import {formatInr} from '../lib/i18n';
import type {WalletTransaction, WithdrawalRequest} from '../lib/types';

function maskUpiOrBank(val: string, method: string): string {
  const clean = val.trim();
  if (method === 'UPI') {
    const [name, handle] = clean.split('@');
    if (!handle) return `${clean.slice(0, 2)}***`;
    return `${name.slice(0, 2)}***@${handle}`;
  }
  return `XXXX-XXXX-${clean.slice(-4)}`;
}

function downloadCsv(filename: string, rows: string[][]) {
  const content = rows
    .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const blob = new Blob([content], {type: 'text/csv;charset=utf-8;'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const WalletView: React.FC = () => {
  const {user, profile, privateInfo, lang, notify, logTransaction, signIn, pushNotification} = useAuth();
  const [tab, setTab] = useState<'overview' | 'recharge' | 'withdraw' | 'ledger' | 'transparency'>('overview');
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [payMethod, setPayMethod] = useState<'UPI' | 'PhonePe' | 'Google Pay' | 'Paytm' | 'NetBanking' | 'Card'>('UPI');
  const [wdMethod, setWdMethod] = useState<'UPI' | 'IMPS' | 'NEFT' | 'BANK_TRANSFER'>('UPI');
  const [wdWallet, setWdWallet] = useState<'host' | 'agency' | 'user'>('host');
  const [wdDiamonds, setWdDiamonds] = useState<string>('1000');
  const [wdDest, setWdDest] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  const loadHistory = async () => {
    if (!user) return;
    try {
      const txQ = query(
        collection(db, 'users', user.uid, 'transactions'),
        orderBy('createdAt', 'desc'),
        limit(60)
      );
      const txSnap = await getDocs(txQ);
      setTransactions(txSnap.docs.map((d) => ({id: d.id, ...(d.data() as WalletTransaction)})));

      const wdQ = query(
        collection(db, 'withdrawals'),
        where('userId', '==', user.uid),
        limit(30)
      );
      const wdSnap = await getDocs(wdQ);
      const list = wdSnap.docs.map((d) => ({id: d.id, ...(d.data() as WithdrawalRequest)}));
      list.sort((a, b) => {
        const at = (a.createdAt as {toMillis?: () => number})?.toMillis?.() || 0;
        const bt = (b.createdAt as {toMillis?: () => number})?.toMillis?.() || 0;
        return bt - at;
      });
      setWithdrawals(list);
    } catch (err) {
      console.error('Wallet history load error:', err);
    }
  };

  useEffect(() => {
    loadHistory();
  }, [user?.uid]);

  if (!user || !profile) {
    return (
      <div className="max-w-xl mx-auto py-16 px-4 text-center space-y-4">
        <Wallet className="w-12 h-12 text-amber-500 mx-auto" />
        <h2 className="text-2xl font-display font-bold">
          {lang === 'hi' ? 'वॉलेट और 100% पारदर्शी कमाई' : 'Wallet & Transparent Earnings'}
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {lang === 'hi'
            ? 'अपने कॉइन्स, डायमंड्स, रिचार्ज हिस्ट्री और UPI/बैंक निकासी देखने के लिए लॉगिन करें।'
            : 'Sign in to view your coins, diamonds, recharge history, and UPI/bank withdrawals.'}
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

  const hostBalanceDiamonds = profile.diamonds || 0;
  const agencyBalanceDiamonds = profile.agencyDiamonds || 0;
  const availableGrossInr = Math.round(hostBalanceDiamonds * TRANSPARENCY_RULES.diamondToInr);
  const agencyGrossInr = Math.round(agencyBalanceDiamonds * TRANSPARENCY_RULES.diamondToInr);

  const selectedDiamonds = Math.max(0, Math.floor(Number(wdDiamonds) || 0));
  const estGrossInr = Number((selectedDiamonds * TRANSPARENCY_RULES.diamondToInr).toFixed(2));
  const estTdsInr = Number((estGrossInr * 0.1).toFixed(2));
  const estPlatformFeeInr = 0; // Already deducted at gift split; zero hidden withdrawal fee!
  const estNetInr = Math.max(0, Number((estGrossInr - estTdsInr - estPlatformFeeInr).toFixed(2)));

  const handleRecharge = async (pkg: (typeof RECHARGE_PACKAGES)[number]) => {
    setSubmitting(true);
    try {
      const totalCoins = pkg.coins + pkg.bonusCoins;
      await updateDoc(doc(db, 'users', user.uid), {
        coins: increment(totalCoins),
        updatedAt: serverTimestamp(),
      });
      await logTransaction({
        type: 'recharge',
        currency: 'coins',
        amount: totalCoins,
        feeAmount: pkg.gstInr,
        description: `Test recharge via ${payMethod}: ${pkg.coins}${pkg.bonusCoins ? ` + ${pkg.bonusCoins} bonus` : ''} coins · Base ₹${pkg.baseInr} + 18% GST ₹${pkg.gstInr} = ₹${pkg.totalInr}`,
        referenceId: `RCH-${Date.now().toString().slice(-6)}`,
      });
      await pushNotification(
        user.uid,
        lang === 'hi' ? 'कॉइन रिचार्ज सफल' : 'Coins recharged',
        `+${totalCoins} coins added (Test Ledger · ₹${pkg.totalInr} incl. GST)`,
        'payout'
      );
      notify(
        lang === 'hi'
          ? `+${totalCoins} कॉइन्स जोड़े गए (${payMethod} टेस्ट लेजर)`
          : `+${totalCoins} coins credited (${payMethod} sandbox ledger)`,
        'success'
      );
      loadHistory();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdrawal = async () => {
    if (!privateInfo?.ageConfirmed || privateInfo.kycStatus === 'unverified') {
      notify(
        lang === 'hi'
          ? 'निकासी से पहले प्रोफ़ाइल में 18+ आयु पुष्टि और KYC सबमिट करें।'
          : 'Complete 18+ age confirmation and KYC in Profile before withdrawing.',
        'error'
      );
      return;
    }
    if (estGrossInr < TRANSPARENCY_RULES.minWithdrawInr || estGrossInr > TRANSPARENCY_RULES.maxWithdrawInr) {
      notify(
        lang === 'hi'
          ? `निकासी सीमा ₹${TRANSPARENCY_RULES.minWithdrawInr} से ₹${TRANSPARENCY_RULES.maxWithdrawInr} है।`
          : `Withdrawal must be between ₹${TRANSPARENCY_RULES.minWithdrawInr} and ₹${TRANSPARENCY_RULES.maxWithdrawInr}.`,
        'error'
      );
      return;
    }
    const available = wdWallet === 'agency' ? agencyBalanceDiamonds : hostBalanceDiamonds;
    if (selectedDiamonds > available) {
      notify(lang === 'hi' ? 'पर्याप्त डायमंड बैलेंस उपलब्ध नहीं है।' : 'Insufficient diamond balance.', 'error');
      return;
    }
    if (wdDest.trim().length < 4) {
      notify(lang === 'hi' ? 'सही UPI ID या बैंक खाता नंबर दर्ज करें।' : 'Enter a valid UPI ID or bank account.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const receiptNo = `SLWD-${Date.now().toString().slice(-8)}`;
      const masked = maskUpiOrBank(wdDest, wdMethod);
      await addDoc(collection(db, 'withdrawals'), {
        userId: user.uid,
        userName: (profile.displayName || 'User').slice(0, 60),
        walletType: wdWallet,
        diamondsUsed: selectedDiamonds,
        grossInr: estGrossInr,
        tdsInr: estTdsInr,
        platformFeeInr: estPlatformFeeInr,
        netInr: estNetInr,
        method: wdMethod,
        maskedDestination: masked,
        status: 'pending',
        failureReason: '',
        receiptNo,
        adminNote: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const field = wdWallet === 'agency' ? 'agencyDiamonds' : 'diamonds';
      await updateDoc(doc(db, 'users', user.uid), {
        [field]: increment(-selectedDiamonds),
        updatedAt: serverTimestamp(),
      });

      await logTransaction({
        type: 'withdrawal',
        currency: 'inr',
        amount: -estGrossInr,
        feeAmount: estTdsInr,
        description: `Withdrawal ${receiptNo} (${wdMethod} ${masked}) · Gross ₹${estGrossInr} · TDS ₹${estTdsInr} · Net ₹${estNetInr} · Pending admin approval`,
        referenceId: receiptNo,
      });

      await pushNotification(
        user.uid,
        lang === 'hi' ? 'निकासी अनुरोध प्राप्त' : 'Withdrawal requested',
        `${receiptNo}: Net ${formatInr(estNetInr)} via ${wdMethod} (Pending approval)`,
        'payout'
      );

      notify(
        lang === 'hi'
          ? `निकासी अनुरोध ${receiptNo} सबमिट हुआ (एडमिन अप्रूवल लंबित)।`
          : `Withdrawal ${receiptNo} submitted (Pending admin approval).`,
        'success'
      );
      setWdDest('');
      loadHistory();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'withdrawals');
    } finally {
      setSubmitting(false);
    }
  };

  const exportStatement = () => {
    const rows: string[][] = [
      ['Type', 'Currency', 'Amount', 'Fee/GST/TDS', 'Description', 'Reference'],
      ...transactions.map((tx) => [
        tx.type,
        tx.currency,
        String(tx.amount),
        String(tx.feeAmount),
        tx.description,
        tx.referenceId || '',
      ]),
    ];
    downloadCsv(`StarLive_Statement_${profile.numericId}.csv`, rows);
  };

  const downloadReceipt = (wd: WithdrawalRequest) => {
    downloadCsv(`StarLive_Receipt_${wd.receiptNo}.csv`, [
      ['Field', 'Value'],
      ['Receipt No', wd.receiptNo],
      ['Account Name', wd.userName],
      ['Method', wd.method],
      ['Destination', wd.maskedDestination],
      ['Diamonds Used', String(wd.diamondsUsed)],
      ['Gross INR', String(wd.grossInr)],
      ['TDS INR', String(wd.tdsInr)],
      ['Platform Withdrawal Fee', String(wd.platformFeeInr)],
      ['Net Payout INR', String(wd.netInr)],
      ['Status', wd.status.toUpperCase()],
      ['Failure Reason', wd.failureReason || 'None'],
    ]);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-display font-bold">
            {lang === 'hi' ? 'वॉलेट, कमाई और निकासी' : 'Wallet, Earnings & Withdrawals'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {lang === 'hi'
              ? 'हर कॉइन, डायमंड, GST, TDS और कमीशन का 100% पारदर्शी रिकॉर्ड।'
              : 'Every coin, diamond, GST, TDS, and commission line shown transparently.'}
          </p>
        </div>
        <button
          onClick={exportStatement}
          className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-white/5 whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>{lang === 'hi' ? 'वार्षिक स्टेटमेंट (CSV)' : 'Download Statement (CSV)'}</span>
        </button>
      </div>

      {/* Balance Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{lang === 'hi' ? 'कॉइन वॉलेट' : 'Coin Wallet'}</span>
            <Coins className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-3xl font-display font-bold font-mono-num mt-2">{profile.coins.toLocaleString('en-IN')}</div>
          <div className="text-xs text-slate-500 mt-1">₹99 = 100 coins (incl. 18% GST)</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{lang === 'hi' ? 'होस्ट डायमंड वॉलेट' : 'Host Diamonds'}</span>
            <Gem className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-3xl font-display font-bold font-mono-num mt-2">{hostBalanceDiamonds.toLocaleString('en-IN')}</div>
          <div className="text-xs text-slate-500 mt-1">≈ {formatInr(availableGrossInr)} withdrawable gross</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{lang === 'hi' ? 'एजेंसी कमीशन वॉलेट' : 'Agency Wallet'}</span>
            <BadgeIndianRupee className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-3xl font-display font-bold font-mono-num mt-2">{agencyBalanceDiamonds.toLocaleString('en-IN')}</div>
          <div className="text-xs text-slate-500 mt-1">≈ {formatInr(agencyGrossInr)} agency earnings</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{lang === 'hi' ? 'KYC और निकासी सीमा' : 'KYC & Payout Limits'}</span>
            <ShieldCheck className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-lg font-semibold mt-2 capitalize">
            {privateInfo?.kycStatus || 'unverified'}
          </div>
          <div className="text-xs text-slate-500 mt-1">Min ₹500 · Max ₹50,000 · 24–48h</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-white/5 rounded-xl overflow-x-auto">
        {(
          [
            ['overview', lang === 'hi' ? 'ओवरव्यू' : 'Overview'],
            ['recharge', lang === 'hi' ? 'कॉइन रिचार्ज' : 'Recharge Coins'],
            ['withdraw', lang === 'hi' ? 'पैसे निकालें' : 'Withdraw'],
            ['ledger', lang === 'hi' ? 'लेनदेन रिकॉर्ड' : 'Ledger'],
            ['transparency', lang === 'hi' ? '100% पारदर्शिता' : 'Transparency'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              tab === id
                ? 'bg-white dark:bg-[#1c1f2b] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Overview Tab */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-6 space-y-4">
            <h3 className="text-base font-semibold">
              {lang === 'hi' ? 'निकासी स्थिति (Recent Withdrawals)' : 'Recent Withdrawals'}
            </h3>
            {withdrawals.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                {lang === 'hi' ? 'अभी तक कोई निकासी अनुरोध नहीं है।' : 'No withdrawal requests yet.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-white/10">
                {withdrawals.slice(0, 5).map((wd) => (
                  <div key={wd.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">
                        {wd.receiptNo} · {wd.method} · {wd.maskedDestination}
                      </div>
                      <div className="text-xs text-slate-500">
                        Gross {formatInr(wd.grossInr)} · TDS {formatInr(wd.tdsInr)} · Net{' '}
                        <span className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
                          {formatInr(wd.netInr)}
                        </span>
                      </div>
                      {wd.failureReason && (
                        <div className="text-xs text-rose-500 mt-0.5">Reason: {wd.failureReason}</div>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span
                        className={`text-xs font-semibold capitalize ${
                          wd.status === 'successful'
                            ? 'text-emerald-500'
                            : wd.status === 'failed' || wd.status === 'rejected'
                              ? 'text-rose-500'
                              : 'text-amber-500'
                        }`}
                      >
                        {wd.status}
                      </span>
                      <button
                        onClick={() => downloadReceipt(wd)}
                        className="text-[11px] text-sky-500 hover:underline inline-flex items-center gap-1"
                      >
                        <FileText className="w-3 h-3" /> Receipt
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-6 space-y-4">
            <h3 className="text-base font-semibold">
              {lang === 'hi' ? 'हाल के लेनदेन' : 'Latest Ledger Entries'}
            </h3>
            {transactions.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">No entries yet.</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-white/10">
                {transactions.slice(0, 6).map((tx) => (
                  <div key={tx.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {tx.amount >= 0 ? (
                        <ArrowDownLeft className="w-4 h-4 text-emerald-500 shrink-0" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4 text-rose-500 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="font-medium truncate">{tx.description}</div>
                        <div className="text-[11px] text-slate-500 capitalize">
                          {tx.type.replace('_', ' ')} {tx.feeAmount > 0 ? `· Fee/Tax ${tx.feeAmount}` : '· 0 fee'}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`font-mono-num font-semibold shrink-0 ${
                        tx.amount >= 0 ? 'text-emerald-500' : 'text-rose-500'
                      }`}
                    >
                      {tx.amount >= 0 ? '+' : ''}
                      {tx.amount} {tx.currency}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Recharge Tab */}
      {tab === 'recharge' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-amber-500/10 border border-amber-500/25 p-4 text-xs text-amber-800 dark:text-amber-200">
            {lang === 'hi'
              ? 'नोट: यह भुगतान फ्लो सुरक्षित सैंडबॉक्स टेस्ट लेजर है (वास्तविक बैंक से पैसे नहीं कटते)। हर पैकेज का Base + 18% GST अलग से दिखाया गया है।'
              : 'Note: Checkout uses a transparent sandbox test ledger (no real money is charged). Base price + 18% GST is broken down on every pack.'}
          </div>

          <div className="flex flex-wrap gap-2">
            {(['UPI', 'PhonePe', 'Google Pay', 'Paytm', 'NetBanking', 'Card'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setPayMethod(m)}
                className={`min-h-[40px] px-4 rounded-xl text-xs font-medium border transition-colors ${
                  payMethod === m
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-white dark:bg-[#14161e] border-slate-200 dark:border-white/10'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {RECHARGE_PACKAGES.map((pkg) => (
              <div
                key={pkg.id}
                className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="text-xs text-amber-500 font-medium">{pkg.tag}</div>
                  <div className="text-2xl font-display font-bold font-mono-num mt-1">
                    {pkg.coins.toLocaleString('en-IN')} Coins
                    {pkg.bonusCoins > 0 && (
                      <span className="text-sm text-emerald-500 ml-1.5">+{pkg.bonusCoins} bonus</span>
                    )}
                  </div>
                  <div className="mt-3 text-xs text-slate-500 space-y-1 font-mono-num">
                    <div className="flex justify-between">
                      <span>Base value</span>
                      <span>₹{pkg.baseInr}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>GST (18%)</span>
                      <span>₹{pkg.gstInr}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Hidden fee</span>
                      <span>₹0</span>
                    </div>
                  </div>
                </div>
                <button
                  disabled={submitting}
                  onClick={() => handleRecharge(pkg)}
                  className="w-full min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
                >
                  Pay ₹{pkg.totalInr} via {payMethod}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Withdraw Tab */}
      {tab === 'withdraw' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-6 space-y-4">
            <h3 className="text-lg font-semibold">
              {lang === 'hi' ? 'सुरक्षित निकासी अनुरोध (UPI / बैंक)' : 'Request Withdrawal (UPI / Bank)'}
            </h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Wallet</label>
                <select
                  value={wdWallet}
                  onChange={(e) => setWdWallet(e.target.value as 'host' | 'agency' | 'user')}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15"
                >
                  <option value="host">Host Diamonds ({hostBalanceDiamonds})</option>
                  <option value="agency">Agency Diamonds ({agencyBalanceDiamonds})</option>
                  <option value="user">User Rewards ({hostBalanceDiamonds})</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Method</label>
                <select
                  value={wdMethod}
                  onChange={(e) => setWdMethod(e.target.value as typeof wdMethod)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15"
                >
                  <option value="UPI">UPI ID</option>
                  <option value="IMPS">IMPS</option>
                  <option value="NEFT">NEFT</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">
                {lang === 'hi' ? 'डायमंड्स (न्यूनतम ₹500 = 715♦)' : 'Diamonds to withdraw (Min ₹500 = 715♦)'}
              </label>
              <input
                type="number"
                value={wdDiamonds}
                onChange={(e) => setWdDiamonds(e.target.value)}
                min={715}
                className="w-full min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15 text-sm font-mono-num"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">
                {wdMethod === 'UPI' ? 'Verified UPI ID (e.g. name@upi)' : 'Bank Account Number'}
              </label>
              <input
                type="text"
                value={wdDest}
                onChange={(e) => setWdDest(e.target.value)}
                placeholder={wdMethod === 'UPI' ? 'username@okicici' : 'Account number (stored masked)'}
                className="w-full min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15 text-sm"
              />
            </div>

            {/* Live Transparent Breakdown */}
            <div className="rounded-xl bg-slate-50 dark:bg-black/30 border border-slate-200 dark:border-white/10 p-4 text-xs space-y-1.5 font-mono-num">
              <div className="flex justify-between">
                <span className="text-slate-500">Gross INR ({selectedDiamonds}♦ × ₹0.70)</span>
                <span>{formatInr(estGrossInr)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">TDS Provision (10%)</span>
                <span>-{formatInr(estTdsInr)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Hidden / Payout Fee</span>
                <span>₹0.00</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-white/10 font-bold text-sm text-emerald-600 dark:text-emerald-400">
                <span>Net Payout</span>
                <span>{formatInr(estNetInr)}</span>
              </div>
              <div className="text-[11px] text-slate-500 pt-1">
                Estimated processing: {TRANSPARENCY_RULES.processingWindow} after admin approval.
              </div>
            </div>

            <button
              disabled={submitting}
              onClick={handleWithdrawal}
              className="w-full min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
            >
              {lang === 'hi' ? 'Withdraw अनुरोध सबमिट करें' : 'Submit Withdrawal Request'}
            </button>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-6 space-y-4">
            <h3 className="text-lg font-semibold">
              {lang === 'hi' ? 'निकासी इतिहास और रसीद' : 'Withdrawal History & Receipts'}
            </h3>
            {withdrawals.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">No withdrawals submitted yet.</p>
            ) : (
              <div className="space-y-3">
                {withdrawals.map((wd) => (
                  <div key={wd.id} className="rounded-xl border border-slate-200 dark:border-white/10 p-4 text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold font-mono-num">{wd.receiptNo}</span>
                      <span
                        className={`font-semibold capitalize ${
                          wd.status === 'successful'
                            ? 'text-emerald-500'
                            : wd.status === 'failed' || wd.status === 'rejected'
                              ? 'text-rose-500'
                              : 'text-amber-500'
                        }`}
                      >
                        {wd.status}
                      </span>
                    </div>
                    <div className="text-slate-500">
                      {wd.method} · {wd.maskedDestination} · {wd.walletType} wallet
                    </div>
                    <div className="flex items-center justify-between font-mono-num">
                      <span>Gross {formatInr(wd.grossInr)} · TDS {formatInr(wd.tdsInr)}</span>
                      <span className="font-semibold text-slate-900 dark:text-white">Net {formatInr(wd.netInr)}</span>
                    </div>
                    {wd.failureReason && <div className="text-rose-500">Reason: {wd.failureReason}</div>}
                    <button
                      onClick={() => downloadReceipt(wd)}
                      className="text-sky-500 hover:underline inline-flex items-center gap-1 pt-1"
                    >
                      <Download className="w-3.5 h-3.5" /> Download Receipt
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Full Ledger Tab */}
      {tab === 'ledger' && (
        <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-white/10 text-slate-500">
              <tr>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Description</th>
                <th className="py-3 px-4">Fee / Tax</th>
                <th className="py-3 px-4 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/10">
              {transactions.map((tx) => (
                <tr key={tx.id}>
                  <td className="py-3 px-4 capitalize whitespace-nowrap">{tx.type.replace('_', ' ')}</td>
                  <td className="py-3 px-4">{tx.description}</td>
                  <td className="py-3 px-4 font-mono-num">{tx.feeAmount}</td>
                  <td
                    className={`py-3 px-4 text-right font-mono-num font-semibold whitespace-nowrap ${
                      tx.amount >= 0 ? 'text-emerald-500' : 'text-rose-500'
                    }`}
                  >
                    {tx.amount >= 0 ? '+' : ''}
                    {tx.amount} {tx.currency}
                  </td>
                </tr>
              ))}
              {transactions.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-slate-500">
                    No transactions recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* 100% Transparency Tab */}
      {tab === 'transparency' && (
        <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-6 space-y-5">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-6 h-6 text-emerald-500 shrink-0" />
            <div>
              <h3 className="text-lg font-semibold">
                {lang === 'hi' ? 'StarLive 100% पारदर्शिता चार्टर' : 'StarLive 100% Transparency Charter'}
              </h3>
              <p className="text-xs text-slate-500">
                {lang === 'hi' ? 'कोई छिपी हुई फीस नहीं। सभी दरें लागू होने से पहले दिखाई जाती हैं।' : 'No hidden fees. Every rate and rule is disclosed upfront.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            {[
              ['Coin Recharge Rate', '₹99 = 100 coins (Base ₹84 + 18% GST ₹15, Hidden fee ₹0)'],
              ['Gift Revenue Split (Agency Host)', 'Host 70% · Agency 10% · Platform 20%'],
              ['Gift Revenue Split (Independent Host)', 'Host 75% · Platform 25%'],
              ['Diamond Conversion Rate', '1,000 Diamonds = ₹700 Gross INR'],
              ['Minimum / Maximum Withdrawal', 'Min ₹500 · Max ₹50,000 per request'],
              ['Processing Time & Methods', '24–48 hours via UPI, IMPS, NEFT, Bank Transfer'],
              ['Taxes & Compliance', 'GST disclosed on recharge; TDS (10%) & CSV statement on withdrawal'],
              ['Safety & Authorization', 'No balance deducted without your consent; every admin change logged'],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl border border-slate-200 dark:border-white/10 p-4">
                <div className="text-xs text-slate-500">{k}</div>
                <div className="font-medium mt-1">{v}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

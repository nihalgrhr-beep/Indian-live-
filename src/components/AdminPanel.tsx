import React, {useEffect, useMemo, useState} from 'react';
import {
  Activity,
  Building2,
  CalendarDays,
  Check,
  Coins,
  DatabaseBackup,
  Download,
  FileCheck2,
  Gift,
  Megaphone,
  Printer,
  Radio,
  RefreshCw,
  Server,
  Settings,
  ShieldAlert,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {db} from '../lib/firebase';
import {useAuth} from '../context/AuthContext';
import {formatInr} from '../lib/i18n';
import {HostMonitoringPanel} from './HostMonitoringPanel';
import type {
  Agency,
  AgencyApplication,
  AppEvent,
  AuditLog,
  BroadcastNotice,
  CompanyExpense,
  GiftItem,
  GiftRecord,
  LiveRoom,
  SupportTicket,
  SystemConfig,
  UserProfile,
  UserRole,
  WithdrawalRequest,
} from '../lib/types';

type AdminTab =
  | 'overview'
  | 'hosts'
  | 'live'
  | 'finance'
  | 'users'
  | 'withdrawals'
  | 'agencies'
  | 'departments'
  | 'broadcasts'
  | 'events'
  | 'gifts'
  | 'tickets'
  | 'legal'
  | 'system'
  | 'audit';

interface ServerStatus {
  ok?: boolean;
  uptimeSeconds?: number;
  memoryRssMb?: number;
  heapUsedMb?: number;
  activeWsConnections?: number;
  activeWsRooms?: number;
  aiConfigured?: boolean;
  smsGatewayConfigured?: boolean;
  timestamp?: string;
}

interface ConfirmAction {
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  run: () => Promise<void>;
}

const DEPARTMENT_ROLES: {role: UserRole; label: string; scope: string}[] = [
  {role: 'super_admin', label: 'Super Admin', scope: 'Full company & system access'},
  {role: 'finance_admin', label: 'Finance Admin', scope: 'P&L, withdrawals & expenses'},
  {role: 'host_manager', label: 'Host Manager', scope: 'Live monitoring & host ops'},
  {role: 'agency_manager', label: 'Agency Manager', scope: 'Agencies & applications'},
  {role: 'support_admin', label: 'Support Admin', scope: 'Tickets & user reports'},
  {role: 'security_admin', label: 'Security Admin', scope: 'Bans, locks & audit trail'},
  {role: 'moderator', label: 'Moderator', scope: 'Live moderation'},
  {role: 'user', label: 'User', scope: 'Standard member'},
];

const ELEVATED_ADMIN_ROLES = new Set<UserRole>([
  'super_admin',
  'admin',
  'finance_admin',
  'host_manager',
  'agency_manager',
  'support_admin',
  'security_admin',
]);

function toJsDate(ts: unknown): Date | null {
  if (!ts) return null;
  if (ts instanceof Date) return ts;
  if (typeof ts === 'string' || typeof ts === 'number') {
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof ts === 'object' && 'toDate' in ts && typeof (ts as {toDate: () => Date}).toDate === 'function') {
    return (ts as {toDate: () => Date}).toDate();
  }
  return null;
}

function csvCell(v: unknown): string {
  const s = String(v ?? '').replace(/\r?\n/g, ' ');
  return `"${s.replace(/"/g, '""')}"`;
}

function downloadCsvFile(filename: string, headers: string[], rows: unknown[][]): void {
  // Add UTF-8 BOM so Microsoft Excel opens Hindi/Devanagari characters cleanly
  const content =
    '\uFEFF' + [headers.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n');
  const blob = new Blob([content], {type: 'text/csv;charset=utf-8;'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const AdminPanel: React.FC = () => {
  const {user, profile, isAdmin, lang, notify, pushNotification} = useAuth();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(false);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [liveRooms, setLiveRooms] = useState<LiveRoom[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [agencies, setAgencies] = useState<Agency[]>([]);
  const [apps, setApps] = useState<AgencyApplication[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [expenses, setExpenses] = useState<CompanyExpense[]>([]);
  const [gifts, setGifts] = useState<GiftItem[]>([]);
  const [giftRecords, setGiftRecords] = useState<GiftRecord[]>([]);
  const [broadcasts, setBroadcasts] = useState<BroadcastNotice[]>([]);
  const [events, setEvents] = useState<AppEvent[]>([]);
  const [serverStatus, setServerStatus] = useState<ServerStatus | null>(null);

  const [reasonNote, setReasonNote] = useState('');
  const [search, setSearch] = useState('');
  const [reportWindow, setReportWindow] = useState<'daily' | 'weekly' | 'monthly' | 'annual' | 'all'>('monthly');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [ticketFilter, setTicketFilter] = useState<string>('all');
  const [activeDeptRole, setActiveDeptRole] = useState<UserRole>('finance_admin');

  // Expense form
  const [expCat, setExpCat] = useState<CompanyExpense['category']>('server');
  const [expAmt, setExpAmt] = useState('');
  const [expNote, setExpNote] = useState('');

  // Broadcast form
  const [bcTarget, setBcTarget] = useState<BroadcastNotice['target']>('all');
  const [bcTitle, setBcTitle] = useState('');
  const [bcBody, setBcBody] = useState('');

  // Event form
  const [evTitle, setEvTitle] = useState('');
  const [evCadence, setEvCadence] = useState<AppEvent['cadence']>('weekly');
  const [evPrize, setEvPrize] = useState('10,000 Coins');
  const [evDesc, setEvDesc] = useState('');

  // Gift manager form
  const [gName, setGName] = useState('');
  const [gIcon, setGIcon] = useState('🎁');
  const [gCat, setGCat] = useState<GiftItem['category']>('small');
  const [gCoins, setGCoins] = useState('50');

  // System config
  const [sysCfg, setSysCfg] = useState<SystemConfig>({
    maintenanceMode: false,
    liveEnabled: true,
    bannerText: '',
    defaultLanguage: 'hi',
    defaultCountry: 'India',
    appVersion: '2026.1.0',
  });

  // Double confirmation modal
  const [confirmModal, setConfirmModal] = useState<ConfirmAction | null>(null);
  const [confirmChecked, setConfirmChecked] = useState(false);

  const loadServerHealth = async () => {
    try {
      const res = await fetch('/api/system/status');
      if (res.ok) setServerStatus(await res.json());
    } catch {
      setServerStatus(null);
    }
  };

  const loadAll = async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const [uS, rS, wS, aS, apS, tS, lS, exS, gS, grS, bS, evS, cfgS] = await Promise.all([
        getDocs(query(collection(db, 'users'), limit(100))),
        getDocs(query(collection(db, 'rooms'), limit(50))),
        getDocs(query(collection(db, 'withdrawals'), limit(100))),
        getDocs(query(collection(db, 'agencies'), limit(50))),
        getDocs(query(collection(db, 'agencyApplications'), limit(50))),
        getDocs(query(collection(db, 'tickets'), limit(60))),
        getDocs(query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(80))),
        getDocs(query(collection(db, 'companyExpenses'), orderBy('createdAt', 'desc'), limit(80))),
        getDocs(query(collection(db, 'gifts'), limit(50))),
        getDocs(query(collection(db, 'giftHistory'), orderBy('createdAt', 'desc'), limit(100))),
        getDocs(query(collection(db, 'broadcasts'), orderBy('createdAt', 'desc'), limit(30))),
        getDocs(query(collection(db, 'events'), orderBy('createdAt', 'desc'), limit(30))),
        getDoc(doc(db, 'config', 'system')),
      ]);
      setUsers(uS.docs.map((d) => d.data() as UserProfile));
      setLiveRooms(rS.docs.map((d) => ({id: d.id, ...(d.data() as Omit<LiveRoom, 'id'>)})));
      setWithdrawals(wS.docs.map((d) => ({id: d.id, ...(d.data() as WithdrawalRequest)})));
      setAgencies(aS.docs.map((d) => ({id: d.id, ...(d.data() as Agency)})));
      setApps(apS.docs.map((d) => ({id: d.id, ...(d.data() as AgencyApplication)})));
      setTickets(tS.docs.map((d) => ({id: d.id, ...(d.data() as SupportTicket)})));
      setLogs(lS.docs.map((d) => ({id: d.id, ...(d.data() as AuditLog)})));
      setExpenses(exS.docs.map((d) => ({id: d.id, ...(d.data() as CompanyExpense)})));
      setGifts(gS.docs.map((d) => ({...(d.data() as GiftItem), id: d.id})));
      setGiftRecords(grS.docs.map((d) => ({id: d.id, ...(d.data() as GiftRecord)})));
      setBroadcasts(bS.docs.map((d) => ({id: d.id, ...(d.data() as BroadcastNotice)})));
      setEvents(evS.docs.map((d) => ({id: d.id, ...(d.data() as AppEvent)})));
      if (cfgS.exists()) {
        setSysCfg((prev) => ({...prev, ...(cfgS.data() as Partial<SystemConfig>)}));
      }
      await loadServerHealth();
    } catch (err) {
      console.error('Admin load error:', err);
      notify('Some admin collections could not be loaded.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [isAdmin]);

  const writeAudit = async (action: string, targetId: string, reason: string) => {
    if (!user) return;
    await addDoc(collection(db, 'auditLogs'), {
      actorId: user.uid,
      actorEmail: (user.email || '').slice(0, 120),
      action: action.slice(0, 80),
      targetId: targetId.slice(0, 128),
      reason: (reason || 'Admin action').slice(0, 300),
      createdAt: serverTimestamp(),
    });
  };

  const askConfirm = (action: ConfirmAction) => {
    setConfirmChecked(false);
    setConfirmModal(action);
  };

  const withinWindow = (ts: unknown): boolean => {
    if (reportWindow === 'all') return true;
    const d = toJsDate(ts);
    if (!d) return true;
    const days =
      reportWindow === 'daily' ? 1 : reportWindow === 'weekly' ? 7 : reportWindow === 'monthly' ? 30 : 365;
    return Date.now() - d.getTime() <= days * 24 * 60 * 60 * 1000;
  };

  const financialSummary = useMemo(() => {
    const filteredWd = withdrawals.filter((w) => withinWindow(w.createdAt));
    const filteredGifts = giftRecords.filter((g) => withinWindow(g.createdAt));
    const filteredExp = expenses.filter((e) => withinWindow(e.createdAt));

    const totalGiftCoins = filteredGifts.reduce((s, g) => s + (g.coins || 0), 0);
    const platformCoins = filteredGifts.reduce((s, g) => s + (g.platformFeeCoins || 0), 0);
    // Transparent conversion reference: 100 coins ≈ ₹10 gross platform turnover
    const estGrossRevenueInr = Math.round(totalGiftCoins * 0.1 * 100) / 100;
    const estPlatformFeeInr = Math.round(platformCoins * 0.1 * 100) / 100;
    const totalPaidWithdrawals = filteredWd
      .filter((w) => w.status === 'successful')
      .reduce((s, w) => s + (w.netInr || 0), 0);
    const totalTdsWithheld = filteredWd
      .filter((w) => w.status === 'successful')
      .reduce((s, w) => s + (w.tdsInr || 0), 0);
    const totalExpensesInr = filteredExp.reduce((s, e) => s + (e.amountInr || 0), 0);
    const netProfitInr = Math.round((estPlatformFeeInr - totalExpensesInr) * 100) / 100;

    return {
      totalGiftCoins,
      estGrossRevenueInr,
      estPlatformFeeInr,
      totalPaidWithdrawals,
      totalTdsWithheld,
      totalExpensesInr,
      netProfitInr,
      filteredWd,
      filteredExp,
    };
  }, [expenses, giftRecords, reportWindow, withdrawals]);

  if (!isAdmin) {
    return (
      <div className="max-w-md mx-auto py-16 text-center space-y-3">
        <ShieldAlert className="w-12 h-12 text-rose-500 mx-auto" />
        <h2 className="text-xl font-bold">Master Admin Access Only</h2>
        <p className="text-sm text-slate-500">
          {lang === 'hi'
            ? 'यह मास्टर कंट्रोल पैनल केवल अधिकृत एडमिन अकाउंट (nihalgrhr@gmail.com) या विभाग एडमिन के लिए है।'
            : 'This master control panel is restricted to authorized administrator accounts.'}
        </p>
      </div>
    );
  }

  const adjustCoins = async (u: UserProfile, delta: number) => {
    const reason = reasonNote.trim() || `Manual ${delta >= 0 ? 'credit' : 'debit'} of ${delta} coins`;
    askConfirm({
      title: lang === 'hi' ? 'कॉइन वॉलेट संशोधन की पुष्टि' : 'Confirm Coin Balance Adjustment',
      description: `${u.displayName} (ID ${u.numericId}): ${delta >= 0 ? '+' : ''}${delta} coins · Reason: ${reason}`,
      confirmLabel: lang === 'hi' ? 'हाँ, अपडेट करें' : 'Confirm Adjustment',
      run: async () => {
        await updateDoc(doc(db, 'users', u.uid), {coins: increment(delta), updatedAt: serverTimestamp()});
        await writeAudit(`adjust_coins_${delta}`, u.uid, reason);
        await pushNotification(
          u.uid,
          'Wallet adjusted by Admin',
          `${delta >= 0 ? '+' : ''}${delta} coins · Reason: ${reason}`,
          'system'
        );
        notify(`Updated ${u.displayName} (${delta >= 0 ? '+' : ''}${delta} coins)`, 'success');
        loadAll();
      },
    });
  };

  const assignUserRole = async (u: UserProfile, nextRole: UserRole) => {
    const reason = reasonNote.trim() || `Role changed ${u.role} → ${nextRole}`;
    askConfirm({
      title: lang === 'hi' ? 'रोल व अनुमति बदलने की पुष्टि' : 'Confirm Department Role Change',
      description: `${u.displayName} (ID ${u.numericId}) will be assigned "${nextRole}".`,
      confirmLabel: 'Update Role',
      danger: ELEVATED_ADMIN_ROLES.has(nextRole),
      run: async () => {
        await updateDoc(doc(db, 'users', u.uid), {role: nextRole, updatedAt: serverTimestamp()});
        if (ELEVATED_ADMIN_ROLES.has(nextRole)) {
          await setDoc(doc(db, 'admins', u.uid), {
            role: nextRole,
            assignedBy: user?.uid || '',
            updatedAt: serverTimestamp(),
          });
        } else {
          await deleteDoc(doc(db, 'admins', u.uid)).catch(() => {});
        }
        await writeAudit(`assign_role_${nextRole}`, u.uid, reason);
        notify(`${u.displayName} role updated to ${nextRole}`, 'success');
        loadAll();
      },
    });
  };

  const toggleBan = async (u: UserProfile) => {
    const banning = u.status === 'active';
    const reason = reasonNote.trim() || (banning ? 'Policy/fraud review restriction' : 'Restriction lifted');
    askConfirm({
      title: banning ? 'Ban Account & Block Phone Number' : 'Unban Account & Restore Phone',
      description: banning
        ? `${u.displayName} (ID ${u.numericId}) will be banned and their hashed mobile number blocked from creating a new ID.`
        : `Lift restriction for ${u.displayName} (ID ${u.numericId}).`,
      confirmLabel: banning ? 'Confirm Ban' : 'Restore Account',
      danger: banning,
      run: async () => {
        await updateDoc(doc(db, 'users', u.uid), {
          status: banning ? 'banned' : 'active',
          banReason: banning ? reason : '',
          updatedAt: serverTimestamp(),
        });
        if (u.phoneHash) {
          await updateDoc(doc(db, 'phoneRegistry', u.phoneHash), {
            status: banning ? 'banned' : 'active',
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
        await writeAudit(banning ? 'ban_user' : 'unban_user', u.uid, reason);
        notify(`${u.displayName} marked ${banning ? 'banned' : 'active'}`, 'success');
        loadAll();
      },
    });
  };

  const updateWithdrawal = async (wd: WithdrawalRequest, status: WithdrawalRequest['status']) => {
    if (!wd.id) return;
    const reason = reasonNote.trim() || `Status changed to ${status}`;
    const execute = async () => {
      await updateDoc(doc(db, 'withdrawals', wd.id!), {
        status,
        failureReason: status === 'failed' || status === 'rejected' ? reason : '',
        adminNote: reason,
        updatedAt: serverTimestamp(),
      });
      await writeAudit(`withdrawal_${status}`, wd.id!, `${wd.receiptNo}: ${reason}`);
      await pushNotification(
        wd.userId,
        `Withdrawal ${status.toUpperCase()}`,
        `${wd.receiptNo} (${formatInr(wd.netInr)}) — ${reason}`,
        'payout'
      );
      notify(`${wd.receiptNo} updated to ${status}`, 'success');
      loadAll();
    };
    if (status === 'successful' || status === 'rejected') {
      askConfirm({
        title: `Confirm Withdrawal ${status.toUpperCase()}`,
        description: `${wd.receiptNo} · ${wd.userName} · Net ${formatInr(wd.netInr)} via ${wd.method} (${wd.maskedDestination})`,
        confirmLabel: status === 'successful' ? 'Mark Paid' : 'Reject Request',
        danger: status === 'rejected',
        run: execute,
      });
    } else {
      await execute();
    }
  };

  const endLiveRoom = async (room: LiveRoom) => {
    askConfirm({
      title: 'End Active Live Room',
      description: `Force-end "${room.title}" by ${room.hostName}?`,
      confirmLabel: 'End Room',
      danger: true,
      run: async () => {
        await updateDoc(doc(db, 'rooms', room.id), {status: 'ended', updatedAt: serverTimestamp()});
        await writeAudit('end_live_room', room.id, reasonNote.trim() || 'Admin moderation stop');
        notify(`Room "${room.title}" ended.`, 'success');
        loadAll();
      },
    });
  };

  const addExpense = async () => {
    const amountInr = Number(expAmt);
    if (!Number.isFinite(amountInr) || amountInr <= 0 || expNote.trim().length < 2) {
      notify('Enter a valid INR amount and short note.', 'error');
      return;
    }
    askConfirm({
      title: 'Record Company Expense',
      description: `${expCat.toUpperCase()} · ${formatInr(amountInr)} · ${expNote.trim()}`,
      confirmLabel: 'Record Expense',
      run: async () => {
        await addDoc(collection(db, 'companyExpenses'), {
          category: expCat,
          amountInr,
          note: expNote.trim().slice(0, 240),
          actorId: user!.uid,
          createdAt: serverTimestamp(),
        });
        await writeAudit('add_company_expense', expCat, `${formatInr(amountInr)} - ${expNote.trim()}`);
        setExpAmt('');
        setExpNote('');
        notify('Expense recorded in P&L ledger.', 'success');
        loadAll();
      },
    });
  };

  const publishBroadcast = async () => {
    if (bcTitle.trim().length < 2 || bcBody.trim().length < 3) {
      notify('Enter notice title and body.', 'error');
      return;
    }
    await addDoc(collection(db, 'broadcasts'), {
      target: bcTarget,
      title: bcTitle.trim().slice(0, 120),
      body: bcBody.trim().slice(0, 400),
      actorId: user!.uid,
      createdAt: serverTimestamp(),
    });
    await writeAudit('publish_broadcast', bcTarget, bcTitle.trim());
    setBcTitle('');
    setBcBody('');
    notify('Broadcast notice published!', 'success');
    loadAll();
  };

  const createGift = async () => {
    const coins = Math.max(1, Math.round(Number(gCoins) || 0));
    if (gName.trim().length < 1) {
      notify('Gift name is required.', 'error');
      return;
    }
    const hostDiamonds = Math.round(coins * 0.7);
    const agencyDiamonds = Math.round(coins * 0.1);
    await addDoc(collection(db, 'gifts'), {
      name: gName.trim().slice(0, 60),
      category: gCat,
      coins,
      hostDiamonds,
      agencyDiamonds,
      icon: gIcon.trim().slice(0, 8) || '🎁',
      active: true,
    });
    await writeAudit('create_gift', gName.trim(), `${coins} coins (70/10/20 split)`);
    setGName('');
    setGCoins('50');
    notify('Gift added to catalog!', 'success');
    loadAll();
  };

  const saveSystemConfig = async (nextCfg: SystemConfig) => {
    const isCritical =
      nextCfg.maintenanceMode !== sysCfg.maintenanceMode || nextCfg.liveEnabled !== sysCfg.liveEnabled;
    const cleanApkUrl = (nextCfg.apkDownloadUrl || '').trim().slice(0, 300);
    if (cleanApkUrl && !/^https:\/\/[^\s]+$/i.test(cleanApkUrl)) {
      notify(
        lang === 'hi'
          ? 'APK डाउनलोड लिंक सुरक्षित https:// से शुरू होना चाहिए।'
          : 'APK download URL must start with https://',
        'error'
      );
      return;
    }
    const execute = async () => {
      await setDoc(doc(db, 'config', 'system'), {
        maintenanceMode: Boolean(nextCfg.maintenanceMode),
        liveEnabled: Boolean(nextCfg.liveEnabled),
        bannerText: (nextCfg.bannerText || '').slice(0, 200),
        defaultLanguage: (nextCfg.defaultLanguage || 'hi').slice(0, 16),
        defaultCountry: (nextCfg.defaultCountry || 'India').slice(0, 40),
        appVersion: (nextCfg.appVersion || '2026.1.0').slice(0, 24),
        apkDownloadUrl: cleanApkUrl,
        updatedAt: serverTimestamp(),
      });
      await writeAudit(
        'update_system_config',
        'system',
        `maintenance=${nextCfg.maintenanceMode} liveEnabled=${nextCfg.liveEnabled} apkSet=${Boolean(cleanApkUrl)}`
      );
      setSysCfg({...nextCfg, apkDownloadUrl: cleanApkUrl});
      notify('System configuration updated!', 'success');
    };
    if (isCritical) {
      askConfirm({
        title: 'Critical System Control Change',
        description: `Set Maintenance Mode = ${String(nextCfg.maintenanceMode)} · Live Streaming Enabled = ${String(nextCfg.liveEnabled)}`,
        confirmLabel: 'Apply System Change',
        danger: nextCfg.maintenanceMode || !nextCfg.liveEnabled,
        run: execute,
      });
    } else {
      await execute();
    }
  };

  const createEvent = async () => {
    if (evTitle.trim().length < 2 || evDesc.trim().length < 3) {
      notify('Enter event title and description.', 'error');
      return;
    }
    await addDoc(collection(db, 'events'), {
      title: evTitle.trim().slice(0, 100),
      cadence: evCadence,
      description: evDesc.trim().slice(0, 300),
      prizeLabel: (evPrize.trim() || 'Badges & Coins').slice(0, 80),
      creatorId: user!.uid,
      participantsCount: 0,
      createdAt: serverTimestamp(),
    });
    await writeAudit('create_event', evCadence, evTitle.trim());
    setEvTitle('');
    setEvDesc('');
    notify('Platform event created!', 'success');
    loadAll();
  };

  const downloadSafeBackup = () => {
    // Explicitly excludes OTPs, passwords, full bank numbers, and private DMs
    const backup = {
      exportedAt: new Date().toISOString(),
      app: 'StarLive',
      privacyNotice: 'OTPs, passwords, full bank numbers, and private DMs are intentionally excluded.',
      systemConfig: sysCfg,
      summary: {
        usersCount: users.length,
        hostsCount: users.filter((u) => u.isHost).length,
        agenciesCount: agencies.length,
        roomsCount: liveRooms.length,
        withdrawalsCount: withdrawals.length,
        expensesCount: expenses.length,
        auditLogsCount: logs.length,
      },
      usersPublic: users.map((u) => ({
        numericId: u.numericId,
        displayName: u.displayName,
        role: u.role,
        status: u.status,
        isHost: Boolean(u.isHost),
        coins: u.coins,
        diamonds: u.diamonds,
        phoneVerified: Boolean(u.phoneVerified),
        maskedPhone: u.maskedPhone || null,
        accountLocked: Boolean(u.accountLocked),
      })),
      agencies: agencies.map((a) => ({
        name: a.name,
        code: a.code,
        tier: a.tier,
        commissionRatePct: a.commissionRatePct,
        hostCount: a.hostCount,
      })),
      withdrawalsMasked: withdrawals.map((w) => ({
        receiptNo: w.receiptNo,
        userName: w.userName,
        method: w.method,
        maskedDestination: w.maskedDestination,
        grossInr: w.grossInr,
        tdsInr: w.tdsInr,
        netInr: w.netInr,
        status: w.status,
      })),
      companyExpenses: expenses.map((e) => ({
        category: e.category,
        amountInr: e.amountInr,
        note: e.note,
      })),
      auditLogs: logs.map((l) => ({
        action: l.action,
        targetId: l.targetId,
        reason: l.reason,
        actorEmail: l.actorEmail || l.actorId,
      })),
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `StarLive_SafeBackup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Safe JSON backup downloaded (no sensitive credentials included).', 'success');
  };

  const exportCsv = (kind: 'users' | 'withdrawals' | 'expenses' | 'agencies' | 'audit') => {
    const stamp = `${reportWindow}_${new Date().toISOString().slice(0, 10)}`;
    if (kind === 'users') {
      downloadCsvFile(
        `StarLive_Users_${stamp}.csv`,
        ['NumericID', 'DisplayName', 'Role', 'Status', 'Coins', 'Diamonds', 'PhoneVerified', 'MaskedPhone', 'Locked'],
        users.map((u) => [
          u.numericId,
          u.displayName,
          u.role,
          u.status,
          u.coins,
          u.diamonds,
          u.phoneVerified ? 'Yes' : 'No',
          u.maskedPhone || 'N/A',
          u.accountLocked ? 'Yes' : 'No',
        ])
      );
    } else if (kind === 'withdrawals') {
      downloadCsvFile(
        `StarLive_Withdrawals_${stamp}.csv`,
        ['ReceiptNo', 'UserName', 'Method', 'MaskedDestination', 'GrossINR', 'TDS_INR', 'NetINR', 'Status'],
        financialSummary.filteredWd.map((w) => [
          w.receiptNo,
          w.userName,
          w.method,
          w.maskedDestination,
          w.grossInr,
          w.tdsInr,
          w.netInr,
          w.status,
        ])
      );
    } else if (kind === 'expenses') {
      downloadCsvFile(
        `StarLive_Expenses_${stamp}.csv`,
        ['Category', 'AmountINR', 'Note', 'ActorUID'],
        financialSummary.filteredExp.map((e) => [e.category, e.amountInr, e.note, e.actorId])
      );
    } else if (kind === 'agencies') {
      downloadCsvFile(
        `StarLive_Agencies_${stamp}.csv`,
        ['Name', 'Code', 'Tier', 'CommissionPct', 'HostCount'],
        agencies.map((a) => [a.name, a.code, a.tier, a.commissionRatePct, a.hostCount])
      );
    } else {
      downloadCsvFile(
        `StarLive_AuditLog_${stamp}.csv`,
        ['Action', 'TargetID', 'Reason', 'ActorEmail'],
        logs.map((l) => [l.action, l.targetId, l.reason, l.actorEmail || l.actorId])
      );
    }
    notify(`Exported ${kind} CSV (${reportWindow}) for Excel!`, 'success');
  };

  const pendingWdCount = withdrawals.filter((w) => w.status === 'pending' || w.status === 'processing').length;
  const activeRealRooms = liveRooms.filter((r) => r.status === 'live');
  const hostProfiles = useMemo(
    () => users.filter((u) => u.isHost || u.role === 'host' || liveRooms.some((r) => r.hostId === u.uid)),
    [liveRooms, users]
  );
  const newUsersToday = users.filter((u) => {
    const dt = toJsDate(u.createdAt);
    return dt ? Date.now() - dt.getTime() <= 24 * 60 * 60 * 1000 : false;
  }).length;
  const filteredUsers = users.filter((u) => {
    const matchSearch =
      u.displayName.toLowerCase().includes(search.toLowerCase()) ||
      u.numericId.includes(search) ||
      u.role.toLowerCase().includes(search.toLowerCase());
    const matchDept = deptFilter === 'all' || u.role === deptFilter;
    return matchSearch && matchDept;
  });
  const filteredTickets = tickets.filter((tk) => {
    if (ticketFilter === 'all') return true;
    if (ticketFilter === 'open') return tk.status === 'open' || tk.status === 'in_review';
    if (ticketFilter === 'resolved') return tk.status === 'resolved' || tk.status === 'closed';
    return tk.category === ticketFilter;
  });

  const tabs: [AdminTab, string][] = [
    ['overview', lang === 'hi' ? 'डैशबोर्ड' : 'Overview'],
    ['hosts', lang === 'hi' ? `होस्ट मॉनिटरिंग (${hostProfiles.length})` : `Hosts (${hostProfiles.length})`],
    ['live', `Live (${activeRealRooms.length})`],
    ['finance', lang === 'hi' ? 'कंपनी P&L व खर्च' : 'P&L & Expenses'],
    ['users', `Users & Roles (${users.length})`],
    ['withdrawals', `Payouts (${pendingWdCount})`],
    ['agencies', `Agencies (${agencies.length})`],
    ['departments', lang === 'hi' ? 'विभाग' : 'Departments'],
    ['broadcasts', `Broadcasts (${broadcasts.length})`],
    ['events', `Events (${events.length})`],
    ['gifts', `Gifts (${gifts.length})`],
    ['tickets', `Tickets (${tickets.filter((t) => t.status === 'open').length})`],
    ['legal', lang === 'hi' ? 'कानूनी' : 'Legal'],
    ['system', lang === 'hi' ? 'सिस्टम कंट्रोल' : 'System'],
    ['audit', `Audit (${logs.length})`],
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:mb-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-display font-bold">
            {lang === 'hi' ? 'मास्टर कंट्रोल व कंपनी प्रबंधन' : 'Master Admin & Company Console'}
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Signed in as {profile?.displayName} · Role: <strong className="capitalize">{profile?.role}</strong> · Zero-exposure privacy enforced
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            onClick={loadAll}
            disabled={loading}
            className="min-h-[38px] px-3 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            onClick={downloadSafeBackup}
            className="min-h-[38px] px-3 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <DatabaseBackup className="w-3.5 h-3.5 text-sky-500" />
            Backup JSON
          </button>
          <button
            onClick={() => window.print()}
            className="min-h-[38px] px-3 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            PDF / Print
          </button>
        </div>
      </div>

      {/* Real DB vs Demo Showcase & Privacy Assurance Strip */}
      <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-4 py-2.5 text-xs text-amber-700 dark:text-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <span>
          <strong>Data Integrity:</strong> All metrics below come strictly from real Firestore collections (separate from home-screen Demo Showcase cards).
        </span>
        <span className="shrink-0 font-semibold">Privacy: OTPs, passwords, full bank numbers &amp; DMs hidden</span>
      </div>

      {/* Shared Audit Reason Box + Export Window */}
      <div className="flex flex-col md:flex-row gap-2 print:hidden">
        <input
          value={reasonNote}
          onChange={(e) => setReasonNote(e.target.value)}
          placeholder={lang === 'hi' ? 'एडमिन एक्शन का कारण लिखें (ऑडिट लॉग के लिए अनिवार्य)...' : 'Action / approval reason (recorded in immutable audit log)...'}
          className="flex-1 min-h-[40px] px-4 rounded-xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 text-xs"
        />
        <select
          value={reportWindow}
          onChange={(e) => setReportWindow(e.target.value as typeof reportWindow)}
          aria-label="Report period"
          className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 text-xs font-medium"
        >
          <option value="daily">Daily (24h)</option>
          <option value="weekly">Weekly (7d)</option>
          <option value="monthly">Monthly (30d)</option>
          <option value="annual">Annual (365d)</option>
          <option value="all">All Time</option>
        </select>
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {(['users', 'withdrawals', 'expenses', 'agencies', 'audit'] as const).map((k) => (
            <button
              key={k}
              onClick={() => exportCsv(k)}
              className="min-h-[40px] px-2.5 rounded-xl border border-slate-300 dark:border-white/15 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Download className="w-3 h-3" /> {k}
            </button>
          ))}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-white/5 rounded-xl overflow-x-auto print:hidden">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
              tab === id ? 'bg-white dark:bg-[#1c1f2b] shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: Overview & Department Summary */}
      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              [lang === 'hi' ? 'कुल रजिस्टर्ड यूजर' : 'Registered Users', users.length, Users, `+${newUsersToday} today`],
              [lang === 'hi' ? 'वेरिफाइड होस्ट' : 'Verified Hosts', hostProfiles.length, Activity, `${agencies.length} agencies`],
              [lang === 'hi' ? 'चालू लाइव रूम' : 'Active Live Rooms', activeRealRooms.length, Radio, `WS: ${serverStatus?.activeWsConnections ?? 0} online`],
              [lang === 'hi' ? 'कुल भुगतान' : 'Completed Payouts', formatInr(financialSummary.totalPaidWithdrawals), Coins, `${tickets.filter((t) => t.status === 'open').length} open tickets`],
            ].map(([label, val, Icon, sub]) => {
              const Cmp = Icon as React.ElementType;
              return (
                <div key={String(label)} className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-5">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>{String(label)}</span>
                    <Cmp className="w-4 h-4 text-rose-500" />
                  </div>
                  <div className="text-2xl font-display font-bold font-mono-num mt-2">{String(val)}</div>
                  <div className="text-[11px] text-slate-400 mt-1">{String(sub)}</div>
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-5 space-y-3">
            <h3 className="text-sm font-semibold">Department Access Matrix (Click to Open Dashboard)</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {DEPARTMENT_ROLES.filter((d) => d.role !== 'user').map((d) => {
                const count = users.filter((u) => u.role === d.role).length;
                return (
                  <button
                    key={d.role}
                    onClick={() => {
                      setActiveDeptRole(d.role);
                      setTab('departments');
                    }}
                    className="text-left rounded-xl border border-slate-200 dark:border-white/10 hover:border-rose-500/50 p-3 flex items-center justify-between transition-colors"
                  >
                    <div>
                      <div className="font-semibold">{d.label}</div>
                      <div className="text-slate-500 text-[11px]">{d.scope}</div>
                    </div>
                    <span className="font-mono-num font-bold text-rose-500">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Owner-Only Live Staff & Activity Radar ("कौन काम कर रहा है · क्या हो रहा है · क्या रुका है") */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">
                  {lang === 'hi' ? 'अभी कौन-कौन काम कर रहा है' : 'Active Staff & Live Team'}
                </h3>
                <span className="font-mono-num text-[11px] font-bold text-emerald-500">
                  {users.filter((u) => u.role !== 'user' && u.status === 'active').length} {lang === 'hi' ? 'स्टाफ' : 'staff'} · {activeRealRooms.length} {lang === 'hi' ? 'लाइव होस्ट' : 'live'}
                </span>
              </div>
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {users
                  .filter((u) => u.role !== 'user' && u.status === 'active')
                  .slice(0, 10)
                  .map((staff) => (
                    <div
                      key={staff.uid}
                      className="rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/10 px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{staff.displayName}</div>
                        <div className="text-[11px] text-slate-500 font-mono-num">ID {staff.numericId}</div>
                      </div>
                      <span className="text-[11px] font-semibold capitalize text-violet-600 dark:text-violet-300 shrink-0">
                        {staff.role.replace('_', ' ')}
                      </span>
                    </div>
                  ))}
                {users.filter((u) => u.role !== 'user' && u.status === 'active').length === 0 && (
                  <p className="text-slate-500 py-3">
                    {lang === 'hi' ? 'अभी कोई अतिरिक्त स्टाफ असाइन नहीं है।' : 'No additional staff roles assigned yet.'}
                  </p>
                )}
              </div>
              {activeRealRooms.length > 0 && (
                <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-1.5">
                  <div className="font-semibold text-[11px] text-rose-500">
                    {lang === 'hi' ? 'अभी लाइव चल रहे होस्ट:' : 'Currently Live Hosts:'}
                  </div>
                  {activeRealRooms.slice(0, 5).map((r) => (
                    <div key={r.id} className="flex items-center justify-between text-[11px]">
                      <span className="truncate font-medium">{r.hostName} — {r.title}</span>
                      <span className="font-mono-num text-emerald-500 shrink-0">{r.viewersCount} watching</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">
                  {lang === 'hi' ? 'क्या चल रहा है / क्या बाकी या बंद है' : 'System Pulse & Pending Alerts'}
                </h3>
                <span className="font-mono-num text-[11px] text-slate-400">
                  {serverStatus?.ok ? 'Online' : 'Checking'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={() => setTab('tickets')}
                  className="text-left rounded-xl border border-slate-200 dark:border-white/10 hover:border-amber-500/50 p-3"
                >
                  <div className="text-[11px] text-slate-500">{lang === 'hi' ? 'खुली शिकायतें' : 'Open Tickets'}</div>
                  <div className="text-lg font-bold font-mono-num text-amber-500">
                    {tickets.filter((tk) => tk.status === 'open' || tk.status === 'in_review').length}
                  </div>
                </button>
                <button
                  onClick={() => setTab('withdrawals')}
                  className="text-left rounded-xl border border-slate-200 dark:border-white/10 hover:border-rose-500/50 p-3"
                >
                  <div className="text-[11px] text-slate-500">{lang === 'hi' ? 'पेंडिंग पेआउट' : 'Pending Payouts'}</div>
                  <div className="text-lg font-bold font-mono-num text-rose-500">{pendingWdCount}</div>
                </button>
                <button
                  onClick={() => setTab('agencies')}
                  className="text-left rounded-xl border border-slate-200 dark:border-white/10 hover:border-sky-500/50 p-3"
                >
                  <div className="text-[11px] text-slate-500">{lang === 'hi' ? 'एजेंसी आवेदन' : 'Agency Requests'}</div>
                  <div className="text-lg font-bold font-mono-num text-sky-500">
                    {apps.filter((a) => a.status === 'pending').length}
                  </div>
                </button>
                <button
                  onClick={() => setTab('users')}
                  className="text-left rounded-xl border border-slate-200 dark:border-white/10 hover:border-red-500/50 p-3"
                >
                  <div className="text-[11px] text-slate-500">{lang === 'hi' ? 'ब्लॉक/लॉक यूजर' : 'Banned / Locked'}</div>
                  <div className="text-lg font-bold font-mono-num text-red-500">
                    {users.filter((u) => u.status === 'banned' || u.accountLocked).length}
                  </div>
                </button>
              </div>
              <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-slate-500">Live Streaming</span>
                  <span className={sysCfg.liveEnabled && !sysCfg.maintenanceMode ? 'text-emerald-500 font-semibold' : 'text-amber-500 font-semibold'}>
                    {sysCfg.maintenanceMode ? 'Maintenance Mode' : sysCfg.liveEnabled ? 'Working' : 'Paused'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">AI Moderation</span>
                  <span className={serverStatus?.aiConfigured ? 'text-emerald-500 font-semibold' : 'text-amber-500 font-semibold'}>
                    {serverStatus?.aiConfigured ? 'Active' : 'API Key Missing'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">SMS OTP Gateway</span>
                  <span className={serverStatus?.smsGatewayConfigured ? 'text-emerald-500 font-semibold' : 'text-amber-500 font-semibold'}>
                    {serverStatus?.smsGatewayConfigured ? 'Live SMS Active' : 'Sandbox Preview Mode'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Unified Recent Activity Feed */}
          <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">
                {lang === 'hi' ? 'हाल की सभी गतिविधियाँ (Owner Feed)' : 'Recent Platform Activity (Owner Only)'}
              </h3>
              <button onClick={() => setTab('audit')} className="text-[11px] font-semibold text-rose-500">
                {lang === 'hi' ? 'पूरा ऑडिट लॉग' : 'View Audit Log'}
              </button>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-white/10 max-h-60 overflow-y-auto">
              {[
                ...logs.slice(0, 6).map((l) => ({
                  id: `log-${l.id}`,
                  badge: 'ADMIN',
                  title: `${l.action} → ${l.targetId}`,
                  sub: `${l.reason} · ${l.actorEmail || l.actorId}`,
                  ts: toJsDate(l.createdAt)?.getTime() || 0,
                })),
                ...tickets.slice(0, 4).map((tk) => ({
                  id: `tk-${tk.id}`,
                  badge: 'TICKET',
                  title: `${tk.subject} (${tk.status})`,
                  sub: `${tk.userName} · ${tk.category}`,
                  ts: toJsDate(tk.createdAt)?.getTime() || 0,
                })),
                ...withdrawals.slice(0, 4).map((w) => ({
                  id: `wd-${w.id}`,
                  badge: 'PAYOUT',
                  title: `${w.userName} — ${formatInr(w.netInr)} (${w.status})`,
                  sub: `${w.method} · ${w.receiptNo}`,
                  ts: toJsDate(w.createdAt)?.getTime() || 0,
                })),
              ]
                .sort((a, b) => b.ts - a.ts)
                .slice(0, 10)
                .map((ev) => (
                  <div key={ev.id} className="py-2.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold truncate">
                        <span className="text-[10px] font-bold text-rose-500 mr-1.5">[{ev.badge}]</span>
                        {ev.title}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">{ev.sub}</div>
                    </div>
                    <span className="text-[10px] font-mono-num text-slate-400 shrink-0">
                      {ev.ts ? new Date(ev.ts).toLocaleString('en-IN', {dateStyle: 'short', timeStyle: 'short'}) : 'Recent'}
                    </span>
                  </div>
                ))}
              {logs.length === 0 && tickets.length === 0 && withdrawals.length === 0 && (
                <p className="py-4 text-slate-500">
                  {lang === 'hi' ? 'अभी कोई नई गतिविधि दर्ज नहीं है।' : 'No recent activity recorded yet.'}
                </p>
              )}
            </div>
          </div>

          {/* Android App Packaging Kit (Owner Guide) */}
          <div className="rounded-2xl bg-gradient-to-r from-violet-600/12 via-fuchsia-500/10 to-amber-500/12 border border-violet-500/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
            <div className="space-y-1">
              <div className="text-sm font-bold">
                {lang === 'hi' ? 'Android इंस्टॉल व APK पैकेजिंग गाइड' : 'Android Install & APK Packaging Kit'}
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                {lang === 'hi'
                  ? 'ब्राउज़र के अंदर सीधी .apk बाइनरी नहीं बनती। पहले AI Studio के Publish बटन से ऐप को लाइव https:// लिंक पर डालें, फिर उसी लिंक को Chrome में खोलकर तुरंत इंस्टॉल करें—या pwabuilder.com पर डालकर Android .apk / Play Store .aab पैकेज बना लें।'
                  : 'Web browsers cannot compile native .apk binaries directly. Publish this app to get a live https:// URL (which removes the Cookie check screen), install directly in Chrome, or package it into an Android .apk / Play Store .aab via pwabuilder.com.'}
              </p>
            </div>
            <button
              onClick={() => {
                const kit = {
                  appName: 'StarLive',
                  packageSuggestion: 'in.starlive.app',
                  generatedAt: new Date().toISOString(),
                  currentOrigin: window.location.origin,
                  note: 'Use your PUBLISHED public https:// URL (not ais-dev preview URL or saved content:// file) in pwabuilder.com to generate a signed Android APK/AAB.',
                  icons: [
                    '/pwa-192x192.png',
                    '/pwa-512x512.png',
                    '/pwa-maskable-512x512.png',
                    '/apple-touch-icon.png',
                  ],
                  steps: [
                    '1. Click Publish inside AI Studio to deploy StarLive to a public https:// URL.',
                    '2. Open that public URL in Google Chrome on Android (fixes Cookie check screen).',
                    '3. Tap menu (⋮) -> Install app / Add to Home screen.',
                    '4. For Play Store / standalone APK, paste the public URL into https://www.pwabuilder.com and download the Android package.',
                  ],
                };
                const blob = new Blob([JSON.stringify(kit, null, 2)], {type: 'application/json'});
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'StarLive_Android_Package_Kit.json';
                a.click();
                URL.revokeObjectURL(url);
                notify(lang === 'hi' ? 'Android पैकेजिंग किट डाउनलोड हो गई!' : 'Android Packaging Kit downloaded!', 'success');
              }}
              className="min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 font-semibold inline-flex items-center justify-center gap-1.5 shrink-0"
            >
              <Download className="w-4 h-4" />
              <span>{lang === 'hi' ? 'Android किट डाउनलोड' : 'Download Android Kit'}</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 1B: Complete Host Performance Monitoring */}
      {tab === 'hosts' && (
        <HostMonitoringPanel
          hosts={hostProfiles}
          rooms={liveRooms}
          giftRecords={giftRecords}
          withdrawals={withdrawals}
          agencies={agencies}
          tickets={tickets}
          lang={lang}
        />
      )}

      {/* TAB 2: Live Monitoring & Server Health */}
      {tab === 'live' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-4 text-xs">
              <div className="flex items-center justify-between text-slate-500"><span>Server Uptime</span><Server className="w-4 h-4 text-emerald-500" /></div>
              <div className="text-xl font-bold font-mono-num mt-1">{serverStatus?.uptimeSeconds ?? 0}s</div>
              <div className="text-[11px] text-slate-400">RSS {serverStatus?.memoryRssMb ?? 0} MB · Heap {serverStatus?.heapUsedMb ?? 0} MB</div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-4 text-xs">
              <div className="text-slate-500">WebSocket Connections</div>
              <div className="text-xl font-bold font-mono-num mt-1">{serverStatus?.activeWsConnections ?? 0}</div>
              <div className="text-[11px] text-slate-400">{serverStatus?.activeWsRooms ?? 0} active WS rooms</div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-4 text-xs">
              <div className="text-slate-500">AI Moderation &amp; Help</div>
              <div className="text-xl font-bold mt-1">{serverStatus?.aiConfigured ? 'Ready' : 'Key Missing'}</div>
              <div className="text-[11px] text-slate-400">Server-side proxy</div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-4 text-xs">
              <div className="text-slate-500">SMS OTP Gateway</div>
              <div className="text-xl font-bold mt-1">{serverStatus?.smsGatewayConfigured ? 'Live SMS' : 'Sandbox Preview'}</div>
              <div className="text-[11px] text-slate-400">Crypto-hashed + 5-min expiry</div>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 divide-y divide-slate-200 dark:divide-white/10 text-xs">
            {activeRealRooms.map((r) => (
              <div key={r.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="font-semibold">{r.title}</div>
                  <div className="text-slate-500">
                    {r.hostName} · {r.mode.toUpperCase()} · {r.language} · {r.viewersCount} viewers · {r.giftDiamonds}♦ gifts
                  </div>
                </div>
                <button
                  onClick={() => endLiveRoom(r)}
                  className="self-start sm:self-auto min-h-[34px] px-3 rounded-lg bg-rose-600/15 text-rose-500 font-semibold"
                >
                  Force End
                </button>
              </div>
            ))}
            {activeRealRooms.length === 0 && (
              <div className="p-8 text-center text-slate-500">No live Firestore broadcasts active right now.</div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Company P&L & Expenses */}
      {tab === 'finance' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              ['Gift Turnover (est.)', formatInr(financialSummary.estGrossRevenueInr), `${financialSummary.totalGiftCoins} coins`],
              ['Platform Share (20%)', formatInr(financialSummary.estPlatformFeeInr), 'Transparent split'],
              ['Company Expenses', formatInr(financialSummary.totalExpensesInr), `${financialSummary.filteredExp.length} entries`],
              ['Estimated Net P&L', formatInr(financialSummary.netProfitInr), `TDS withheld: ${formatInr(financialSummary.totalTdsWithheld)}`],
            ].map(([label, val, sub]) => (
              <div key={String(label)} className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-5">
                <div className="text-xs text-slate-500 flex items-center justify-between">
                  <span>{String(label)}</span>
                  <TrendingUp className="w-4 h-4 text-emerald-500" />
                </div>
                <div className="text-xl font-bold font-mono-num mt-1.5">{String(val)}</div>
                <div className="text-[11px] text-slate-400 mt-1">{String(sub)}</div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-5 space-y-3">
            <h3 className="text-sm font-semibold">Record Company Expense / Refund</h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
              <select
                value={expCat}
                onChange={(e) => setExpCat(e.target.value as CompanyExpense['category'])}
                className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15"
              >
                <option value="server">Server / Cloud</option>
                <option value="advertising">Advertising</option>
                <option value="refund">User Refund</option>
                <option value="operations">Operations</option>
                <option value="tax">Tax / Compliance</option>
                <option value="other">Other</option>
              </select>
              <input
                type="number"
                value={expAmt}
                onChange={(e) => setExpAmt(e.target.value)}
                placeholder="Amount (INR)"
                className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15 font-mono-num"
              />
              <input
                value={expNote}
                onChange={(e) => setExpNote(e.target.value)}
                placeholder="Invoice / expense note"
                className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15"
              />
              <button
                onClick={addExpense}
                className="min-h-[40px] rounded-xl bg-rose-600 text-white font-semibold"
              >
                Add Expense
              </button>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 divide-y divide-slate-200 dark:divide-white/10 text-xs">
            {expenses.map((ex) => (
              <div key={ex.id} className="p-3.5 flex items-center justify-between gap-2">
                <div>
                  <span className="font-semibold uppercase text-rose-500 mr-2">{ex.category}</span>
                  <span>{ex.note}</span>
                </div>
                <span className="font-mono-num font-bold">{formatInr(ex.amountInr)}</span>
              </div>
            ))}
            {expenses.length === 0 && <div className="p-8 text-center text-slate-500">No company expenses logged yet.</div>}
          </div>
        </div>
      )}

      {/* TAB 4: Users, Department Roles & Ban Phone Sync */}
      {tab === 'users' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, StarLive ID, or role..."
              className="flex-1 min-w-[200px] max-w-sm min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 text-xs"
            />
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 text-xs"
            >
              <option value="all">All Roles</option>
              {DEPARTMENT_ROLES.map((d) => (
                <option key={d.role} value={d.role}>{d.label}</option>
              ))}
            </select>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-white/10 text-slate-500">
                <tr>
                  <th className="py-3 px-4">User / ID</th>
                  <th className="py-3 px-4">Department Role</th>
                  <th className="py-3 px-4">Mobile Status</th>
                  <th className="py-3 px-4">Coins / Diamonds</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                {filteredUsers.map((u) => (
                  <tr key={u.uid}>
                    <td className="py-3 px-4">
                      <div className="font-semibold">{u.displayName}</div>
                      <div className="text-[11px] text-slate-500 font-mono-num">ID {u.numericId}</div>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={u.role}
                        onChange={(e) => assignUserRole(u, e.target.value as UserRole)}
                        className="min-h-[32px] px-2 rounded-lg bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15 text-[11px]"
                      >
                        {DEPARTMENT_ROLES.map((d) => (
                          <option key={d.role} value={d.role}>{d.label}</option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4 text-[11px]">
                      {u.phoneVerified ? (
                        <span className="text-emerald-500 font-mono-num">{u.maskedPhone}</span>
                      ) : (
                        <span className="text-slate-400">Unverified</span>
                      )}
                      {u.accountLocked && <span className="ml-1 text-amber-500">(Locked)</span>}
                    </td>
                    <td className="py-3 px-4 font-mono-num">{u.coins} / {u.diamonds}♦</td>
                    <td className={`py-3 px-4 font-semibold capitalize ${u.status === 'active' ? 'text-emerald-500' : 'text-rose-500'}`}>
                      {u.status}
                    </td>
                    <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        onClick={() => adjustCoins(u, 100)}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 text-amber-500 font-semibold"
                      >
                        +100c
                      </button>
                      <button
                        onClick={() => toggleBan(u)}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-500/20 text-rose-500 font-semibold"
                      >
                        {u.status === 'active' ? 'Ban' : 'Unban'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: Withdrawals */}
      {tab === 'withdrawals' && (
        <div className="space-y-3">
          {withdrawals.map((wd) => (
            <div key={wd.id} className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
              <div>
                <div className="font-semibold font-mono-num">
                  {wd.receiptNo} · {wd.userName} · {wd.method} ({wd.maskedDestination})
                </div>
                <div className="text-slate-500 font-mono-num mt-0.5">
                  Gross {formatInr(wd.grossInr)} · TDS {formatInr(wd.tdsInr)} · Net{' '}
                  <strong className="text-emerald-500">{formatInr(wd.netInr)}</strong>
                </div>
                <div className="mt-1 capitalize font-semibold text-amber-500">Status: {wd.status}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => updateWithdrawal(wd, 'processing')}
                  className="min-h-[36px] px-3 rounded-xl bg-sky-600/20 text-sky-400 font-semibold"
                >
                  Processing
                </button>
                <button
                  onClick={() => updateWithdrawal(wd, 'successful')}
                  className="min-h-[36px] px-3 rounded-xl bg-emerald-600 text-white font-semibold inline-flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" /> Approve &amp; Paid
                </button>
                <button
                  onClick={() => updateWithdrawal(wd, 'rejected')}
                  className="min-h-[36px] px-3 rounded-xl bg-rose-600/20 text-rose-500 font-semibold inline-flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" /> Reject
                </button>
              </div>
            </div>
          ))}
          {withdrawals.length === 0 && (
            <div className="text-center text-xs text-slate-500 py-8">No withdrawal requests in queue.</div>
          )}
        </div>
      )}

      {/* TAB 6: Agencies */}
      {tab === 'agencies' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {apps.map((app) => (
              <div key={app.id} className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-4 text-xs space-y-2">
                <div className="font-semibold">{app.applicantName} → {app.agencyName}</div>
                <div className="text-slate-500 capitalize">Status: {app.status}</div>
                {app.status === 'pending' && app.id && (
                  <div className="flex gap-2">
                    <button
                      onClick={async () => {
                        await updateDoc(doc(db, 'agencyApplications', app.id!), {status: 'approved', note: 'Approved by Admin'});
                        await writeAudit('approve_agency_app', app.id!, app.applicantName);
                        loadAll();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold"
                    >
                      Approve
                    </button>
                    <button
                      onClick={async () => {
                        await updateDoc(doc(db, 'agencyApplications', app.id!), {status: 'rejected', note: reasonNote || 'Rejected'});
                        await writeAudit('reject_agency_app', app.id!, app.applicantName);
                        loadAll();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-rose-600/20 text-rose-500 font-semibold"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-white/10 text-slate-500">
                <tr>
                  <th className="py-3 px-4">Agency / Code</th>
                  <th className="py-3 px-4">Tier / Commission</th>
                  <th className="py-3 px-4">Hosts (Active / Inactive)</th>
                  <th className="py-3 px-4">Est. Commission</th>
                  <th className="py-3 px-4">Complaints</th>
                  <th className="py-3 px-4 text-right">Export</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                {agencies.map((ag) => {
                  const agHosts = users.filter((u) => u.agencyId === ag.id || u.agencyId === ag.code);
                  const agActive = agHosts.filter((u) => u.status === 'active' && (u.liveMinutes || 0) > 0).length;
                  const agInactive = Math.max(0, agHosts.length - agActive);
                  const agComplaints = tickets.filter((t) => t.category === 'agency' && t.targetId === ag.id).length;
                  const agEstInr = Math.round((ag.totalEarningsInr || 0) * 100) / 100;
                  return (
                    <tr key={ag.id}>
                      <td className="py-3 px-4">
                        <div className="font-semibold flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 text-amber-500" /> {ag.name}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-num">{ag.code}</div>
                      </td>
                      <td className="py-3 px-4 capitalize font-mono-num">{ag.tier} · {ag.commissionRatePct}%</td>
                      <td className="py-3 px-4 font-mono-num">
                        {Math.max(ag.hostCount, agHosts.length)} ({agActive} / {agInactive})
                      </td>
                      <td className="py-3 px-4 font-mono-num text-emerald-500">{formatInr(agEstInr)}</td>
                      <td className="py-3 px-4 font-mono-num">{agComplaints}</td>
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() =>
                            downloadCsvFile(
                              `StarLive_Agency_${ag.code}.csv`,
                              ['Agency', 'Code', 'Tier', 'CommissionPct', 'TotalHosts', 'Active', 'Inactive', 'Complaints'],
                              [[ag.name, ag.code, ag.tier, ag.commissionRatePct, Math.max(ag.hostCount, agHosts.length), agActive, agInactive, agComplaints]]
                            )
                          }
                          className="px-2.5 py-1 rounded-lg bg-emerald-600/15 text-emerald-500 font-semibold"
                        >
                          CSV
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 6B: Department Dashboards & Staff */}
      {tab === 'departments' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {DEPARTMENT_ROLES.filter((d) => d.role !== 'user').map((d) => (
              <button
                key={d.role}
                onClick={() => setActiveDeptRole(d.role)}
                className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold ${
                  activeDeptRole === d.role
                    ? 'bg-rose-600 text-white'
                    : 'bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10'
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>
          {(() => {
            const dept = DEPARTMENT_ROLES.find((d) => d.role === activeDeptRole) || DEPARTMENT_ROLES[0];
            const staff = users.filter((u) => u.role === activeDeptRole);
            const deptLogs = logs.filter((l) => staff.some((s) => s.uid === l.actorId));
            return (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-5 space-y-3">
                  <div className="text-sm font-semibold">{dept.label} Department</div>
                  <div className="text-slate-500">Responsibility: {dept.scope}</div>
                  <div className="divide-y divide-slate-200 dark:divide-white/10 pt-2">
                    {staff.map((st) => (
                      <div key={st.uid} className="py-2 flex justify-between">
                        <span className="font-medium">{st.displayName}</span>
                        <span className="font-mono-num text-slate-500">ID {st.numericId}</span>
                      </div>
                    ))}
                    {staff.length === 0 && (
                      <div className="py-4 text-slate-500">No staff assigned yet. Assign roles in Users &amp; Roles tab.</div>
                    )}
                  </div>
                </div>
                <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-5 space-y-3">
                  <div className="text-sm font-semibold">Recent Department Audit Activity</div>
                  <div className="divide-y divide-slate-200 dark:divide-white/10 max-h-60 overflow-y-auto">
                    {(deptLogs.length ? deptLogs : logs.slice(0, 8)).map((l) => (
                      <div key={l.id} className="py-2">
                        <strong className="text-rose-500">{l.action}</strong> · {l.reason}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* TAB 7: Broadcast Notices */}
      {tab === 'broadcasts' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-5 space-y-3 text-xs">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-rose-500" />
              Publish Company Notice / Alert
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={bcTarget}
                onChange={(e) => setBcTarget(e.target.value as BroadcastNotice['target'])}
                className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15"
              >
                <option value="all">All Users</option>
                <option value="hosts">Hosts Only</option>
                <option value="agencies">Agencies Only</option>
                <option value="security">Security Alert</option>
                <option value="events">Events &amp; Contests</option>
                <option value="updates">App Updates</option>
              </select>
              <input
                value={bcTitle}
                onChange={(e) => setBcTitle(e.target.value)}
                placeholder="Notice title"
                className="sm:col-span-2 min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15"
              />
            </div>
            <textarea
              value={bcBody}
              onChange={(e) => setBcBody(e.target.value)}
              rows={2}
              placeholder="Write announcement message..."
              className="w-full p-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15"
            />
            <button onClick={publishBroadcast} className="min-h-[40px] px-5 rounded-xl bg-rose-600 text-white font-semibold">
              Publish Broadcast
            </button>
          </div>
          <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 divide-y divide-slate-200 dark:divide-white/10 text-xs">
            {broadcasts.map((b) => (
              <div key={b.id} className="p-4 flex items-start justify-between gap-3">
                <div>
                  <div className="font-semibold">{b.title} <span className="text-amber-500 uppercase text-[10px] ml-1">{b.target}</span></div>
                  <div className="text-slate-500 mt-0.5">{b.body}</div>
                </div>
                {b.id && (
                  <button
                    onClick={async () => {
                      await deleteDoc(doc(db, 'broadcasts', b.id!));
                      loadAll();
                    }}
                    className="text-rose-500 font-semibold shrink-0"
                  >
                    Delete
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 7B: Event Creator */}
      {tab === 'events' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-5 space-y-3 text-xs">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-rose-500" />
              Create Official StarLive Event / Contest
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input value={evTitle} onChange={(e) => setEvTitle(e.target.value)} placeholder="Event title" className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15" />
              <select value={evCadence} onChange={(e) => setEvCadence(e.target.value as AppEvent['cadence'])} className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15">
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="festival">Festival</option>
              </select>
              <input value={evPrize} onChange={(e) => setEvPrize(e.target.value)} placeholder="Prize pool label" className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15" />
            </div>
            <textarea value={evDesc} onChange={(e) => setEvDesc(e.target.value)} rows={2} placeholder="Event rules & details..." className="w-full p-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15" />
            <button onClick={createEvent} className="min-h-[40px] px-5 rounded-xl bg-rose-600 text-white font-semibold">
              Publish Event
            </button>
          </div>
          <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 divide-y divide-slate-200 dark:divide-white/10 text-xs">
            {events.map((ev) => (
              <div key={ev.id} className="p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold">{ev.title} <span className="text-amber-500 uppercase text-[10px] ml-1">{ev.cadence}</span></div>
                  <div className="text-slate-500">{ev.description} · Prize: {ev.prizeLabel}</div>
                </div>
                {ev.id && (
                  <button onClick={async () => { await deleteDoc(doc(db, 'events', ev.id!)); loadAll(); }} className="text-rose-500 font-semibold shrink-0">
                    Delete
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 8: Gift Catalog Manager */}
      {tab === 'gifts' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-5 space-y-3 text-xs">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Gift className="w-4 h-4 text-amber-500" />
              Add Custom Gift to Catalog (70% Host · 10% Agency · 20% Platform)
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <input value={gIcon} onChange={(e) => setGIcon(e.target.value)} placeholder="Emoji" className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15" />
              <input value={gName} onChange={(e) => setGName(e.target.value)} placeholder="Gift name" className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15" />
              <select value={gCat} onChange={(e) => setGCat(e.target.value as GiftItem['category'])} className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15">
                <option value="small">Small</option>
                <option value="large">Large</option>
                <option value="animated">Animated</option>
                <option value="3d">3D</option>
                <option value="festival">Festival</option>
                <option value="vip">VIP</option>
              </select>
              <input type="number" value={gCoins} onChange={(e) => setGCoins(e.target.value)} placeholder="Coins" className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15 font-mono-num" />
              <button onClick={createGift} className="min-h-[40px] rounded-xl bg-amber-500 text-slate-950 font-semibold">Add Gift</button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {gifts.map((g) => (
              <div key={g.id} className="rounded-xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-4 flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold">{g.icon} {g.name}</div>
                  <div className="text-slate-500 font-mono-num">{g.coins}c · Host {g.hostDiamonds}♦ · {g.category}</div>
                </div>
                <button
                  onClick={async () => {
                    await updateDoc(doc(db, 'gifts', g.id), {active: !g.active});
                    loadAll();
                  }}
                  className={`px-2.5 py-1 rounded-lg font-semibold ${g.active ? 'bg-emerald-500/15 text-emerald-500' : 'bg-slate-500/20 text-slate-400'}`}
                >
                  {g.active ? 'Active' : 'Paused'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 9: Tickets & Appeals */}
      {tab === 'tickets' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {['all', 'open', 'appeal', 'host', 'agency', 'payment', 'report_user', 'resolved'].map((f) => (
              <button
                key={f}
                onClick={() => setTicketFilter(f)}
                className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold capitalize ${
                  ticketFilter === f ? 'bg-rose-600 text-white' : 'bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10'
                }`}
              >
                {f.replace('_', ' ')}
              </button>
            ))}
          </div>
          {filteredTickets.map((tk) => (
            <div key={tk.id} className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-4 text-xs flex flex-col sm:flex-row justify-between gap-3">
              <div>
                <div className="font-semibold">
                  <span className="font-mono-num text-rose-500 mr-1.5">#{tk.id?.slice(-6).toUpperCase()}</span>
                  {tk.subject} · {tk.userName} ({tk.category})
                </div>
                <div className="text-slate-500 mt-1">{tk.details}</div>
                <div className="text-amber-500 capitalize mt-1">
                  Status: {tk.status} · {toJsDate(tk.createdAt)?.toISOString().slice(0, 10) || 'Recent'}
                </div>
                {tk.resolution && <div className="text-emerald-500 mt-0.5">Resolution: {tk.resolution}</div>}
              </div>
              {tk.status !== 'resolved' && tk.id && (
                <button
                  onClick={async () => {
                    const resolution = reasonNote.trim() || 'Reviewed and resolved by support team.';
                    await updateDoc(doc(db, 'tickets', tk.id!), {status: 'resolved', resolution, updatedAt: serverTimestamp()});
                    await writeAudit('resolve_ticket', tk.id!, resolution);
                    notify('Ticket marked resolved', 'success');
                    loadAll();
                  }}
                  className="self-start min-h-[36px] px-4 rounded-xl bg-emerald-600 text-white font-semibold shrink-0"
                >
                  Resolve
                </button>
              )}
            </div>
          ))}
          {filteredTickets.length === 0 && (
            <div className="p-8 text-center text-xs text-slate-500">No tickets match this filter.</div>
          )}
        </div>
      )}

      {/* TAB 9B: Legal Documents Vault */}
      {tab === 'legal' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          {[
            ['Company Information', 'StarLive India Digital Pvt. Ltd. · Live Entertainment & Creator Platform · India Operations.'],
            ['Terms & Conditions', 'Mandatory 18+ age requirement for hosting, recharges, and payouts. Strict anti-spam and respectful conduct rules enforced uniformly.'],
            ['Privacy Policy (DPDP Act)', 'Raw phone numbers, OTPs, passwords, full bank numbers, and private DMs are never exposed publicly or to admins. Users may export or permanently delete their data.'],
            ['Host Agreement', 'Transparent 70% Host / 10% Agency / 20% Platform gift revenue split (75/25 for independent hosts). Accepted digitally before broadcasting.'],
            ['Agency Agreement', 'Standard 10%, Gold 12%, Super Agency 15% tier rules. Commission payouts tracked with full audit history.'],
            ['Payment & Refund Policy', '18% GST shown upfront on recharge packs; 10% TDS provision disclosed on withdrawals. Zero hidden fees.'],
            ['Grievance Redressal', 'Grievance Officer: grievance@starlive.example · Acknowledgement within 24 hours · Resolution within 15 days.'],
            ['Indian Law Compliance', '1 Mobile Number = 1 Account = 1 Permanent Unique ID invariant enforced via SHA-256 registry hash to prevent fraud and ban evasion.'],
          ].map(([title, body]) => (
            <div key={title} className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-5 space-y-1.5">
              <div className="font-semibold text-sm flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-emerald-500 shrink-0" /> {title}
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{body}</p>
            </div>
          ))}
        </div>
      )}

      {/* TAB 10: System Controls */}
      {tab === 'system' && (
        <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-6 space-y-4 max-w-2xl text-xs">
          <h3 className="text-base font-semibold flex items-center gap-2">
            <Settings className="w-5 h-5 text-rose-500" />
            Global System Controls (`config/system`)
          </h3>
          <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-white/10">
            <div>
              <div className="font-semibold">Maintenance Mode</div>
              <div className="text-slate-500">Shows maintenance notice and pauses public Go Live.</div>
            </div>
            <input
              type="checkbox"
              checked={sysCfg.maintenanceMode}
              onChange={(e) => saveSystemConfig({...sysCfg, maintenanceMode: e.target.checked})}
              className="w-5 h-5 accent-rose-600"
            />
          </label>
          <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-white/10">
            <div>
              <div className="font-semibold">Live Streaming Enabled</div>
              <div className="text-slate-500">Allows verified users to launch new live rooms.</div>
            </div>
            <input
              type="checkbox"
              checked={sysCfg.liveEnabled}
              onChange={(e) => saveSystemConfig({...sysCfg, liveEnabled: e.target.checked})}
              className="w-5 h-5 accent-emerald-600"
            />
          </label>
          <div>
            <label className="block text-slate-500 mb-1">Global Announcement Banner Text</label>
            <input
              value={sysCfg.bannerText || ''}
              onChange={(e) => setSysCfg({...sysCfg, bannerText: e.target.value})}
              placeholder="Optional banner displayed on Home screen..."
              className="w-full min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <select value={sysCfg.defaultLanguage || 'hi'} onChange={(e) => setSysCfg({...sysCfg, defaultLanguage: e.target.value})} className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15">
              <option value="hi">Hindi (hi)</option>
              <option value="en">English (en)</option>
            </select>
            <input value={sysCfg.defaultCountry || 'India'} onChange={(e) => setSysCfg({...sysCfg, defaultCountry: e.target.value})} placeholder="Country" className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15" />
            <input value={sysCfg.appVersion || '2026.1.0'} onChange={(e) => setSysCfg({...sysCfg, appVersion: e.target.value})} placeholder="Version" className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/15 font-mono-num" />
          </div>
          <div className="rounded-xl bg-violet-500/8 border border-violet-500/25 p-3.5 space-y-2">
            <label className="block font-semibold text-slate-900 dark:text-white">
              {lang === 'hi' ? 'Android APK डाउनलोड लिंक (Play Store / Direct HTTPS)' : 'Android APK Download URL (Play Store / Direct HTTPS)'}
            </label>
            <input
              type="url"
              value={sysCfg.apkDownloadUrl || ''}
              onChange={(e) => setSysCfg({...sysCfg, apkDownloadUrl: e.target.value})}
              placeholder="https://example.com/starlive.apk"
              className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-black/40 border border-slate-200 dark:border-white/15"
            />
            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
              {lang === 'hi'
                ? 'सेव करते ही सभी यूज़र्स के इंस्टॉल पॉपअप में असली "Download Android APK" बटन दिखने लगेगा। अपना असली .apk बनाने के लिए पब्लिक लिंक को '
                : 'Once saved, a live "Download Android APK" button automatically appears in every user’s Install modal. To package your real .apk, paste your published URL into '}
              <a
                href="https://www.pwabuilder.com"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-violet-600 dark:text-violet-300"
              >
                pwabuilder.com
              </a>
              .
            </p>
          </div>
          <button onClick={() => saveSystemConfig(sysCfg)} className="min-h-[42px] px-6 rounded-xl bg-rose-600 text-white font-semibold">
            Save System Settings
          </button>
        </div>
      )}

      {/* TAB 11: Audit Log */}
      {tab === 'audit' && (
        <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 divide-y divide-slate-200 dark:divide-white/10 text-xs">
          {logs.map((l) => (
            <div key={l.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <div>
                <strong className="text-rose-500">{l.action}</strong> · Target: <span className="font-mono-num">{l.targetId}</span>
                <div className="text-slate-500">{l.reason}</div>
              </div>
              <div className="text-[11px] text-slate-400">{l.actorEmail || l.actorId}</div>
            </div>
          ))}
          {logs.length === 0 && <div className="p-8 text-center text-slate-500">No admin actions recorded yet.</div>}
        </div>
      )}

      {/* Double Confirmation Modal for Critical Financial / System Actions */}
      {confirmModal && (
        <div className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/15 p-6 space-y-4">
            <h3 className={`text-base font-bold ${confirmModal.danger ? 'text-rose-500' : ''}`}>
              {confirmModal.title}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {confirmModal.description}
            </p>
            <label className="flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={confirmChecked}
                onChange={(e) => setConfirmChecked(e.target.checked)}
                className="accent-rose-600 w-4 h-4"
              />
              <span>I have verified this critical action (logged permanently in Audit Log).</span>
            </label>
            <div className="flex gap-2">
              <button
                onClick={() => setConfirmModal(null)}
                className="flex-1 min-h-[42px] rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                disabled={!confirmChecked}
                onClick={async () => {
                  const run = confirmModal.run;
                  setConfirmModal(null);
                  await run();
                }}
                className={`flex-1 min-h-[42px] rounded-xl text-white text-xs font-semibold disabled:opacity-40 ${
                  confirmModal.danger ? 'bg-rose-600' : 'bg-emerald-600'
                }`}
              >
                {confirmModal.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

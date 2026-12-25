import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  Clock,
  Download,
  Eye,
  Gem,
  Printer,
  Star,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import {TRANSPARENCY_RULES} from '../lib/catalog';
import {formatInr} from '../lib/i18n';
import type {
  Agency,
  GiftRecord,
  LiveRoom,
  SupportTicket,
  UserProfile,
  WithdrawalRequest,
} from '../lib/types';

type Period = 'daily' | 'weekly' | 'monthly' | 'all';
type RankBy = 'earnings' | 'live_time' | 'gifts' | 'viewers' | 'new_hosts';

interface HostMetrics {
  user: UserProfile;
  agencyName: string;
  isActive: boolean;
  isNew: boolean;
  liveSessions: number;
  liveHoursTotal: number;
  peakViewers: number;
  avgViewers: number;
  totalViewers: number;
  giftsCount: number;
  giftDiamondsPeriod: number;
  todayDiamonds: number;
  yesterdayDiamonds: number;
  weekDiamonds: number;
  monthDiamonds: number;
  agencyShareDiamonds: number;
  platformShareCoins: number;
  withdrawableInr: number;
  paidOutInr: number;
  pendingWithdrawals: number;
  openComplaints: number;
  alerts: string[];
  rooms: LiveRoom[];
  gifts: GiftRecord[];
  payouts: WithdrawalRequest[];
  complaints: SupportTicket[];
}

interface Props {
  hosts: UserProfile[];
  rooms: LiveRoom[];
  giftRecords: GiftRecord[];
  withdrawals: WithdrawalRequest[];
  agencies: Agency[];
  tickets: SupportTicket[];
  lang: 'hi' | 'en';
  selfMode?: boolean;
}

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

function downloadExcelCsv(filename: string, headers: string[], rows: unknown[][]) {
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

export const HostMonitoringPanel: React.FC<Props> = ({
  hosts,
  rooms,
  giftRecords,
  withdrawals,
  agencies,
  tickets,
  lang,
  selfMode = false,
}) => {
  const [period, setPeriod] = useState<Period>('monthly');
  const [rankBy, setRankBy] = useState<RankBy>('earnings');
  const [agencyFilter, setAgencyFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [selectedHostUid, setSelectedHostUid] = useState<string | null>(
    selfMode && hosts[0] ? hosts[0].uid : null
  );

  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();
  const yesterdayMs = todayMs - dayMs;

  const inPeriod = (ts: unknown, p: Period): boolean => {
    if (p === 'all') return true;
    const d = toJsDate(ts);
    if (!d) return false;
    const days = p === 'daily' ? 1 : p === 'weekly' ? 7 : 30;
    return now - d.getTime() <= days * dayMs;
  };

  const agencyMap = useMemo(() => {
    const m = new Map<string, string>();
    agencies.forEach((a) => {
      if (a.id) m.set(a.id, a.name);
      if (a.code) m.set(a.code, a.name);
    });
    return m;
  }, [agencies]);

  const metricsList = useMemo<HostMetrics[]>(() => {
    return hosts.map((h) => {
      const hRooms = rooms.filter((r) => r.hostId === h.uid);
      const hRoomsPeriod = hRooms.filter((r) => inPeriod(r.createdAt, period));
      const hGiftsAll = giftRecords.filter((g) => g.receiverId === h.uid);
      const hGiftsPeriod = hGiftsAll.filter((g) => inPeriod(g.createdAt, period));
      const hPayouts = withdrawals.filter((w) => w.userId === h.uid);
      const hComplaints = tickets.filter(
        (t) => t.targetId === h.uid || (t.category === 'host' && t.userId === h.uid)
      );

      const joinedDate = toJsDate(h.createdAt);
      const isNew = joinedDate ? now - joinedDate.getTime() <= 7 * dayMs : false;
      const lastRoomDate = hRooms
        .map((r) => toJsDate(r.updatedAt || r.createdAt)?.getTime() || 0)
        .sort((a, b) => b - a)[0];
      const isActive =
        h.status === 'active' &&
        (hRooms.some((r) => r.status === 'live') ||
          Boolean(lastRoomDate && now - lastRoomDate <= 7 * dayMs) ||
          (h.liveMinutes || 0) > 0);

      const totalViewers = hRoomsPeriod.reduce((s, r) => s + (r.viewersCount || 0), 0);
      const peakViewers = hRoomsPeriod.reduce((m, r) => Math.max(m, r.viewersCount || 0), 0);
      const avgViewers = hRoomsPeriod.length ? Math.round(totalViewers / hRoomsPeriod.length) : 0;

      const todayDiamonds = hGiftsAll
        .filter((g) => {
          const dt = toJsDate(g.createdAt)?.getTime() || 0;
          return dt >= todayMs;
        })
        .reduce((s, g) => s + (g.hostDiamonds || 0), 0);
      const yesterdayDiamonds = hGiftsAll
        .filter((g) => {
          const dt = toJsDate(g.createdAt)?.getTime() || 0;
          return dt >= yesterdayMs && dt < todayMs;
        })
        .reduce((s, g) => s + (g.hostDiamonds || 0), 0);
      const weekDiamonds = hGiftsAll
        .filter((g) => inPeriod(g.createdAt, 'weekly'))
        .reduce((s, g) => s + (g.hostDiamonds || 0), 0);
      const monthDiamonds = hGiftsAll
        .filter((g) => inPeriod(g.createdAt, 'monthly'))
        .reduce((s, g) => s + (g.hostDiamonds || 0), 0);

      const giftDiamondsPeriod = hGiftsPeriod.reduce((s, g) => s + (g.hostDiamonds || 0), 0);
      const agencyShareDiamonds = hGiftsPeriod.reduce((s, g) => s + (g.agencyDiamonds || 0), 0);
      const platformShareCoins = hGiftsPeriod.reduce((s, g) => s + (g.platformFeeCoins || 0), 0);

      const paidOutInr = hPayouts
        .filter((w) => w.status === 'successful')
        .reduce((s, w) => s + (w.netInr || 0), 0);
      const pendingWithdrawals = hPayouts.filter(
        (w) => w.status === 'pending' || w.status === 'processing'
      ).length;
      const openComplaints = hComplaints.filter(
        (t) => t.status === 'open' || t.status === 'in_review'
      ).length;

      const alerts: string[] = [];
      if (h.status === 'banned' || h.status === 'suspended') {
        alerts.push(lang === 'hi' ? 'अकाउंट प्रतिबंधित' : 'Account restricted');
      }
      if (h.accountLocked) {
        alerts.push(lang === 'hi' ? 'अकाउंट लॉक' : 'Account locked');
      }
      if (!isActive && h.status === 'active') {
        alerts.push(lang === 'hi' ? '7+ दिनों से लाइव नहीं' : 'Inactive 7+ days');
      }
      if (pendingWithdrawals > 0) {
        alerts.push(`${pendingWithdrawals} ${lang === 'hi' ? 'लंबित भुगतान' : 'pending payout'}`);
      }
      if (openComplaints > 0) {
        alerts.push(`${openComplaints} ${lang === 'hi' ? 'खुली शिकायत' : 'open complaint'}`);
      }
      if (monthDiamonds >= 1000) {
        alerts.push(lang === 'hi' ? 'मासिक लक्ष्य पूर्ण (1000+♦)' : 'Monthly goal met (1000+♦)');
      }

      const agencyName = (h.agencyId && agencyMap.get(h.agencyId)) || (lang === 'hi' ? 'इंडिपेंडेंट' : 'Independent');

      return {
        user: h,
        agencyName,
        isActive,
        isNew,
        liveSessions: hRoomsPeriod.length,
        liveHoursTotal: Math.round(((h.liveMinutes || 0) / 60) * 10) / 10,
        peakViewers,
        avgViewers,
        totalViewers,
        giftsCount: hGiftsPeriod.length,
        giftDiamondsPeriod,
        todayDiamonds,
        yesterdayDiamonds,
        weekDiamonds,
        monthDiamonds,
        agencyShareDiamonds,
        platformShareCoins,
        withdrawableInr: Math.round((h.diamonds || 0) * TRANSPARENCY_RULES.diamondToInr * 100) / 100,
        paidOutInr,
        pendingWithdrawals,
        openComplaints,
        alerts,
        rooms: hRooms.slice(0, 15),
        gifts: hGiftsAll.slice(0, 20),
        payouts: hPayouts.slice(0, 15),
        complaints: hComplaints.slice(0, 15),
      };
    });
  }, [agencyMap, dayMs, giftRecords, hosts, lang, now, period, rooms, tickets, todayMs, withdrawals, yesterdayMs]);

  const filtered = useMemo(() => {
    const list = metricsList.filter((m) => {
      if (agencyFilter !== 'all' && m.agencyName !== agencyFilter && m.user.agencyId !== agencyFilter) {
        return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          m.user.displayName.toLowerCase().includes(q) ||
          m.user.numericId.includes(q) ||
          m.agencyName.toLowerCase().includes(q)
        );
      }
      return true;
    });

    list.sort((a, b) => {
      if (rankBy === 'live_time') return b.liveHoursTotal - a.liveHoursTotal;
      if (rankBy === 'gifts') return b.giftsCount - a.giftsCount;
      if (rankBy === 'viewers') return b.totalViewers - a.totalViewers;
      if (rankBy === 'new_hosts') {
        const ad = toJsDate(a.user.createdAt)?.getTime() || 0;
        const bd = toJsDate(b.user.createdAt)?.getTime() || 0;
        return bd - ad;
      }
      return b.giftDiamondsPeriod - a.giftDiamondsPeriod;
    });
    return list;
  }, [agencyFilter, metricsList, rankBy, search]);

  const selected = metricsList.find((m) => m.user.uid === selectedHostUid) || null;

  const totalHosts = metricsList.length;
  const activeCount = metricsList.filter((m) => m.isActive).length;
  const inactiveCount = totalHosts - activeCount;
  const newCount = metricsList.filter((m) => m.isNew).length;

  const exportAllCsv = () => {
    downloadExcelCsv(
      `StarLive_All_Hosts_${period}_${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'HostID',
        'Name',
        'Agency',
        'Status',
        'Active',
        'LiveHours',
        'Sessions',
        'AvgViewers',
        'PeakViewers',
        'GiftsReceived',
        'DiamondsPeriod',
        'AvailableBalanceINR',
        'PaidOutINR',
        'PendingPayouts',
        'OpenComplaints',
        'Alerts',
      ],
      filtered.map((m) => [
        m.user.numericId,
        m.user.displayName,
        m.agencyName,
        m.user.status,
        m.isActive ? 'Yes' : 'No',
        m.liveHoursTotal,
        m.liveSessions,
        m.avgViewers,
        m.peakViewers,
        m.giftsCount,
        m.giftDiamondsPeriod,
        m.withdrawableInr,
        m.paidOutInr,
        m.pendingWithdrawals,
        m.openComplaints,
        m.alerts.join(' | '),
      ])
    );
  };

  const exportSingleHostCsv = (m: HostMetrics) => {
    downloadExcelCsv(
      `StarLive_Host_${m.user.numericId}_${period}_${new Date().toISOString().slice(0, 10)}.csv`,
      ['Metric', 'Value'],
      [
        ['Host ID', m.user.numericId],
        ['Host Name', m.user.displayName],
        ['Agency', m.agencyName],
        ['Account Status', m.user.status],
        ['Joined', toJsDate(m.user.createdAt)?.toISOString().slice(0, 10) || 'N/A'],
        ['Report Period', period],
        ['Total Live Hours', m.liveHoursTotal],
        ['Live Sessions (Period)', m.liveSessions],
        ['Avg Viewers', m.avgViewers],
        ['Peak Viewers', m.peakViewers],
        ['Gifts Count (Period)', m.giftsCount],
        ['Today Diamonds', m.todayDiamonds],
        ['Yesterday Diamonds', m.yesterdayDiamonds],
        ['This Week Diamonds', m.weekDiamonds],
        ['This Month Diamonds', m.monthDiamonds],
        ['Period Diamonds (70% Host Share)', m.giftDiamondsPeriod],
        ['Agency Share Diamonds (10%)', m.agencyShareDiamonds],
        ['Platform Share Coins (20%)', m.platformShareCoins],
        ['Available Balance Diamonds', m.user.diamonds || 0],
        ['Withdrawable Est. INR', m.withdrawableInr],
        ['Total Paid Out INR', m.paidOutInr],
        ['Pending Withdrawals', m.pendingWithdrawals],
        ['Open Complaints', m.openComplaints],
        ['Alerts', m.alerts.join(' | ') || 'None'],
      ]
    );
  };

  const agencyOptions = Array.from(new Set(metricsList.map((m) => m.agencyName)));

  return (
    <div className="space-y-5">
      {/* Privacy & Real-data Notice */}
      <div className="rounded-xl bg-sky-500/10 border border-sky-500/25 px-4 py-2.5 text-xs text-sky-800 dark:text-sky-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <span>
          {lang === 'hi'
            ? 'होस्ट परफॉर्मेंस आंकड़े केवल वास्तविक डेटाबेस रिकॉर्ड (Rooms, Gifts, Withdrawals) पर आधारित हैं।'
            : 'All host performance metrics are computed strictly from real Firestore records (rooms, gifts, withdrawals).'}
        </span>
        <span className="font-semibold shrink-0">
          {lang === 'hi' ? 'निजी चैट और पासवर्ड सुरक्षित/अदृश्य' : 'Private DMs & passwords hidden'}
        </span>
      </div>

      {/* Summary KPIs (hidden in single-host self mode) */}
      {!selfMode && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            [lang === 'hi' ? 'कुल होस्ट' : 'Total Hosts', totalHosts, Users],
            [lang === 'hi' ? 'सक्रिय होस्ट' : 'Active Hosts', activeCount, Star],
            [lang === 'hi' ? 'निष्क्रिय होस्ट' : 'Inactive Hosts', inactiveCount, Clock],
            [lang === 'hi' ? 'नए होस्ट (7 दिन)' : 'New Hosts (7d)', newCount, Trophy],
          ].map(([label, val, Icon]) => {
            const Cmp = Icon as React.ElementType;
            return (
              <div key={String(label)} className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-4">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>{String(label)}</span>
                  <Cmp className="w-4 h-4 text-rose-500" />
                </div>
                <div className="text-2xl font-display font-bold font-mono-num mt-1">{String(val)}</div>
              </div>
            );
          })}
        </div>
      )}

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        {!selfMode && (
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={lang === 'hi' ? 'होस्ट नाम, ID या एजेंसी खोजें...' : 'Search host name, ID, or agency...'}
            className="flex-1 min-w-[180px] max-w-xs min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 text-xs"
          />
        )}
        <select
          value={period}
          onChange={(e) => setPeriod(e.target.value as Period)}
          aria-label="Report period"
          className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 text-xs font-medium"
        >
          <option value="daily">{lang === 'hi' ? 'दैनिक (24 घंटे)' : 'Daily (24h)'}</option>
          <option value="weekly">{lang === 'hi' ? 'साप्ताहिक (7 दिन)' : 'Weekly (7d)'}</option>
          <option value="monthly">{lang === 'hi' ? 'मासिक (30 दिन)' : 'Monthly (30d)'}</option>
          <option value="all">{lang === 'hi' ? 'संपूर्ण समय' : 'All Time'}</option>
        </select>
        {!selfMode && (
          <>
            <select
              value={rankBy}
              onChange={(e) => setRankBy(e.target.value as RankBy)}
              aria-label="Rank hosts by"
              className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 text-xs font-medium"
            >
              <option value="earnings">{lang === 'hi' ? 'रैंक: सर्वाधिक कमाई' : 'Rank: Earnings'}</option>
              <option value="live_time">{lang === 'hi' ? 'रैंक: लाइव समय' : 'Rank: Live Time'}</option>
              <option value="gifts">{lang === 'hi' ? 'रैंक: प्राप्त गिफ्ट' : 'Rank: Gifts'}</option>
              <option value="viewers">{lang === 'hi' ? 'रैंक: दर्शक संख्या' : 'Rank: Viewers'}</option>
              <option value="new_hosts">{lang === 'hi' ? 'रैंक: नए होस्ट' : 'Rank: New Hosts'}</option>
            </select>
            <select
              value={agencyFilter}
              onChange={(e) => setAgencyFilter(e.target.value)}
              aria-label="Filter by agency"
              className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 text-xs font-medium"
            >
              <option value="all">{lang === 'hi' ? 'सभी एजेंसी' : 'All Agencies'}</option>
              {agencyOptions.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
            <button
              onClick={exportAllCsv}
              className="min-h-[38px] px-3 rounded-xl bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" /> Excel (CSV)
            </button>
          </>
        )}
        <button
          onClick={() => window.print()}
          className="min-h-[38px] px-3 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          <Printer className="w-3.5 h-3.5" /> PDF / Print
        </button>
      </div>

      {/* Multi-host Table (admin mode) */}
      {!selfMode && (
        <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-white/10 text-slate-500">
              <tr>
                <th className="py-3 px-4">#</th>
                <th className="py-3 px-4">{lang === 'hi' ? 'होस्ट / ID' : 'Host / ID'}</th>
                <th className="py-3 px-4">{lang === 'hi' ? 'एजेंसी' : 'Agency'}</th>
                <th className="py-3 px-4">{lang === 'hi' ? 'लाइव समय' : 'Live Hrs'}</th>
                <th className="py-3 px-4">{lang === 'hi' ? 'दर्शक (Avg/Peak)' : 'Viewers'}</th>
                <th className="py-3 px-4">{lang === 'hi' ? 'कमाई (♦)' : 'Diamonds'}</th>
                <th className="py-3 px-4">{lang === 'hi' ? 'बैलेंस' : 'Balance'}</th>
                <th className="py-3 px-4">{lang === 'hi' ? 'अलर्ट' : 'Alerts'}</th>
                <th className="py-3 px-4 text-right">{lang === 'hi' ? 'रिपोर्ट' : 'Report'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/10">
              {filtered.map((m, idx) => (
                <tr key={m.user.uid} className="hover:bg-slate-50 dark:hover:bg-white/[0.02]">
                  <td className="py-3 px-4 font-mono-num text-slate-400">{idx + 1}</td>
                  <td className="py-3 px-4">
                    <div className="font-semibold">{m.user.displayName}</div>
                    <div className="text-[11px] text-slate-500 font-mono-num">
                      ID {m.user.numericId} · {m.isActive ? 'Active' : 'Inactive'} · {m.user.status}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{m.agencyName}</td>
                  <td className="py-3 px-4 font-mono-num">{m.liveHoursTotal}h ({m.liveSessions} lives)</td>
                  <td className="py-3 px-4 font-mono-num">{m.avgViewers} / {m.peakViewers}</td>
                  <td className="py-3 px-4 font-mono-num text-sky-500 font-semibold">{m.giftDiamondsPeriod}♦ ({m.giftsCount})</td>
                  <td className="py-3 px-4 font-mono-num text-emerald-500 font-semibold">{formatInr(m.withdrawableInr)}</td>
                  <td className="py-3 px-4">
                    {m.alerts.length > 0 ? (
                      <span className="inline-flex items-center gap-1 text-amber-500 font-medium">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> {m.alerts.length}
                      </span>
                    ) : (
                      <span className="text-emerald-500">OK</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                    <button
                      onClick={() => setSelectedHostUid(m.user.uid)}
                      className="px-2.5 py-1.5 rounded-lg bg-sky-600/15 text-sky-500 font-semibold"
                    >
                      View
                    </button>
                    <button
                      onClick={() => exportSingleHostCsv(m)}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600/15 text-emerald-500 font-semibold"
                    >
                      CSV
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    {lang === 'hi' ? 'कोई होस्ट रिकॉर्ड नहीं मिला।' : 'No matching host records found.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Selected Host Detail View (Inline in selfMode, modal-card in Admin) */}
      {selected && (
        <div
          className={
            selfMode
              ? 'space-y-4'
              : 'rounded-2xl bg-white dark:bg-[#14161e] border border-rose-500/35 p-6 space-y-5'
          }
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-display font-bold flex items-center gap-2">
                <Gem className="w-5 h-5 text-sky-400" />
                {selected.user.displayName} · <span className="font-mono-num text-sm text-slate-500">ID {selected.user.numericId}</span>
              </h3>
              <p className="text-xs text-slate-500">
                {selected.agencyName} · {selected.user.status} · Joined {toJsDate(selected.user.createdAt)?.toISOString().slice(0, 10) || 'N/A'}
              </p>
            </div>
            <div className="flex items-center gap-2 print:hidden">
              <button
                onClick={() => exportSingleHostCsv(selected)}
                className="min-h-[36px] px-3.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> {lang === 'hi' ? 'होस्ट रिपोर्ट (CSV)' : 'Host CSV'}
              </button>
              {!selfMode && (
                <button
                  onClick={() => setSelectedHostUid(null)}
                  aria-label="Close detail"
                  className="p-2 rounded-xl border border-slate-300 dark:border-white/15"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Earnings Time-Window Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            {[
              [lang === 'hi' ? 'आज की कमाई' : 'Today', `${selected.todayDiamonds}♦`],
              [lang === 'hi' ? 'कल की कमाई' : 'Yesterday', `${selected.yesterdayDiamonds}♦`],
              [lang === 'hi' ? 'इस सप्ताह' : 'This Week', `${selected.weekDiamonds}♦`],
              [lang === 'hi' ? 'इस महीने' : 'This Month', `${selected.monthDiamonds}♦`],
            ].map(([lbl, val]) => (
              <div key={String(lbl)} className="rounded-xl bg-slate-50 dark:bg-black/30 border border-slate-200 dark:border-white/10 p-3.5">
                <div className="text-slate-500">{String(lbl)}</div>
                <div className="text-lg font-bold font-mono-num text-sky-500 mt-0.5">{String(val)}</div>
              </div>
            ))}
          </div>

          {/* Split & Balance Transparency */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs font-mono-num">
            <div className="rounded-xl border border-slate-200 dark:border-white/10 p-3.5">
              <div className="text-slate-500">{lang === 'hi' ? 'होस्ट हिस्सा (70%) / उपलब्ध बैलेंस' : 'Host Balance (70% split)'}</div>
              <div className="text-base font-bold text-emerald-500 mt-0.5">
                {selected.user.diamonds || 0}♦ ≈ {formatInr(selected.withdrawableInr)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-white/10 p-3.5">
              <div className="text-slate-500">{lang === 'hi' ? 'एजेंसी कमीशन (10%)' : 'Agency Share (10%)'}</div>
              <div className="text-base font-bold text-amber-500 mt-0.5">{selected.agencyShareDiamonds}♦</div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-white/10 p-3.5">
              <div className="text-slate-500">{lang === 'hi' ? 'कंपनी हिस्सा (20%)' : 'Platform Share (20%)'}</div>
              <div className="text-base font-bold mt-0.5">{selected.platformShareCoins} coins</div>
            </div>
          </div>

          {/* Host Alerts */}
          {selected.alerts.length > 0 && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3.5 text-xs text-amber-700 dark:text-amber-300 flex flex-wrap items-center gap-x-4 gap-y-1">
              <strong className="inline-flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" /> {lang === 'hi' ? 'होस्ट अलर्ट:' : 'Alerts:'}
              </strong>
              <span>{selected.alerts.join(' · ')}</span>
            </div>
          )}

          {/* Sessions & Payout History */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            <div className="rounded-xl border border-slate-200 dark:border-white/10 p-4 space-y-2">
              <div className="font-semibold flex items-center gap-1.5">
                <Eye className="w-4 h-4 text-rose-500" />
                {lang === 'hi' ? 'हाल के लाइव सेशन' : 'Recent Live Sessions'} ({selected.rooms.length})
              </div>
              {selected.rooms.slice(0, 5).map((r) => (
                <div key={r.id} className="flex justify-between gap-2 border-t border-slate-100 dark:border-white/5 pt-2">
                  <span className="truncate">{r.title} ({r.status})</span>
                  <span className="font-mono-num shrink-0 text-slate-500">{r.viewersCount} views · {r.giftDiamonds}♦</span>
                </div>
              ))}
              {selected.rooms.length === 0 && <div className="text-slate-500 py-3">No live sessions logged yet.</div>}
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-white/10 p-4 space-y-2">
              <div className="font-semibold">
                {lang === 'hi' ? 'भुगतान हिस्ट्री (Paid Out)' : 'Payout History'} · {formatInr(selected.paidOutInr)}
              </div>
              {selected.payouts.slice(0, 5).map((p) => (
                <div key={p.id} className="flex justify-between gap-2 border-t border-slate-100 dark:border-white/5 pt-2 font-mono-num">
                  <span>{p.receiptNo} · {p.status}</span>
                  <span className="text-emerald-500 font-semibold">{formatInr(p.netInr)}</span>
                </div>
              ))}
              {selected.payouts.length === 0 && <div className="text-slate-500 py-3">No payout records yet.</div>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

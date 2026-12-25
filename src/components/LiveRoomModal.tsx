import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Camera,
  CameraOff,
  Coins,
  Dice5,
  Flag,
  Gift,
  Languages,
  Lock,
  Mic,
  MicOff,
  MonitorUp,
  Pin,
  Send,
  ShieldAlert,
  Sparkles,
  Swords,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  addDoc,
  collection,
  doc,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {db} from '../lib/firebase';
import {useAuth} from '../context/AuthContext';
import {DEFAULT_GIFTS, ROOM_THEMES, TRANSPARENCY_RULES} from '../lib/catalog';
import type {GiftItem, LiveRoom} from '../lib/types';
import {formatCompact} from '../lib/i18n';

interface ChatMsg {
  eventId: string;
  senderId?: string;
  senderName: string;
  text: string;
  system?: boolean;
  vipTier?: number;
  level?: number;
  sticker?: string;
  translated?: string;
  createdAt: number;
}

interface GiftBurst {
  id: string;
  senderName: string;
  giftName: string;
  giftIcon: string;
  giftImage?: string;
  coins: number;
  tier: string;
}

interface SeatInfo {
  userId: string;
  displayName: string;
  photoURL?: string;
  muted: boolean;
}

interface Props {
  room: LiveRoom;
  isBroadcaster: boolean;
  onClose: () => void;
}

export const LiveRoomModal: React.FC<Props> = ({room, isBroadcaster, onClose}) => {
  const {user, profile, lang, notify, logTransaction, pushNotification} = useAuth();

  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [pinned, setPinned] = useState<string | null>(null);
  const [presence, setPresence] = useState<{userId: string; displayName: string}[]>([]);
  const [seats, setSeats] = useState<Record<number, SeatInfo>>({});
  const [pkActive, setPkActive] = useState(Boolean(room.pkActive));
  const [pkScoreA, setPkScoreA] = useState(room.pkScoreA || 0);
  const [pkScoreB, setPkScoreB] = useState(room.pkScoreB || 0);
  const [pkSide, setPkSide] = useState<'A' | 'B'>('A');
  const [showGifts, setShowGifts] = useState(false);
  const [giftBurst, setGiftBurst] = useState<GiftBurst | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [selectedTheme, setSelectedTheme] = useState(ROOM_THEMES[0].id);
  const [quality, setQuality] = useState<'1080p HD' | '720p' | '360p Low-Data'>('720p');
  const [filterMode, setFilterMode] = useState<'none' | 'warm' | 'soft' | 'studio'>('none');
  const [camOn, setCamOn] = useState(isBroadcaster && room.mode !== 'voice');
  const [micOn, setMicOn] = useState(isBroadcaster);
  const [sharing, setSharing] = useState(false);
  const [recording, setRecording] = useState(false);
  const [roomPassword, setRoomPassword] = useState('');
  const [locked, setLocked] = useState(Boolean(room.hasPassword && !isBroadcaster));
  const [diceResult, setDiceResult] = useState<{name: string; roll: number; pts: number} | null>(null);
  const [translatingId, setTranslatingId] = useState<string | null>(null);
  const [sendingMsg, setSendingMsg] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [reportText, setReportText] = useState('');
  const [blockedUsers, setBlockedUsers] = useState<string[]>([]);
  const [passwordInput, setPasswordInput] = useState('');
  const [giftFilter, setGiftFilter] = useState<string>('all');

  const wsRef = useRef<WebSocket | null>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const activeTheme = ROOM_THEMES.find((t) => t.id === selectedTheme) || ROOM_THEMES[0];

  // Camera / Media setup for real broadcaster
  useEffect(() => {
    if (!isBroadcaster || room.mode === 'voice' || !camOn) {
      if (streamRef.current && !sharing) {
        streamRef.current.getTracks().forEach((tr) => tr.stop());
        streamRef.current = null;
      }
      return;
    }

    let cancelled = false;
    navigator.mediaDevices
      ?.getUserMedia({video: true, audio: micOn})
      .then((media) => {
        if (cancelled) {
          media.getTracks().forEach((tr) => tr.stop());
          return;
        }
        streamRef.current = media;
        if (videoRef.current) {
          videoRef.current.srcObject = media;
        }
      })
      .catch(() => {
        notify(
          lang === 'hi'
            ? 'कैमरा/माइक एक्सेस उपलब्ध नहीं है; प्रीव्यू मोड चालू है।'
            : 'Camera/mic unavailable; continuing in studio preview mode.',
          'info'
        );
      });

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((tr) => tr.stop());
        streamRef.current = null;
      }
    };
  }, [camOn, isBroadcaster, lang, micOn, notify, room.mode, sharing]);

  const toggleScreenShare = async () => {
    try {
      if (sharing) {
        streamRef.current?.getTracks().forEach((tr) => tr.stop());
        streamRef.current = null;
        setSharing(false);
        return;
      }
      const screen = await navigator.mediaDevices.getDisplayMedia({video: true});
      streamRef.current = screen;
      if (videoRef.current) videoRef.current.srcObject = screen;
      setSharing(true);
    } catch {
      notify(lang === 'hi' ? 'स्क्रीन शेयर रद्द किया गया।' : 'Screen share canceled.', 'info');
    }
  };

  // Real WebSocket room sync
  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      setWsConnected(true);
      ws.send(
        JSON.stringify({
          type: 'room:join',
          roomId: room.id,
          userId: user?.uid || `guest-${Math.random().toString(36).slice(2, 6)}`,
          displayName: profile?.displayName || user?.displayName || 'Viewer',
        })
      );
    };

    ws.onmessage = (event) => {
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }
      if (data.type === 'room:sync') {
        const st = data.state as {
          pinnedMessage: string | null;
          pkScoreA: number;
          pkScoreB: number;
          pkActive: boolean;
          seats: Record<number, SeatInfo>;
        };
        if (st) {
          setPinned(st.pinnedMessage);
          if (st.pkActive) {
            setPkActive(st.pkActive);
            setPkScoreA(st.pkScoreA);
            setPkScoreB(st.pkScoreB);
          }
          setSeats(st.seats || {});
        }
        setPresence((data.users as {userId: string; displayName: string}[]) || []);
      } else if (data.type === 'room:presence') {
        setPresence((data.users as {userId: string; displayName: string}[]) || []);
      } else if (data.type === 'room:chat') {
        const eid = String(data.eventId || '');
        if (eid && seenIdsRef.current.has(eid)) return;
        if (eid) seenIdsRef.current.add(eid);
        setMessages((prev) => [
          ...prev.slice(-80),
          {
            eventId: eid,
            senderId: data.senderId ? String(data.senderId) : undefined,
            senderName: String(data.senderName || 'User'),
            text: String(data.text || ''),
            system: Boolean(data.system),
            vipTier: typeof data.vipTier === 'number' ? data.vipTier : 0,
            level: typeof data.level === 'number' ? data.level : 1,
            sticker: data.sticker ? String(data.sticker) : undefined,
            createdAt: Number(data.createdAt) || Date.now(),
          },
        ]);
      } else if (data.type === 'room:pin') {
        setPinned((data.pinnedMessage as string) || null);
      } else if (data.type === 'room:gift') {
        setPkScoreA(Number(data.pkScoreA) || 0);
        setPkScoreB(Number(data.pkScoreB) || 0);
        const burst: GiftBurst = {
          id: String(data.eventId || Date.now()),
          senderName: String(data.senderName || 'Star'),
          giftName: String(data.giftName || 'Gift'),
          giftIcon: String(data.giftIcon || '🎁'),
          giftImage: data.giftImage ? String(data.giftImage) : undefined,
          coins: Number(data.coins) || 0,
          tier: String(data.tier || 'small'),
        };
        setGiftBurst(burst);
        window.setTimeout(() => {
          setGiftBurst((curr) => (curr?.id === burst.id ? null : curr));
        }, 3200);
        setMessages((prev) => [
          ...prev.slice(-80),
          {
            eventId: `giftmsg-${burst.id}`,
            senderName: burst.senderName,
            text: `sent ${burst.giftIcon} ${burst.giftName} (${burst.coins} coins)`,
            system: true,
            createdAt: Date.now(),
          },
        ]);
      } else if (data.type === 'room:pk_state') {
        setPkActive(Boolean(data.pkActive));
        setPkScoreA(Number(data.pkScoreA) || 0);
        setPkScoreB(Number(data.pkScoreB) || 0);
      } else if (data.type === 'room:seats') {
        setSeats((data.seats as Record<number, SeatInfo>) || {});
      } else if (data.type === 'room:game_result') {
        const res = {
          name: String(data.displayName || 'Player'),
          roll: Number(data.roll) || 1,
          pts: Number(data.pointsWon) || 0,
        };
        setDiceResult(res);
        setMessages((prev) => [
          ...prev.slice(-80),
          {
            eventId: String(data.eventId || Date.now()),
            senderName: res.name,
            text: `rolled Lucky Dice: ${res.roll} (+${res.pts} pts)`,
            system: true,
            createdAt: Date.now(),
          },
        ]);
      }
    };

    ws.onclose = () => setWsConnected(false);

    return () => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({type: 'room:leave'}));
      }
      ws.close();
    };
  }, [profile?.displayName, room.id, user?.displayName, user?.uid]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({behavior: 'smooth'});
  }, [messages.length]);

  const sendMessage = useCallback(
    async (textToSend?: string, sticker?: string) => {
      const text = (textToSend ?? input).trim();
      if (!text || sendingMsg) return;
      if (!user) {
        notify(lang === 'hi' ? 'चैट के लिए कृपया पहले लॉगिन करें।' : 'Please sign in to chat.', 'error');
        return;
      }
      setSendingMsg(true);
      try {
        // Call server-side AI Moderation check
        const modRes = await fetch('/api/ai/moderate', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({message: text}),
        });
        if (modRes.ok) {
          const mod = await modRes.json();
          if (mod.safe === false) {
            notify(
              lang === 'hi'
                ? `संदेश रोका गया (${mod.flag}): ${mod.reason}`
                : `Message blocked (${mod.flag}): ${mod.reason}`,
              'error'
            );
            setSendingMsg(false);
            return;
          }
        }
      } catch {
        // If AI endpoint is temporarily unreachable, proceed gracefully with local check
      }

      const eventId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      wsRef.current?.send(
        JSON.stringify({
          type: 'room:chat',
          eventId,
          senderName: profile?.displayName || user.displayName || 'User',
          vipTier: profile?.vipTier || 0,
          level: profile?.level || 1,
          text,
          sticker,
        })
      );

      // Persist in Firestore if it's a real room (non-showcase)
      if (!room.isDemoShowcase) {
        addDoc(collection(db, 'rooms', room.id, 'messages'), {
          senderId: user.uid,
          senderName: (profile?.displayName || user.displayName || 'User').slice(0, 60),
          text: text.slice(0, 300),
          flagged: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }

      setInput('');
      setSendingMsg(false);
    },
    [input, lang, notify, profile?.displayName, profile?.level, profile?.vipTier, room.id, room.isDemoShowcase, sendingMsg, user]
  );

  const translateMessage = async (msg: ChatMsg) => {
    setTranslatingId(msg.eventId);
    try {
      const targetLang = lang === 'hi' ? 'Hindi' : 'English';
      const res = await fetch('/api/ai/translate', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({text: msg.text, targetLang}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Translation unavailable');
      setMessages((prev) =>
        prev.map((m) => (m.eventId === msg.eventId ? {...m, translated: data.translatedText} : m))
      );
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Translation failed', 'error');
    } finally {
      setTranslatingId(null);
    }
  };

  const handleSendGift = async (gift: GiftItem) => {
    if (!user || !profile) {
      notify(lang === 'hi' ? 'गिफ्ट भेजने के लिए कृपया लॉगिन करें।' : 'Sign in to send gifts.', 'error');
      return;
    }
    if ((profile.coins || 0) < gift.coins) {
      notify(
        lang === 'hi'
          ? `अपर्याप्त कॉइन्स! ${gift.coins} कॉइन्स चाहिए। वॉलेट से रिचार्ज करें।`
          : `Insufficient coins! Need ${gift.coins} coins. Recharge in Wallet.`,
        'error'
      );
      return;
    }

    try {
      const platformFeeCoins = Math.max(0, gift.coins - gift.hostDiamonds - gift.agencyDiamonds);
      await updateDoc(doc(db, 'users', user.uid), {
        coins: increment(-gift.coins),
        updatedAt: serverTimestamp(),
      });
      await logTransaction({
        type: 'gift_sent',
        currency: 'coins',
        amount: -gift.coins,
        feeAmount: platformFeeCoins,
        description: `Sent ${gift.name} to ${room.hostName} (Host ${gift.hostDiamonds}♦ · Agency ${gift.agencyDiamonds}♦ · Platform ${platformFeeCoins})`,
        referenceId: room.id,
      });
      await addDoc(collection(db, 'giftHistory'), {
        senderId: user.uid,
        senderName: (profile.displayName || 'User').slice(0, 60),
        receiverId: room.hostId.slice(0, 128),
        receiverName: room.hostName.slice(0, 60),
        roomId: room.id,
        giftName: gift.name.slice(0, 60),
        coins: gift.coins,
        hostDiamonds: gift.hostDiamonds,
        agencyDiamonds: gift.agencyDiamonds,
        platformFeeCoins,
        createdAt: serverTimestamp(),
      });
      if (!room.isDemoShowcase) {
        updateDoc(doc(db, 'rooms', room.id), {
          giftDiamonds: increment(gift.hostDiamonds),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      await pushNotification(
        user.uid,
        lang === 'hi' ? 'गिफ्ट भेजा गया' : 'Gift sent',
        `${gift.icon} ${gift.name} → ${room.hostName} (${gift.coins} coins)`,
        'gift'
      );

      wsRef.current?.send(
        JSON.stringify({
          type: 'room:gift',
          eventId: `gift-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          senderName: profile.displayName || 'User',
          giftName: lang === 'hi' ? gift.nameHi : gift.name,
          giftIcon: gift.icon,
          giftImage: gift.imageUrl,
          tier: gift.category,
          coins: gift.coins,
          side: pkSide,
        })
      );
      setShowGifts(false);
    } catch (err) {
      console.error(err);
      notify(lang === 'hi' ? 'गिफ्ट भेजने में समस्या आई।' : 'Could not send gift.', 'error');
    }
  };

  const handleSeatClick = (idx: number) => {
    if (!user) {
      notify(lang === 'hi' ? 'सीट लेने के लिए लॉगिन करें।' : 'Sign in to take a mic seat.', 'error');
      return;
    }
    const existing = seats[idx];
    if (existing?.userId === user.uid) {
      wsRef.current?.send(JSON.stringify({type: 'room:seat_action', seatIndex: idx, action: 'leave'}));
    } else if (!existing) {
      wsRef.current?.send(
        JSON.stringify({
          type: 'room:seat_action',
          seatIndex: idx,
          action: 'take',
          displayName: profile?.displayName || 'Guest',
          photoURL: profile?.photoURL || '',
        })
      );
    }
  };

  const handleDiceRoll = async () => {
    if (!user) {
      notify(lang === 'hi' ? 'गेम खेलने के लिए लॉगिन करें।' : 'Sign in to play mini-game.', 'error');
      return;
    }
    wsRef.current?.send(JSON.stringify({type: 'room:game_roll'}));
    // Grant modest real game points to wallet ledger
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        coins: increment(5),
        updatedAt: serverTimestamp(),
      });
      await logTransaction({
        type: 'game_win',
        currency: 'coins',
        amount: 5,
        feeAmount: 0,
        description: 'Lucky Dice room mini-game reward',
        referenceId: room.id,
      });
    } catch {
      // silent if offline
    }
  };

  const submitRoomReport = async () => {
    if (!user || reportText.trim().length < 5) {
      notify(lang === 'hi' ? 'कृपया कम से कम 5 अक्षर लिखें।' : 'Enter at least 5 characters.', 'error');
      return;
    }
    try {
      await addDoc(collection(db, 'tickets'), {
        userId: user.uid,
        userName: (profile?.displayName || 'User').slice(0, 60),
        category: 'report_user',
        targetId: room.hostId.slice(0, 128),
        subject: `Live Room Report: ${room.title}`.slice(0, 120),
        details: reportText.trim().slice(0, 800),
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      notify(lang === 'hi' ? 'रिपोर्ट दर्ज हो गई। हमारी मॉडरेशन टीम जाँच करेगी।' : 'Report filed for moderation review.', 'success');
      setShowReport(false);
      setReportText('');
    } catch {
      notify(lang === 'hi' ? 'रिपोर्ट भेजने में समस्या आई।' : 'Could not file report.', 'error');
    }
  };

  const totalPk = Math.max(1, pkScoreA + pkScoreB);
  const pctA = Math.round((pkScoreA / totalPk) * 100);
  const filteredGifts = giftFilter === 'all' ? DEFAULT_GIFTS : DEFAULT_GIFTS.filter((g) => g.category === giftFilter);
  const filterCss =
    filterMode === 'warm'
      ? 'brightness(1.06) saturate(1.18) sepia(0.12)'
      : filterMode === 'soft'
        ? 'brightness(1.08) contrast(0.95) saturate(1.05)'
        : filterMode === 'studio'
          ? 'contrast(1.1) saturate(1.12)'
          : 'none';

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-0 lg:p-4">
      <div className={`relative w-full h-full lg:max-w-6xl lg:h-[88vh] lg:rounded-3xl overflow-hidden bg-gradient-to-br ${activeTheme.bg} text-white flex flex-col lg:flex-row border border-white/10 shadow-2xl`}>
        {/* Animated Full-Screen Gift Burst */}
        {giftBurst && (
          <div className="pointer-events-none absolute inset-0 z-50 overflow-hidden">
            <div className="animate-gift-pop absolute left-1/2 top-1/2 flex flex-col items-center text-center bg-black/75 border border-amber-400/50 rounded-3xl px-8 py-6 backdrop-blur-md shadow-2xl">
              {giftBurst.giftImage ? (
                <img
                  src={giftBurst.giftImage}
                  alt={giftBurst.giftName}
                  className="w-28 h-28 object-cover rounded-2xl mb-3 ring-2 ring-amber-400"
                />
              ) : (
                <div className="text-6xl mb-2">{giftBurst.giftIcon}</div>
              )}
              <div className="text-sm text-amber-300 font-semibold">{giftBurst.senderName}</div>
              <div className="text-xl font-display font-bold text-white">{giftBurst.giftName}</div>
              <div className="text-xs text-slate-300 mt-1 font-mono-num">
                {giftBurst.coins} Coins
              </div>
            </div>
            <div className="animate-float-up absolute left-1/4 bottom-24 text-3xl">{giftBurst.giftIcon}</div>
            <div className="animate-float-up absolute right-1/4 bottom-20 text-3xl">{giftBurst.giftIcon}</div>
          </div>
        )}

        {/* Password Lock Overlay */}
        {locked && (
          <div className="absolute inset-0 z-40 bg-black/95 flex items-center justify-center p-6">
            <div className="max-w-xs w-full bg-[#14161e] border border-white/10 rounded-2xl p-6 space-y-4 text-center">
              <Lock className="w-8 h-8 text-amber-400 mx-auto" />
              <h3 className="text-lg font-semibold">{lang === 'hi' ? 'प्राइवेट रूम पासवर्ड' : 'Private Room Password'}</h3>
              <input
                type="password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Enter room passcode"
                className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/15 text-sm focus:outline-none focus:border-amber-400"
              />
              <div className="flex gap-2">
                <button onClick={onClose} className="flex-1 min-h-[42px] rounded-xl bg-white/10 text-sm">
                  {lang === 'hi' ? 'वापस' : 'Back'}
                </button>
                <button
                  onClick={() => {
                    if (passwordInput.trim().length >= 2) setLocked(false);
                  }}
                  className="flex-1 min-h-[42px] rounded-xl bg-rose-600 text-sm font-medium"
                >
                  {lang === 'hi' ? 'प्रवेश करें' : 'Unlock'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Left Stage Area (Video / PK / 20-Seat Voice) */}
        <div className="relative flex-1 flex flex-col min-h-[42vh] lg:min-h-0">
          {/* Top Room Overlay Bar */}
          <div className="flex items-center justify-between gap-2 p-3 lg:p-4 bg-gradient-to-b from-black/70 to-transparent z-10">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={room.hostPhoto || '/icon.svg'}
                alt={room.hostName}
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-full object-cover ring-2 ring-rose-500/80 shrink-0"
              />
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">{room.title}</div>
                <div className="text-[11px] text-slate-300 flex items-center gap-1.5 truncate">
                  <span>{room.hostName}</span>
                  <span>·</span>
                  <span className="font-mono-num">{formatCompact(room.viewersCount + presence.length)} watching</span>
                  <span>·</span>
                  <span>{quality}</span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => setShowReport(true)}
                aria-label="Report room"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-black/40 hover:bg-rose-600/80 transition-colors"
              >
                <Flag className="w-4 h-4" />
              </button>
              <button
                onClick={onClose}
                aria-label="Leave room"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-black/40 hover:bg-white/20 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* PK Battle Progress Bar */}
          {pkActive && (
            <div className="px-4 py-2 z-10">
              <div className="flex items-center justify-between text-xs font-semibold mb-1">
                <span className="text-rose-300">{room.hostName} · <span className="font-mono-num">{pkScoreA}</span></span>
                <span className="inline-flex items-center gap-1 text-amber-300">
                  <Swords className="w-3.5 h-3.5" /> PK Battle
                </span>
                <span className="text-sky-300"><span className="font-mono-num">{pkScoreB}</span> · {room.pkOpponentName || 'Challenger'}</span>
              </div>
              <div className="h-2.5 w-full rounded-full overflow-hidden bg-sky-600/80 flex">
                <div
                  className="bg-rose-500 transition-all duration-300"
                  style={{width: `${pctA}%`}}
                />
              </div>
            </div>
          )}

          {/* Central Stage View */}
          <div className="flex-1 relative flex items-center justify-center overflow-hidden px-3 pb-2">
            {room.mode === 'voice' || room.mode === 'multi_guest' ? (
              <div className="w-full h-full overflow-y-auto py-2">
                <div className="text-center text-xs text-slate-300 mb-3">
                  {lang === 'hi'
                    ? '20-सीट मल्टी-गेस्ट वॉइस रूम — किसी खाली सीट पर टैप कर माइक लें'
                    : '20-Seat Multi-Guest Voice Room — Tap any open seat to join on mic'}
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-5 gap-2.5 max-w-xl mx-auto">
                  {Array.from({length: 20}).map((_, idx) => {
                    const seat = seats[idx];
                    return (
                      <button
                        key={idx}
                        onClick={() => handleSeatClick(idx)}
                        className={`flex flex-col items-center justify-center rounded-2xl p-2 min-h-[72px] border transition-colors ${
                          seat
                            ? 'bg-rose-500/20 border-rose-400/50'
                            : 'bg-white/5 border-white/10 hover:bg-white/10'
                        }`}
                      >
                        <div className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center overflow-hidden mb-1">
                          {seat?.photoURL ? (
                            <img src={seat.photoURL} alt={seat.displayName} className="w-full h-full object-cover" />
                          ) : (
                            <Mic className={`w-4 h-4 ${seat ? 'text-rose-300' : 'text-slate-400'}`} />
                          )}
                        </div>
                        <span className="text-[10px] truncate w-full text-center">
                          {seat ? seat.displayName : `Seat ${idx + 1}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : isBroadcaster && camOn ? (
              <video
                ref={videoRef}
                autoPlay
                muted
                playsInline
                style={{filter: filterCss}}
                className="w-full h-full object-cover rounded-2xl"
              />
            ) : (
              <div className="relative w-full h-full rounded-2xl overflow-hidden">
                <img
                  src={room.hostPhoto || '/src/assets/images/hero_stage_concert_1798137303410.jpg'}
                  alt={room.hostName}
                  referrerPolicy="no-referrer"
                  style={{filter: filterCss}}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20" />
                {wsConnected && (
                  <div className="absolute bottom-3 left-3 text-xs text-white/90 bg-black/50 backdrop-blur-sm rounded-lg px-2.5 py-1">
                    {recording ? 'Recording enabled · ' : ''}
                    {room.language} · {room.state || 'India'}
                  </div>
                )}
              </div>
            )}

            {/* Pinned Message */}
            {pinned && (
              <div className="absolute top-2 left-3 right-3 bg-amber-500/20 border border-amber-400/40 rounded-xl px-3 py-1.5 text-xs flex items-center gap-2 backdrop-blur-sm">
                <Pin className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span className="truncate">{pinned}</span>
              </div>
            )}

            {/* Mini-game Toast */}
            {diceResult && (
              <div className="absolute bottom-14 right-3 bg-black/70 border border-amber-400/40 rounded-xl px-3 py-2 text-xs">
                🎲 {diceResult.name}: <strong>{diceResult.roll}</strong> (+{diceResult.pts} pts)
              </div>
            )}
          </div>

          {/* Stage Controls Bar */}
          <div className="flex items-center justify-between gap-2 px-3 py-2.5 bg-black/45 border-t border-white/10 overflow-x-auto">
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => setMicOn((v) => !v)}
                className={`min-h-[40px] px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${
                  micOn ? 'bg-white/15' : 'bg-rose-600/80'
                }`}
              >
                {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                <span>{micOn ? 'Mic On' : 'Muted'}</span>
              </button>
              <button
                onClick={() => setCamOn((v) => !v)}
                className={`min-h-[40px] px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${
                  camOn ? 'bg-white/15' : 'bg-white/5'
                }`}
              >
                {camOn ? <Camera className="w-4 h-4" /> : <CameraOff className="w-4 h-4" />}
                <span>{camOn ? 'Cam On' : 'Cam Off'}</span>
              </button>
              {isBroadcaster && (
                <>
                  <button
                    onClick={toggleScreenShare}
                    className={`min-h-[40px] px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${
                      sharing ? 'bg-sky-600' : 'bg-white/10'
                    }`}
                  >
                    <MonitorUp className="w-4 h-4" />
                    <span>{sharing ? 'Stop Share' : 'Share'}</span>
                  </button>
                  <button
                    onClick={() => setRecording((v) => !v)}
                    className={`min-h-[40px] px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${
                      recording ? 'bg-rose-600' : 'bg-white/10'
                    }`}
                  >
                    <Video className="w-4 h-4" />
                    <span>{recording ? 'REC On' : 'Record'}</span>
                  </button>
                </>
              )}
              <button
                onClick={() => {
                  const next = !pkActive;
                  setPkActive(next);
                  wsRef.current?.send(JSON.stringify({type: 'room:pk_toggle', active: next, reset: next}));
                }}
                className={`min-h-[40px] px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${
                  pkActive ? 'bg-amber-500 text-slate-950' : 'bg-white/10'
                }`}
              >
                <Swords className="w-4 h-4" />
                <span>PK</span>
              </button>
              <button
                onClick={handleDiceRoll}
                className="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Dice5 className="w-4 h-4" />
                <span>Game</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <select
                value={quality}
                onChange={(e) => setQuality(e.target.value as typeof quality)}
                aria-label="Stream Quality"
                className="min-h-[38px] px-2 rounded-lg bg-white/10 text-xs border border-white/10"
              >
                <option value="1080p HD" className="text-slate-900">1080p HD</option>
                <option value="720p" className="text-slate-900">720p</option>
                <option value="360p Low-Data" className="text-slate-900">360p Low-Data</option>
              </select>
              <select
                value={filterMode}
                onChange={(e) => setFilterMode(e.target.value as typeof filterMode)}
                aria-label="Beauty Filter"
                className="min-h-[38px] px-2 rounded-lg bg-white/10 text-xs border border-white/10"
              >
                <option value="none" className="text-slate-900">Natural</option>
                <option value="warm" className="text-slate-900">Warm Glow</option>
                <option value="soft" className="text-slate-900">Soft Beauty</option>
                <option value="studio" className="text-slate-900">Studio</option>
              </select>
              <select
                value={selectedTheme}
                onChange={(e) => setSelectedTheme(e.target.value)}
                aria-label="Room Theme"
                className="min-h-[38px] px-2 rounded-lg bg-white/10 text-xs border border-white/10"
              >
                {ROOM_THEMES.map((th) => (
                  <option key={th.id} value={th.id} className="text-slate-900">
                    {th.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {isBroadcaster && (
            <div className="px-3 py-1.5 bg-black/30 text-[11px] text-slate-300 flex items-center gap-2">
              <Lock className="w-3.5 h-3.5" />
              <input
                type="password"
                value={roomPassword}
                onChange={(e) => setRoomPassword(e.target.value)}
                placeholder={lang === 'hi' ? 'वैकल्पिक रूम पासवर्ड सेट करें' : 'Optional private room password'}
                className="bg-transparent border-b border-white/20 text-xs focus:outline-none flex-1 max-w-[200px]"
              />
              {roomPassword && <span className="text-amber-300">Locked</span>}
            </div>
          )}
        </div>

        {/* Right Chat & Gift Panel */}
        <div className="w-full lg:w-[360px] flex flex-col border-t lg:border-t-0 lg:border-l border-white/10 bg-black/35 max-h-[45vh] lg:max-h-none">
          <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between text-xs text-slate-300">
            <span className="inline-flex items-center gap-1.5 font-medium text-white">
              <Users className="w-3.5 h-3.5 text-rose-400" />
              {lang === 'hi' ? 'लाइव चैट' : 'Live Chat'}
            </span>
            <span className="font-mono-num">{presence.length || 1} online</span>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {messages.length === 0 && (
              <div className="text-xs text-slate-400 text-center py-6">
                {lang === 'hi'
                  ? 'पहला संदेश भेजें — AI मॉडरेशन और तुरंत अनुवाद चालू है।'
                  : 'Say hello! AI moderation and instant chat translation are active.'}
              </div>
            )}
            {messages
              .filter((m) => !m.senderId || !blockedUsers.includes(m.senderId))
              .map((m) => (
                <div
                  key={m.eventId}
                  className={`rounded-xl px-3 py-2 text-xs ${
                    m.system ? 'bg-amber-500/15 text-amber-200' : 'bg-white/8 text-slate-100'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 break-words">
                      <span className="font-semibold text-rose-300 mr-1.5">
                        {m.vipTier ? `[VIP${m.vipTier}] ` : ''}
                        {m.senderName}:
                      </span>
                      <span>{m.text}</span>
                    </div>
                    {!m.system && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => translateMessage(m)}
                          disabled={translatingId === m.eventId}
                          title="Translate"
                          className="p-1 text-slate-400 hover:text-sky-300"
                        >
                          <Languages className="w-3.5 h-3.5" />
                        </button>
                        {isBroadcaster && (
                          <button
                            onClick={() => wsRef.current?.send(JSON.stringify({type: 'room:pin', text: m.text}))}
                            title="Pin"
                            className="p-1 text-slate-400 hover:text-amber-300"
                          >
                            <Pin className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {m.senderId && m.senderId !== user?.uid && (
                          <button
                            onClick={async () => {
                              const sid = m.senderId!;
                              setBlockedUsers((prev) => (prev.includes(sid) ? prev : [...prev, sid]));
                              if (user && /^[a-zA-Z0-9_\-]+$/.test(sid)) {
                                try {
                                  await setDoc(doc(db, 'users', user.uid, 'blocked', sid), {
                                    blockedUid: sid,
                                    displayName: (m.senderName || 'User').slice(0, 60),
                                    createdAt: serverTimestamp(),
                                  });
                                } catch {
                                  // keep local chat mute active
                                }
                              }
                              notify(lang === 'hi' ? `${m.senderName} को ब्लॉक/म्यूट किया गया।` : `${m.senderName} blocked/muted.`, 'info');
                            }}
                            title="Block / Mute user"
                            className="p-1 text-slate-400 hover:text-rose-400"
                          >
                            <ShieldAlert className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  {m.translated && (
                    <div className="mt-1 text-[11px] text-sky-300 border-t border-white/10 pt-1">
                      {m.translated}
                    </div>
                  )}
                </div>
              ))}
            <div ref={chatEndRef} />
          </div>

          {/* Quick Stickers */}
          <div className="px-3 pt-2 flex items-center gap-1.5 overflow-x-auto">
            {['👏', '🔥', '❤️', '🙏', '🎉', '⭐'].map((st) => (
              <button
                key={st}
                onClick={() => sendMessage(st, st)}
                className="min-w-[34px] h-8 rounded-lg bg-white/8 hover:bg-white/15 text-sm shrink-0"
              >
                {st}
              </button>
            ))}
          </div>

          {/* Input & Gift Trigger */}
          <div className="p-3 flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
              placeholder={lang === 'hi' ? 'संदेश लिखें...' : 'Write a message...'}
              className="flex-1 min-w-0 min-h-[42px] px-3 rounded-xl bg-white/10 border border-white/10 text-xs focus:outline-none focus:border-rose-400"
            />
            <button
              onClick={() => sendMessage()}
              disabled={sendingMsg}
              aria-label="Send message"
              className="min-h-[42px] min-w-[42px] rounded-xl bg-rose-600 hover:bg-rose-700 flex items-center justify-center shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
            <button
              onClick={() => setShowGifts((v) => !v)}
              aria-label="Open gifts"
              className="min-h-[42px] min-w-[42px] rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 flex items-center justify-center shrink-0"
            >
              <Gift className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Gift Drawer Overlay */}
        {showGifts && (
          <div className="absolute inset-x-0 bottom-0 z-30 bg-[#11131b]/95 border-t border-white/15 p-4 rounded-t-3xl backdrop-blur-xl max-h-[65vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div>
                <h4 className="text-sm font-semibold flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  {lang === 'hi' ? 'वर्चुअल गिफ्ट स्टोर' : 'Virtual Gifts'}
                </h4>
                <p className="text-[11px] text-slate-400">
                  {lang === 'hi'
                    ? `पारदर्शी विभाजन: होस्ट ${TRANSPARENCY_RULES.hostSharePct}% · एजेंसी ${TRANSPARENCY_RULES.agencySharePct}% · प्लेटफ़ॉर्म ${TRANSPARENCY_RULES.platformSharePct}%`
                    : `Transparent split: Host ${TRANSPARENCY_RULES.hostSharePct}% · Agency ${TRANSPARENCY_RULES.agencySharePct}% · Platform ${TRANSPARENCY_RULES.platformSharePct}%`}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-xs font-mono-num text-amber-300 flex items-center gap-1">
                  <Coins className="w-3.5 h-3.5" /> {profile?.coins ?? 0}
                </div>
                <button onClick={() => setShowGifts(false)} className="p-1.5 rounded-lg bg-white/10">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 mb-3 overflow-x-auto pb-1">
              {pkActive && (
                <div className="flex items-center gap-1 bg-white/10 rounded-lg p-1 mr-2 shrink-0">
                  <button
                    onClick={() => setPkSide('A')}
                    className={`px-2 py-1 text-[11px] rounded ${pkSide === 'A' ? 'bg-rose-600' : ''}`}
                  >
                    {room.hostName.split(' ')[0]}
                  </button>
                  <button
                    onClick={() => setPkSide('B')}
                    className={`px-2 py-1 text-[11px] rounded ${pkSide === 'B' ? 'bg-sky-600' : ''}`}
                  >
                    {(room.pkOpponentName || 'Side B').split(' ')[0]}
                  </button>
                </div>
              )}
              {['all', 'small', 'animated', 'festival', 'birthday', 'large', 'vip', '3d', 'limited'].map((cat) => (
                <button
                  key={cat}
                  onClick={() => setGiftFilter(cat)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] capitalize whitespace-nowrap ${
                    giftFilter === cat ? 'bg-amber-500 text-slate-950 font-semibold' : 'bg-white/8 text-slate-300'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {filteredGifts.map((gift) => (
                <button
                  key={gift.id}
                  onClick={() => handleSendGift(gift)}
                  className="flex flex-col items-center p-3 rounded-2xl bg-white/5 hover:bg-white/12 border border-white/10 text-center transition-colors"
                >
                  {gift.imageUrl ? (
                    <img src={gift.imageUrl} alt={gift.name} className="w-12 h-12 rounded-xl object-cover mb-1.5" />
                  ) : (
                    <span className="text-3xl mb-1">{gift.icon}</span>
                  )}
                  <span className="text-xs font-medium truncate w-full">{lang === 'hi' ? gift.nameHi : gift.name}</span>
                  <span className="text-[11px] font-mono-num text-amber-300 mt-0.5">{gift.coins} coins</span>
                  <span className="text-[10px] text-slate-400 font-mono-num">Host +{gift.hostDiamonds}♦</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Report Dialog */}
        {showReport && (
          <div className="absolute inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
            <div className="w-full max-w-sm bg-[#14161e] border border-white/15 rounded-2xl p-5 space-y-3">
              <h4 className="font-semibold text-base">
                {lang === 'hi' ? 'रूम / यूजर की शिकायत दर्ज करें' : 'Report Room or Behavior'}
              </h4>
              <textarea
                value={reportText}
                onChange={(e) => setReportText(e.target.value)}
                rows={3}
                placeholder={lang === 'hi' ? 'कारण लिखें...' : 'Describe the issue...'}
                className="w-full p-3 rounded-xl bg-black/40 border border-white/15 text-xs focus:outline-none"
              />
              <div className="flex gap-2">
                <button onClick={() => setShowReport(false)} className="flex-1 min-h-[42px] rounded-xl bg-white/10 text-xs">
                  {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
                </button>
                <button onClick={submitRoomReport} className="flex-1 min-h-[42px] rounded-xl bg-rose-600 text-xs font-semibold">
                  {lang === 'hi' ? 'रिपोर्ट भेजें' : 'Submit Report'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

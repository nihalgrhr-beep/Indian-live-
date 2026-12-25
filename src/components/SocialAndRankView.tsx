import React, {useEffect, useState} from 'react';
import {
  Calendar,
  Heart,
  MessageCircle,
  Send,
  Share2,
  Trophy,
  Users,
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
import {db} from '../lib/firebase';
import {useAuth} from '../context/AuthContext';
import {ASSETS} from '../lib/i18n';
import type {Agency, AppEvent, DirectMessage, FamilyGroup, SocialPost, UserProfile} from '../lib/types';

export const SocialView: React.FC = () => {
  const {user, profile, lang, notify, signIn} = useAuth();
  const [subTab, setSubTab] = useState<'feed' | 'friends' | 'dm' | 'events'>('feed');
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [postText, setPostText] = useState('');
  const [postCat, setPostCat] = useState('Status');
  const [creators, setCreators] = useState<UserProfile[]>([]);
  const [events, setEvents] = useState<AppEvent[]>([]);
  const [dmTarget, setDmTarget] = useState<UserProfile | null>(null);
  const [dmMessages, setDmMessages] = useState<DirectMessage[]>([]);
  const [dmText, setDmText] = useState('');
  const [newEventTitle, setNewEventTitle] = useState('');
  const [newEventPrize, setNewEventPrize] = useState('');

  const loadData = async () => {
    try {
      const pSnap = await getDocs(query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(25)));
      setPosts(pSnap.docs.map((d) => ({id: d.id, ...(d.data() as SocialPost)})));
    } catch {
      // ignore empty
    }
    try {
      const uSnap = await getDocs(query(collection(db, 'users'), where('status', '==', 'active'), limit(20)));
      setCreators(uSnap.docs.map((d) => d.data() as UserProfile));
    } catch {
      // ignore
    }
    try {
      const eSnap = await getDocs(query(collection(db, 'events'), limit(20)));
      setEvents(eSnap.docs.map((d) => ({id: d.id, ...(d.data() as AppEvent)})));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const loadDm = async (target: UserProfile) => {
    if (!user) return;
    setDmTarget(target);
    const threadId = [user.uid, target.uid].sort().join('_');
    try {
      const snap = await getDocs(
        query(collection(db, 'directMessages'), where('senderId', 'in', [user.uid, target.uid]), limit(40))
      );
      const filtered = snap.docs
        .map((d) => ({id: d.id, ...(d.data() as DirectMessage)}))
        .filter((m) => m.threadId === threadId);
      setDmMessages(filtered);
    } catch {
      setDmMessages([]);
    }
  };

  const publishPost = async () => {
    if (!user || !profile) {
      signIn();
      return;
    }
    if (!postText.trim()) return;
    try {
      await addDoc(collection(db, 'posts'), {
        authorId: user.uid,
        authorName: (profile.displayName || 'User').slice(0, 60),
        authorPhoto: profile.photoURL || '',
        content: postText.trim().slice(0, 500),
        mediaUrl: '',
        category: postCat,
        likesCount: 0,
        commentsCount: 0,
        createdAt: serverTimestamp(),
      });
      setPostText('');
      notify(lang === 'hi' ? 'पोस्ट शेयर की गई!' : 'Post published!', 'success');
      loadData();
    } catch {
      notify(lang === 'hi' ? 'पोस्ट प्रकाशित नहीं हो सकी।' : 'Could not publish post.', 'error');
    }
  };

  const likePost = async (post: SocialPost) => {
    if (!user || !post.id) {
      notify(lang === 'hi' ? 'लाइक करने के लिए लॉगिन करें।' : 'Sign in to like posts.', 'info');
      return;
    }
    await updateDoc(doc(db, 'posts', post.id), {likesCount: increment(1)});
    setPosts((prev) => prev.map((p) => (p.id === post.id ? {...p, likesCount: p.likesCount + 1} : p)));
  };

  const sendDm = async () => {
    if (!user || !dmTarget || !dmText.trim()) return;
    const threadId = [user.uid, dmTarget.uid].sort().join('_');
    try {
      await addDoc(collection(db, 'directMessages'), {
        threadId,
        senderId: user.uid,
        receiverId: dmTarget.uid,
        text: dmText.trim().slice(0, 500),
        createdAt: serverTimestamp(),
      });
      setDmText('');
      loadDm(dmTarget);
    } catch {
      notify(lang === 'hi' ? 'मैसेज नहीं भेजा जा सका।' : 'Could not send message.', 'error');
    }
  };

  const createEvent = async () => {
    if (!user || !newEventTitle.trim()) return;
    try {
      await addDoc(collection(db, 'events'), {
        title: newEventTitle.trim().slice(0, 100),
        cadence: 'festival',
        description: 'Community live streaming contest hosted on StarLive.',
        prizeLabel: (newEventPrize.trim() || '5,000 Coins Pool').slice(0, 80),
        creatorId: user.uid,
        participantsCount: 1,
        createdAt: serverTimestamp(),
      });
      setNewEventTitle('');
      setNewEventPrize('');
      notify(lang === 'hi' ? 'इवेंट बनाया गया!' : 'Event created!', 'success');
      loadData();
    } catch {
      notify('Could not create event.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-display font-bold">
            {lang === 'hi' ? 'सोशल फ़ीड, दोस्त और इवेंट' : 'Social Feed, Friends & Events'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {lang === 'hi' ? 'स्टेटस शेयर करें, दोस्तों से जुड़ें, प्राइवेट चैट करें और त्योहार इवेंट्स में भाग लें।' : 'Share moments, connect with friends, message privately, and join festival events.'}
          </p>
        </div>
      </div>

      {/* Stories / Status strip */}
      <div className="flex items-center gap-3 overflow-x-auto pb-1">
        {[
          {name: 'Priya', img: ASSETS.hostPriya, label: 'Unplugged'},
          {name: 'Rohan', img: ASSETS.hostRohan, label: 'PK Live'},
          {name: 'Ananya', img: ASSETS.hostAnanya, label: 'Diwali Vibe'},
          {name: 'Kabir', img: ASSETS.hostKabir, label: 'Shayari'},
        ].map((st) => (
          <div key={st.name} className="flex flex-col items-center shrink-0">
            <div className="w-16 h-16 rounded-full p-0.5 bg-gradient-to-tr from-rose-500 to-amber-400">
              <img src={st.img} alt={st.name} className="w-full h-full object-cover rounded-full border-2 border-white dark:border-[#0b0c10]" />
            </div>
            <span className="text-xs font-medium mt-1">{st.name}</span>
            <span className="text-[10px] text-slate-500">{st.label}</span>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-white/5 rounded-xl overflow-x-auto">
        {(
          [
            ['feed', lang === 'hi' ? 'फ़ीड' : 'Feed'],
            ['friends', lang === 'hi' ? 'क्रिएटर्स और दोस्त' : 'Friends'],
            ['dm', lang === 'hi' ? 'प्राइवेट चैट' : 'Messages'],
            ['events', lang === 'hi' ? 'इवेंट्स' : 'Events'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setSubTab(id)}
            className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold whitespace-nowrap ${
              subTab === id
                ? 'bg-white dark:bg-[#1c1f2b] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === 'feed' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-4 space-y-3">
            <textarea
              value={postText}
              onChange={(e) => setPostText(e.target.value)}
              rows={2}
              placeholder={lang === 'hi' ? 'अपना स्टेटस या अपडेट शेयर करें...' : 'Share a moment or status update...'}
              className="w-full p-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/10 text-sm focus:outline-none"
            />
            <div className="flex items-center justify-between gap-3">
              <select
                value={postCat}
                onChange={(e) => setPostCat(e.target.value)}
                className="min-h-[38px] px-3 rounded-lg bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/10 text-xs"
              >
                <option value="Status">Status</option>
                <option value="Music">Music</option>
                <option value="Festival">Festival</option>
                <option value="Go Live Alert">Go Live Alert</option>
              </select>
              <button
                onClick={publishPost}
                className="min-h-[40px] px-5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
              >
                {lang === 'hi' ? 'पोस्ट करें' : 'Post'}
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {posts.map((post) => (
              <article key={post.id} className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-5 space-y-3">
                <div className="flex items-center gap-3">
                  <img
                    src={post.authorPhoto || '/icon.svg'}
                    alt={post.authorName}
                    className="w-10 h-10 rounded-full object-cover"
                  />
                  <div>
                    <div className="text-sm font-semibold">{post.authorName}</div>
                    <div className="text-xs text-slate-500">{post.category || 'Status'}</div>
                  </div>
                </div>
                <p className="text-sm leading-relaxed">{post.content}</p>
                <div className="flex items-center gap-5 pt-2 border-t border-slate-200 dark:border-white/10 text-xs text-slate-500">
                  <button onClick={() => likePost(post)} className="inline-flex items-center gap-1.5 hover:text-rose-500">
                    <Heart className="w-4 h-4" /> <span className="font-mono-num">{post.likesCount}</span>
                  </button>
                  <button
                    onClick={() => notify(lang === 'hi' ? 'कमेंट थ्रेड जल्द खुल रहा है।' : 'Replies synced to room chat.', 'info')}
                    className="inline-flex items-center gap-1.5 hover:text-sky-500"
                  >
                    <MessageCircle className="w-4 h-4" /> <span className="font-mono-num">{post.commentsCount}</span>
                  </button>
                  <button
                    onClick={() => {
                      navigator.clipboard?.writeText(post.content);
                      notify(lang === 'hi' ? 'लिंक/टेक्स्ट कॉपी हुआ!' : 'Copied to share!', 'success');
                    }}
                    className="inline-flex items-center gap-1.5 hover:text-amber-500"
                  >
                    <Share2 className="w-4 h-4" /> Share
                  </button>
                </div>
              </article>
            ))}
            {posts.length === 0 && (
              <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-8 text-center text-sm text-slate-500">
                {lang === 'hi' ? 'अभी कोई पोस्ट नहीं है — पहली पोस्ट साझा करें!' : 'No posts yet — publish the first moment!'}
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'friends' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {creators.map((c) => (
            <div key={c.uid} className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img src={c.photoURL || '/icon.svg'} alt={c.displayName} className="w-11 h-11 rounded-full object-cover shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{c.displayName}</div>
                  <div className="text-xs text-slate-500 font-mono-num">ID {c.numericId} · Lv {c.level || 1}</div>
                </div>
              </div>
              <button
                onClick={() => {
                  setSubTab('dm');
                  loadDm(c);
                }}
                className="min-h-[38px] px-3 rounded-xl bg-rose-600/15 text-rose-600 dark:text-rose-400 text-xs font-semibold shrink-0"
              >
                Message
              </button>
            </div>
          ))}
        </div>
      )}

      {subTab === 'dm' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-3 space-y-1 max-h-[420px] overflow-y-auto">
            {creators.filter((c) => c.uid !== user?.uid).map((c) => (
              <button
                key={c.uid}
                onClick={() => loadDm(c)}
                className={`w-full flex items-center gap-2.5 p-2.5 rounded-xl text-left text-xs ${
                  dmTarget?.uid === c.uid ? 'bg-rose-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-white/5'
                }`}
              >
                <img src={c.photoURL || '/icon.svg'} alt={c.displayName} className="w-8 h-8 rounded-full object-cover" />
                <span className="font-medium truncate">{c.displayName}</span>
              </button>
            ))}
            {creators.length <= 1 && (
              <p className="text-xs text-slate-500 p-4 text-center">Other signed-in users appear here.</p>
            )}
          </div>
          <div className="lg:col-span-2 rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 flex flex-col h-[420px]">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-white/10 text-sm font-semibold">
              {dmTarget ? dmTarget.displayName : lang === 'hi' ? 'चैट के लिए मित्र चुनें' : 'Select a friend to chat'}
            </div>
            <div className="flex-1 p-4 overflow-y-auto space-y-2">
              {dmMessages.map((m) => (
                <div
                  key={m.id}
                  className={`max-w-[75%] rounded-2xl px-3.5 py-2 text-xs ${
                    m.senderId === user?.uid
                      ? 'ml-auto bg-rose-600 text-white'
                      : 'bg-slate-100 dark:bg-white/10'
                  }`}
                >
                  {m.text}
                </div>
              ))}
            </div>
            <div className="p-3 border-t border-slate-200 dark:border-white/10 flex gap-2">
              <input
                value={dmText}
                onChange={(e) => setDmText(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && sendDm()}
                placeholder="Type message..."
                className="flex-1 min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/10 text-xs"
              />
              <button onClick={sendDm} className="min-h-[40px] px-4 rounded-xl bg-rose-600 text-white">
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {subTab === 'events' && (
        <div className="space-y-4">
          {user && (
            <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-4 flex flex-col sm:flex-row gap-3">
              <input
                value={newEventTitle}
                onChange={(e) => setNewEventTitle(e.target.value)}
                placeholder={lang === 'hi' ? 'नए इवेंट का नाम (जैसे: दिवाली गायन प्रतियोगिता)' : 'New event title (e.g. Diwali Singing Cup)'}
                className="flex-1 min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/10 text-xs"
              />
              <input
                value={newEventPrize}
                onChange={(e) => setNewEventPrize(e.target.value)}
                placeholder="Prize (e.g. 10,000 Coins)"
                className="sm:w-48 min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/10 text-xs"
              />
              <button onClick={createEvent} className="min-h-[42px] px-5 rounded-xl bg-amber-500 text-slate-950 text-xs font-semibold">
                Create Event
              </button>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              ...events,
              {
                id: 'fest-diwali',
                title: 'Diwali Star Showcase',
                cadence: 'festival' as const,
                description: 'Celebrate with Diwali Diya gifts and compete for top creator crown.',
                prizeLabel: '50,000 Coins + Royal Frame',
                creatorId: 'official',
                participantsCount: 1240,
              },
              {
                id: 'weekly-pk',
                title: 'Weekly PK Champions League',
                cadence: 'weekly' as const,
                description: 'Top 2-player PK hosts across India unlock bonus commissions.',
                prizeLabel: '25,000 Diamonds Pool',
                creatorId: 'official',
                participantsCount: 412,
              },
            ].map((ev) => (
              <div key={ev.id} className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-5 space-y-2">
                <div className="flex items-center justify-between text-xs text-amber-500 font-medium capitalize">
                  <span className="inline-flex items-center gap-1"><Calendar className="w-3.5 h-3.5" /> {ev.cadence}</span>
                  <span className="font-mono-num">{ev.participantsCount} joined</span>
                </div>
                <h3 className="text-base font-semibold">{ev.title}</h3>
                <p className="text-xs text-slate-500">{ev.description}</p>
                <div className="flex items-center justify-between pt-2">
                  <span className="text-xs font-semibold text-emerald-500">{ev.prizeLabel}</span>
                  <button
                    onClick={async () => {
                      if (ev.id && !ev.id.startsWith('fest-') && !ev.id.startsWith('weekly-')) {
                        await updateDoc(doc(db, 'events', ev.id), {participantsCount: increment(1)}).catch(() => {});
                      }
                      notify(lang === 'hi' ? `${ev.title} में रजिस्ट्रेशन सफल!` : `Registered for ${ev.title}!`, 'success');
                    }}
                    className="min-h-[36px] px-4 rounded-xl bg-rose-600 text-white text-xs font-semibold"
                  >
                    Join
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const RankingsView: React.FC = () => {
  const {lang} = useAuth();
  const [board, setBoard] = useState<'hosts' | 'agencies' | 'gifters' | 'families'>('hosts');
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [agencies, setAgencies] = useState<Agency[]>([]);
  const [families, setFamilies] = useState<FamilyGroup[]>([]);

  useEffect(() => {
    getDocs(query(collection(db, 'agencies'), limit(15)))
      .then((s) => setAgencies(s.docs.map((d) => ({id: d.id, ...(d.data() as Agency)}))))
      .catch(() => {});
    getDocs(query(collection(db, 'families'), limit(15)))
      .then((s) => setFamilies(s.docs.map((d) => ({id: d.id, ...(d.data() as FamilyGroup)}))))
      .catch(() => {});
  }, []);

  const demoRows =
    board === 'hosts'
      ? [
          {name: 'Priya Sharma', meta: 'Mumbai · Lv 68', score: 148200, photo: ASSETS.hostPriya},
          {name: 'Rohan Verma', meta: 'Delhi NCR · Lv 62', score: 121900, photo: ASSETS.hostRohan},
          {name: 'Ananya Nair', meta: 'Bengaluru · Lv 54', score: 98400, photo: ASSETS.hostAnanya},
          {name: 'Kabir Malhotra', meta: 'Lucknow · Lv 49', score: 74500, photo: ASSETS.hostKabir},
        ]
      : board === 'agencies'
        ? [
            ...agencies.map((a) => ({name: a.name, meta: `${a.tier} · ${a.hostCount} hosts`, score: Math.round(a.totalEarningsInr || 12000), photo: ''})),
            {name: 'Surya Star Agency', meta: 'Super Agency · 84 hosts', score: 842000, photo: ''},
            {name: 'Bharat Live Creators', meta: 'Gold · 42 hosts', score: 516000, photo: ''},
          ]
        : board === 'families'
          ? [
              ...families.map((f) => ({name: f.name, meta: `${f.groupType} · ${f.memberCount} members`, score: f.score, photo: ''})),
              {name: 'Mumbai Royals', meta: 'Family · 128 members', score: 215000, photo: ''},
              {name: 'Delhi Mavericks', meta: 'Club · 96 members', score: 184000, photo: ''},
            ]
          : [
              {name: 'Aarav Patel', meta: 'SVIP 8 · Top Gifter', score: 325000, photo: ''},
              {name: 'Vikram Desai', meta: 'VIP 6 · Patron', score: 214000, photo: ''},
              {name: 'Meera Iyer', meta: 'VIP 5 · Supporter', score: 179000, photo: ''},
            ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-display font-bold flex items-center gap-2.5">
            <Trophy className="w-7 h-7 text-amber-500" />
            {lang === 'hi' ? 'लीडरबोर्ड रैंकिंग' : 'Leaderboards & Rankings'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {lang === 'hi' ? 'टॉप होस्ट, एजेंसी, गिफ्टर और फैमिली रैंकिंग।' : 'Top hosts, agencies, gifters, and families across India.'}
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-white/5 rounded-xl">
          {(['daily', 'weekly', 'monthly'] as const).map((p) => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold capitalize ${
                period === p ? 'bg-white dark:bg-[#1c1f2b] shadow-sm' : 'text-slate-500'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-white/5 rounded-xl overflow-x-auto">
        {(
          [
            ['hosts', lang === 'hi' ? 'टॉप होस्ट' : 'Top Hosts'],
            ['agencies', lang === 'hi' ? 'टॉप एजेंसी' : 'Top Agencies'],
            ['gifters', lang === 'hi' ? 'टॉप गिफ्टर' : 'Top Gifters'],
            ['families', lang === 'hi' ? 'फैमिली और क्लब' : 'Families & Clubs'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setBoard(id)}
            className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold whitespace-nowrap ${
              board === id ? 'bg-white dark:bg-[#1c1f2b] shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 divide-y divide-slate-200 dark:divide-white/10">
        {demoRows.map((row, idx) => (
          <div key={`${row.name}-${idx}`} className="p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold font-mono-num shrink-0 ${
                  idx === 0
                    ? 'bg-amber-500 text-slate-950'
                    : idx === 1
                      ? 'bg-slate-300 text-slate-900'
                      : idx === 2
                        ? 'bg-amber-700 text-white'
                        : 'bg-slate-100 dark:bg-white/10'
                }`}
              >
                {idx + 1}
              </div>
              {row.photo ? (
                <img src={row.photo} alt={row.name} className="w-10 h-10 rounded-full object-cover shrink-0" />
              ) : (
                <div className="w-10 h-10 rounded-full bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
                  <Users className="w-4 h-4" />
                </div>
              )}
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">{row.name}</div>
                <div className="text-xs text-slate-500 truncate">{row.meta}</div>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-sm font-bold font-mono-num text-amber-500">
                {row.score.toLocaleString('en-IN')}
              </div>
              <div className="text-[10px] text-slate-500 uppercase">{period} pts</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { theme } from '../lib/platformTheme';
import { levelAndEloLabel } from '../lib/padelLevelUtils';
import { matchLevelWarning } from '../lib/matchLevelWarning.js';
import { AvatarCircle } from '../components/AvatarCircle';
import { Search, X } from 'lucide-react';
import {
  fetchConversations,
  sendMessage,
  markMessagesRead,
  setDmMessageReaction,
} from '../lib/chatUtils';
import {
  cleanGroupText,
  fetchGroupChats,
  fetchGroupMessages,
  fetchGroupMeta,
  groupIsRich,
  markGroupRead,
  sendGroupMessage,
  subscribeToGroup,
} from '../lib/groupChats';
import { GROUP_KINDS, describeGroup, groupChatPath, groupPreview, groupRef, parseGroupRef } from '../lib/groupChatText';
import { setLeagueTeamMessageReaction } from '../lib/leagueTeamChatUtils';
import { useLiveRefetch } from '../lib/useLiveRefetch';
import { fetchInvitableMatches, buildInvitePayloadForMatch, joinMatchFromChatInvite, fetchShareableCourts } from '../lib/chatInviteUtils';
import { mapUserFacingError } from '../lib/userFacingErrors';
import { useConfirm } from '../lib/ConfirmDialogProvider';
import { buildKampe2v2DetailPath } from '../lib/kampeDetailRoutes';
import { CHAT_MESSAGE_TYPES, buildTimeSuggestionPayload, buildVenueSharePayload, formatMatchInviteTitle, messagePreview, timeAcceptText } from '../lib/chatMessageUtils';
import { onlineStatusLabel } from '../lib/chatPresenceUtils';
import { useOnlineIds } from '../lib/presence';
import { broadcastDmTyping, subscribeDmTyping, broadcastTeamTyping, subscribeTeamTyping } from '../lib/dmTypingUtils';
import { BottomSheet } from '../components/BottomSheet';
import { DateInputField } from '../components/DateInputField';
import { fetchDmHiddenUserIds, fetchUsersIBlocked } from '../lib/userModeration';
import { BeskedChatActions } from '../components/BeskedChatActions';
import { ChatInbox, ChatComposeButton } from '../components/chat/ChatInbox';
import { ScreenHeader } from '../components/ScreenHeader';
import { EmptyState } from '../components/ScreenState';
import { PushNudge } from '../components/PushNudge';
import { chatStarters } from '../lib/chatStarters';
import { ChatThreadHeader } from '../components/chat/ChatThreadHeader';
import { ChatMessageList } from '../components/chat/ChatMessageList';
import { ChatInputBar } from '../components/chat/ChatInputBar';
import { MobileChatOverlay } from '../components/chat/MobileChatOverlay';
import {
  blurActiveMobileChatFocus,
  nudgeMobileChatViewportAfterKeyboard,
} from '../lib/mobileChatViewport';
import { CONVO_CACHE_TTL_MS, CONVO_CACHE_BY_USER, PROCESSED_UNREAD_MESSAGE_IDS } from '../lib/chatCacheUtils';
import { useChatThread } from '../lib/chatThreadStore';
import { createPendingMessage, markUnsent, mergeFetched, receiveMessage, removeMessage } from '../lib/chatOutbox';
import { chatDraftsKey, getCachedChatPartner, prefetchDmThread } from '../lib/playerChat';
import { sanitizeText } from '../lib/platformUtils';
import { uniqueChannelName } from '../lib/realtimeChannel';
import { useScreenState } from '../lib/screenCache';
import { buildProfileNameSearchOrFilter } from '../lib/postgrestFilterUtils';
import { playerPlaceLine } from '../lib/nearbyPlayers';
import { copenhagenTodayYmd } from '../lib/matchDisplayUtils';

const CHAT_WINDOW_SIZE = 80;
/** De øverste samtaler hentes på forhånd, så de åbner med det samme. */
const PREPARE_THREADS = 3;
/** Så længe tager det, samtalen glider ud (se .pm-mobile-chat-overlay.is-leaving). */
const LEAVE_MS = 200;
/** Lidt mere end afstanden mellem to "skriver…"-signaler. */
const TYPING_VISIBLE_MS = 3200;
/** Er samtalen lige hentet på forhånd, hentes den ikke en gang til. */
const THREAD_FRESH_MS = 5000;
const NO_DRAFTS = {};

/** Den åbne samtale står i adressen (`?med=`, `?hold=`, `?kamp=`, `?turnering=`) eller i historikken (`pmThread`). */
function threadFromLocation({ search, state }) {
  const query = new URLSearchParams(search);
  const thread = state?.pmThread || '';
  const kind = GROUP_KINDS.find((k) => query.get(k));
  const group = kind ? groupRef(kind, query.get(kind)) : (parseGroupRef(thread) ? thread : null);
  return { dm: group ? null : query.get('med') || /^dm:(.+)$/.exec(thread)?.[1] || null, group };
}

export function BeskedTab({ user, showToast, setTab }) {
  const location = useLocation();
  const navigate = useNavigate();
  const ask = useConfirm();

  const [initial] = useState(() => threadFromLocation(location));
  const initWithUser = initial.dm;
  const locationPartner = location.state?.chatPartner;
  const seededPartner = (
    locationPartner && initWithUser && String(locationPartner.id) === String(initWithUser)
      ? locationPartner
      : getCachedChatPartner(initWithUser)
  ) || null;

  // Samtalerne fra sidst vises fra første billede (før blev de først sat bagefter: et blink).
  const [knownInbox] = useState(() => {
    const cached = CONVO_CACHE_BY_USER.get(String(user?.id));
    return cached?.ok ? cached : null;
  });
  const [conversations, setConversations] = useState(knownInbox?.conversations || []);
  /** Liga-hold, kampe og turneringer (se lib/groupChats.js). */
  const [groups, setGroups] = useState(knownInbox?.groups || []);
  const [profiles, setProfiles] = useState(() => ({
    ...(knownInbox?.profiles || {}),
    ...(seededPartner?.id ? { [seededPartner.id]: { ...knownInbox?.profiles?.[seededPartner.id], ...seededPartner } } : {}),
  }));
  const [selectedId, setSelectedId] = useState(initial.dm);
  const [selectedGroup, setSelectedGroup] = useState(initial.group);
  /** Navn, dag og bane på en samtale, der er åbnet fra et link og ikke står på listen. */
  const [linkedGroup, setLinkedGroup] = useState(null);
  const [inboxSearch, setInboxSearch] = useState('');
  const [otherTyping, setOtherTyping] = useState(false);
  const [actionSheet, setActionSheet] = useState(null);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [invitableMatches, setInvitableMatches] = useState([]);
  const [shareableCourts, setShareableCourts] = useState([]);
  const [timeDraft, setTimeDraft] = useState({ date: '', time: '18:00' });
  const [joiningInviteId, setJoiningInviteId] = useState(null);
  const [loadingConvos, setLoadingConvos] = useState(!knownInbox);
  const [convoLoadError, setConvoLoadError] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeQuery, setComposeQuery] = useState('');
  const [composeResults, setComposeResults] = useState([]);
  const [composeSearching, setComposeSearching] = useState(false);
  const [isMobileView, setIsMobileView] = useState(() => (typeof window !== 'undefined' ? window.innerWidth <= 768 : false));
  const [dmHiddenIds, setDmHiddenIds] = useState(() => new Set());
  const [blockedByMeIds, setBlockedByMeIds] = useState(() => new Set());
  /** Åbnet fra indbakken: samtalen glider ind (og ud igen). */
  const [slide, setSlide] = useState(false);
  const [leaving, setLeaving] = useState(false);
  /** Tæller op, når appen kommer frem igen, så samtalen hentes stille på ny. */
  const [refreshTick, setRefreshTick] = useState(0);

  const threadKey = selectedId
    ? `${user?.id}:${selectedId}`
    : (selectedGroup ? `${user?.id}:${selectedGroup}` : null);
  const { messages, loaded: threadLoaded, update: updateThread, sync: syncThread } = useChatThread(threadKey);
  const [threadError, setThreadError] = useState(null);
  const threadFailed = !threadLoaded && threadError === threadKey;

  // En påbegyndt besked hører til sin egen samtale (før fulgte teksten med over i den næste).
  const [drafts, setDrafts] = useScreenState(chatDraftsKey(user?.id), NO_DRAFTS);
  const inputText = (threadKey && drafts[threadKey]) || '';
  const setInputText = useCallback((text) => {
    if (threadKey) setDrafts((prev) => ({ ...prev, [threadKey]: text }));
  }, [setDrafts, threadKey]);

  // Lange samtaler: vis de nyeste, og hent resten frem med en knap.
  const [older, setOlder] = useState({ key: null, hidden: 0 });
  let hiddenMessageCount = older.key === threadKey ? older.hidden : 0;
  if (older.key !== threadKey && (threadLoaded || !threadKey)) {
    hiddenMessageCount = threadKey ? Math.max(0, messages.length - CHAT_WINDOW_SIZE) : 0;
    setOlder({ key: threadKey, hidden: hiddenMessageCount });
  }
  const visibleMessages = useMemo(
    () => (hiddenMessageCount > 0 ? messages.slice(hiddenMessageCount) : messages),
    [hiddenMessageCount, messages],
  );

  const inputRef = useRef(null);
  const composeRef = useRef(null);
  const profilesRef = useRef(profiles);
  const profileRequestsRef = useRef(new Set());
  const markReadTimerRef = useRef(null);
  // Samtaler, hvor spilleren, kampen eller turneringen er slettet (et gammelt link eller en besked).
  const [goneChats, setGoneChats] = useState(() => new Set());
  const markChatGone = useCallback((key) => setGoneChats((prev) => (prev.has(key) ? prev : new Set(prev).add(key))), []);
  const typingTimerRef = useRef(null);
  const leaveTimerRef = useRef(null);
  const composeSearchSeqRef = useRef(0);
  const sendQueueRef = useRef(Promise.resolve());
  const openDmRef = useRef(null);
  const dmHiddenRef = useRef(dmHiddenIds);
  const openGroupRef = useRef(null);
  const group = useMemo(() => {
    if (!selectedGroup) return null;
    return groups.find((g) => g.ref === selectedGroup)
      || (linkedGroup?.ref === selectedGroup ? linkedGroup : { ref: selectedGroup });
  }, [groups, linkedGroup, selectedGroup]);

  useEffect(() => {
    profilesRef.current = profiles;
  }, [profiles]);

  useEffect(() => {
    openDmRef.current = selectedId ? String(selectedId) : null;
  }, [selectedId]);

  useEffect(() => {
    openGroupRef.current = group;
  }, [group]);

  useEffect(() => {
    dmHiddenRef.current = dmHiddenIds;
  }, [dmHiddenIds]);

  useEffect(() => {
    return () => {
      clearTimeout(markReadTimerRef.current);
      clearTimeout(typingTimerRef.current);
      clearTimeout(leaveTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const media = window.matchMedia('(max-width: 768px)');
    const onChange = (event) => setIsMobileView(event.matches);
    setIsMobileView(media.matches);
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    }
    media.addListener(onChange);
    return () => media.removeListener(onChange);
  }, []);

  // Hent profil for en enkelt bruger (til ny samtale via ?med=)
  const ensureProfile = useCallback(async (id) => {
    if (!id || profilesRef.current[id] || profileRequestsRef.current.has(id)) return;
    profileRequestsRef.current.add(id);
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, name, avatar, elo_rating, games_played, level, last_active_at')
        .eq('id', id)
        .maybeSingle();
      if (data) setProfiles(prev => ({ ...prev, [data.id]: data }));
      else if (!error) markChatGone(String(id));
    } finally {
      profileRequestsRef.current.delete(id);
    }
  }, [markChatGone]);

  const scheduleMarkRead = useCallback((otherId, delay = 180) => {
    if (!otherId || !user?.id) return;
    if (markReadTimerRef.current) clearTimeout(markReadTimerRef.current);
    markReadTimerRef.current = setTimeout(() => {
      void markMessagesRead(user.id, otherId);
    }, delay);
  }, [user?.id]);

  const clearConversationUnread = useCallback((otherId) => {
    setConversations(prev => prev.map((c) => (
      c.otherId === otherId && c.unread
        ? { ...c, unread: 0 }
        : c
    )));
  }, []);

  const showTyping = useCallback((typing) => {
    clearTimeout(typingTimerRef.current);
    setOtherTyping(typing);
    if (typing) typingTimerRef.current = setTimeout(() => setOtherTyping(false), TYPING_VISIBLE_MS);
  }, []);

  const upsertConversationFromMessage = useCallback((msg, { incomingRead = false } = {}) => {
    if (!msg || !user?.id) return;
    const otherId = msg.sender_id === user.id ? msg.receiver_id : msg.sender_id;
    if (!otherId) return;
    ensureProfile(otherId);
    const isIncomingUnread = msg.receiver_id === user.id && msg.is_read === false && !incomingRead;
    const countUnread = isIncomingUnread && !PROCESSED_UNREAD_MESSAGE_IDS.has(msg.id);
    if (countUnread) PROCESSED_UNREAD_MESSAGE_IDS.add(msg.id);
    setConversations(prev => {
      const idx = prev.findIndex(c => c.otherId === otherId);
      const existing = idx >= 0 ? prev[idx] : null;
      const last = existing?.lastMessage;
      const prevLastMs = last?.created_at ? new Date(last.created_at).getTime() : 0;
      const nextLastMs = msg.created_at ? new Date(msg.created_at).getTime() : 0;
      // En besked, der var på vej, viger altid for den rigtige (telefonens ur kan gå forkert).
      const lastMessage = nextLastMs >= prevLastMs || last?.sendState ? msg : last;
      // Er det allerede den nyeste på listen, har serveren talt den med.
      const isCounted = !countUnread || last?.id === msg.id;
      const unread = incomingRead ? 0 : (existing?.unread || 0) + (isCounted ? 0 : 1);
      const nextConversation = { otherId, lastMessage, unread };
      const next = idx >= 0
        ? prev.map((c, i) => (i === idx ? nextConversation : c))
        : [nextConversation, ...prev];
      return next.sort(
        (a, b) => new Date(b.lastMessage?.created_at || 0).getTime() - new Date(a.lastMessage?.created_at || 0).getTime()
      );
    });
  }, [ensureProfile, user?.id]);

  const refreshBlockState = useCallback(async () => {
    if (!user?.id) {
      setDmHiddenIds(new Set());
      setBlockedByMeIds(new Set());
      return;
    }
    try {
      const [hidden, mine] = await Promise.all([
        fetchDmHiddenUserIds(user.id),
        fetchUsersIBlocked(user.id),
      ]);
      setDmHiddenIds(hidden);
      setBlockedByMeIds(mine);
    } catch {
      setDmHiddenIds(new Set());
      setBlockedByMeIds(new Set());
    }
  }, [user?.id]);

  useEffect(() => {
    void refreshBlockState();
  }, [refreshBlockState]);

  /** Den åbne samtale er læst, også selv om serveren ikke har nået at notere det. */
  const showGroups = useCallback((rows) => {
    setGroups(rows.map((g) => (g.ref === openGroupRef.current?.ref ? { ...g, unread: 0 } : g)));
  }, []);

  const refreshGroups = useCallback(async () => {
    if (!user?.id) return;
    try {
      if (openGroupRef.current) await markGroupRead(openGroupRef.current.ref, user.id, openGroupRef.current);
      showGroups(await fetchGroupChats(user.id));
    } catch (e) {
      console.warn('gruppesamtaler:', e?.message || e);
    }
  }, [showGroups, user?.id]);

  const loadConversations = useCallback(async ({ force = false } = {}) => {
    if (!user?.id) return;
    const cacheKey = String(user.id);
    const cached = CONVO_CACHE_BY_USER.get(cacheKey);
    if (!force && cached?.ok && Date.now() - (cached.fetchedAt || 0) < CONVO_CACHE_TTL_MS) {
      setLoadingConvos(false);
      return;
    }
    setConvoLoadError(false);
    try {
      const [convos, groupChats] = await Promise.all([
        fetchConversations(user.id),
        fetchGroupChats(user.id).catch((e) => {
          console.warn('gruppesamtaler:', e?.message || e);
          return null;
        }),
      ]);
      // Den åbne samtale er læst, også selv om serveren ikke har nået at notere det.
      setConversations(convos.map((c) => (String(c.otherId) === openDmRef.current ? { ...c, unread: 0 } : c)));
      if (groupChats) showGroups(groupChats);

      const otherIds = convos.map(c => c.otherId);
      const missingIds = otherIds.filter((id) => !profilesRef.current[id] && !profileRequestsRef.current.has(id));
      if (missingIds.length > 0) {
        missingIds.forEach((id) => profileRequestsRef.current.add(id));
        try {
          const { data } = await supabase
            .from('profiles')
            .select('id, full_name, name, avatar, last_active_at, elo_rating, games_played, level')
            .in('id', missingIds);
          const map = {};
          for (const p of data || []) map[p.id] = p;
          if (Object.keys(map).length > 0) {
            setProfiles(prev => ({ ...prev, ...map }));
          }
        } finally {
          missingIds.forEach((id) => profileRequestsRef.current.delete(id));
        }
      }
      CONVO_CACHE_BY_USER.set(cacheKey, {
        fetchedAt: Date.now(),
        ok: true,
        conversations: convos,
        groups: groupChats || cached?.groups || [],
        profiles: profilesRef.current,
      });
      // De øverste samtaler gøres klar i baggrunden.
      otherIds.slice(0, PREPARE_THREADS).forEach((id) => void prefetchDmThread(user.id, id).catch(() => {}));
    } catch (e) {
      console.warn('load conversations:', e);
      // Står listen der allerede, er en fejlet opdatering i baggrunden ikke noget at forstyrre med.
      if (!CONVO_CACHE_BY_USER.get(cacheKey)?.ok) {
        setConvoLoadError(true);
      }
    } finally {
      setLoadingConvos(false);
    }
  }, [showGroups, user?.id]);

  useEffect(() => { void loadConversations(); }, [loadConversations]);

  // Sikrer profil til ny samtale via URL param
  useEffect(() => {
    if (initWithUser) ensureProfile(initWithUser);
  }, [initWithUser, ensureProfile]);

  // Mens appen lå i baggrunden, kan der være kommet beskeder: hent stille, når den kommer frem.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      setRefreshTick((n) => n + 1);
      void loadConversations();
    };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [loadConversations]);

  // Indbakken er live: en ny besked rykker samtalen øverst med det samme.
  useEffect(() => {
    if (!user?.id) return undefined;
    const channel = supabase
      .channel(uniqueChannelName(`chat-inbox-${user.id}`))
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `receiver_id=eq.${user.id}` },
        ({ new: msg }) => {
          const from = String(msg?.sender_id || '');
          // Den åbne samtale tager selv imod.
          if (!from || dmHiddenRef.current.has(from) || openDmRef.current === from) return;
          upsertConversationFromMessage(msg);
          void prefetchDmThread(user.id, from, { maxAgeMs: 0 }).catch(() => {});
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [upsertConversationFromMessage, user?.id]);

  // Hent den åbne samtale. Ligger den i lageret, vises den straks og opdateres stille.
  useEffect(() => {
    if (!selectedId || !user?.id) return undefined;
    const key = `${user.id}:${selectedId}`;
    let cancelled = false;
    setThreadError(null);
    scheduleMarkRead(selectedId, 60);
    clearConversationUnread(selectedId);

    prefetchDmThread(user.id, selectedId, { maxAgeMs: THREAD_FRESH_MS })
      .then((list) => {
        syncThread(key);
        if (cancelled) return;
        const partner = getCachedChatPartner(selectedId);
        if (partner) setProfiles((prev) => ({ ...prev, [partner.id]: { ...prev[partner.id], ...partner } }));
        const lastMsg = list?.[list.length - 1];
        if (lastMsg) upsertConversationFromMessage(lastMsg, { incomingRead: true });
        scheduleMarkRead(selectedId, 60);
      })
      .catch((e) => {
        if (cancelled) return;
        console.warn('load messages:', e);
        setThreadError(key);
      });

    return () => {
      cancelled = true;
    };
  }, [clearConversationUnread, refreshTick, scheduleMarkRead, selectedId, syncThread, upsertConversationFromMessage, user?.id]);

  // Nye beskeder, "Læst" og reaktioner i den åbne samtale.
  useEffect(() => {
    if (!selectedId || !user?.id) return undefined;
    const key = `${user.id}:${selectedId}`;
    const isBetweenUs = (msg) =>
      (msg.sender_id === user.id && msg.receiver_id === selectedId)
      || (msg.sender_id === selectedId && msg.receiver_id === user.id);

    const onInsert = ({ new: msg }) => {
      if (!isBetweenUs(msg)) return;
      updateThread(key, (list) => receiveMessage(list, msg));
      const incoming = msg.receiver_id === user.id;
      // "Læst" sættes kun, når man faktisk har appen fremme.
      const seen = incoming && document.visibilityState === 'visible';
      upsertConversationFromMessage(msg, { incomingRead: seen });
      if (incoming) showTyping(false);
      if (seen) scheduleMarkRead(selectedId, 120);
    };
    const onUpdate = ({ new: msg }) => {
      if (!isBetweenUs(msg)) return;
      updateThread(key, (list) => list.map((m) => (m.id === msg.id ? { ...m, ...msg } : m)));
    };

    let channel = supabase.channel(uniqueChannelName(`chat-${user.id}-${selectedId}`));
    for (const side of ['receiver_id', 'sender_id']) {
      const table = { schema: 'public', table: 'messages', filter: `${side}=eq.${user.id}` };
      channel = channel
        .on('postgres_changes', { event: 'INSERT', ...table }, onInsert)
        .on('postgres_changes', { event: 'UPDATE', ...table }, onUpdate);
    }
    channel.subscribe();
    const typingUnsub = subscribeDmTyping(user.id, selectedId, () => showTyping(true));

    return () => {
      supabase.removeChannel(channel);
      typingUnsub();
      showTyping(false);
    };
  }, [scheduleMarkRead, selectedId, showTyping, updateThread, upsertConversationFromMessage, user?.id]);

  // Den åbne gruppesamtale (liga-hold, kamp eller turnering).
  useEffect(() => {
    if (!selectedGroup || !user?.id) return undefined;
    const key = `${user.id}:${selectedGroup}`;
    let cancelled = false;
    setThreadError(null);
    setGroups((prev) => prev.map((g) => (g.ref === selectedGroup && g.unread ? { ...g, unread: 0 } : g)));

    fetchGroupMeta(selectedGroup)
      .then((meta) => {
        if (cancelled) return;
        if (!meta) {
          markChatGone(selectedGroup);
          return;
        }
        setLinkedGroup(meta);
        void markGroupRead(selectedGroup, user.id, meta);
      })
      .catch(() => {});

    fetchGroupMessages(selectedGroup)
      .then((rows) => updateThread(key, (list) => mergeFetched(list, rows), { loaded: true }))
      .catch(() => { if (!cancelled) setThreadError(key); });

    return () => {
      cancelled = true;
    };
  }, [markChatGone, refreshTick, selectedGroup, updateThread, user?.id]);

  useEffect(() => {
    if (!selectedGroup || !user?.id) return undefined;
    const key = `${user.id}:${selectedGroup}`;
    const { id } = parseGroupRef(selectedGroup);
    const unsubscribe = subscribeToGroup(
      selectedGroup,
      (row) => {
        if (!row?.id) return;
        updateThread(key, (list) => receiveMessage(list, row));
        if (row.sender_id !== user.id) showTyping(false);
      },
      (row) => {
        if (!row?.id) return;
        updateThread(key, (list) => list.map((m) => (m.id === row.id ? { ...m, ...row } : m)));
      }
    );
    const typingUnsub = subscribeTeamTyping(id, user.id, () => showTyping(true));

    return () => {
      unsubscribe();
      typingUnsub();
      showTyping(false);
    };
  }, [selectedGroup, showTyping, updateThread, user?.id]);

  // Skriver nogen i en kamp, en turnering eller et hold, rykker den samtale øverst med det samme.
  useLiveRefetch({
    name: `chat-grupper-${user?.id}`,
    enabled: Boolean(user?.id),
    delayMs: 250,
    tables: [
      { table: 'notifications', filter: `user_id=eq.${user?.id}` },
      { table: 'match_messages', event: 'INSERT' },
      { table: 'americano_messages', event: 'INSERT' },
      { table: 'league_team_messages', event: 'INSERT' },
    ],
    onChange: () => void refreshGroups(),
  });

  const showGroupMessage = useCallback((message, target) => {
    setGroups((prev) => [
      { ...target, ...prev.find((g) => g.ref === target.ref), lastMessage: message, unread: 0 },
      ...prev.filter((g) => g.ref !== target.ref),
    ]);
  }, []);

  /** Send en besked, der allerede står i samtalen. Én ad gangen, så rækkefølgen holder. */
  const deliver = (key, target, pending) => {
    const run = async () => {
      const upsert = target.group
        ? (msg) => showGroupMessage(msg, target.group)
        : upsertConversationFromMessage;
      try {
        const real = target.group
          ? await sendGroupMessage(target.group.ref, pending, target.group)
          : await sendMessage(user.id, target.otherId, pending.content, {
            messageType: pending.message_type,
            payload: pending.payload,
          });
        if (!real) throw new Error('Beskeden blev ikke gemt');
        updateThread(key, (list) => receiveMessage(list, real, pending.id));
        upsert(real);
        return true;
      } catch (e) {
        updateThread(key, (list) => markUnsent(list, pending.id, 'failed'));
        upsert({ ...pending, sendState: 'failed' });
        if (String(e?.message || '').toLowerCase().includes('bloker')) {
          void refreshBlockState();
          showToast?.('Du kan ikke sende beskeder til denne bruger.');
        }
        return false;
      }
    };
    const sent = sendQueueRef.current.then(run);
    sendQueueRef.current = sent;
    return sent;
  };

  const send = ({ content = '', messageType = CHAT_MESSAGE_TYPES.TEXT, payload = null }) => {
    if (!threadKey || !user?.id) return Promise.resolve(false);
    const text = (selectedGroup ? cleanGroupText(selectedGroup, content) : sanitizeText(content).trim())
      || messagePreview({ message_type: messageType, payload });
    if (!text) return Promise.resolve(false);
    const pending = createPendingMessage({
      senderId: user.id,
      content: text,
      messageType,
      payload,
      ...(selectedGroup
        ? { group: selectedGroup, sender_name: user.full_name || user.name || 'Spiller', sender_avatar: user.avatar || null }
        : { receiver_id: selectedId }),
    });
    const target = selectedGroup ? { group } : { otherId: selectedId };
    updateThread(threadKey, (list) => [...list, pending]);
    if (selectedGroup) showGroupMessage(pending, group);
    else upsertConversationFromMessage(pending);
    return deliver(threadKey, target, pending);
  };

  const handleRetry = ({ id }) => {
    const pending = messages.find((m) => m.id === id);
    if (!pending) return;
    updateThread(threadKey, (list) => markUnsent(list, id, 'sending'));
    void deliver(
      threadKey,
      pending.group ? { group } : { otherId: pending.receiver_id },
      pending,
    );
  };

  const handleDiscard = ({ id }) => {
    const rest = removeMessage(messages, id);
    updateThread(threadKey, (list) => removeMessage(list, id));
    if (selectedGroup) {
      void refreshGroups();
    } else if (rest.length > 0) {
      upsertConversationFromMessage(rest[rest.length - 1], { incomingRead: true });
    } else {
      setConversations((prev) => prev.filter((c) => c.otherId !== selectedId));
    }
  };

  const handleInputChange = useCallback((next) => {
    setInputText(next);
    if (!next.trim()) return;
    if (selectedGroup && user?.id) {
      broadcastTeamTyping(parseGroupRef(selectedGroup).id, user.id);
    } else if (selectedId && user?.id) {
      broadcastDmTyping(user.id, selectedId);
    }
  }, [selectedGroup, selectedId, setInputText, user?.id]);

  const handleAcceptTime = ({ payload }) => {
    if (payload) void send({ content: timeAcceptText(payload) });
  };

  const handleReact = useCallback(async (message, emoji) => {
    const before = message.reaction || '';
    const nextReaction = before === emoji ? '' : emoji;
    const show = (reaction) => updateThread(threadKey, (list) => list.map((m) => (m.id === message.id ? { ...m, reaction } : m)));
    show(nextReaction);
    try {
      if (selectedGroup) await setLeagueTeamMessageReaction(message.id, nextReaction);
      else await setDmMessageReaction(message.id, nextReaction);
    } catch {
      show(before);
      showToast?.('Kunne ikke gemme reaktion.');
    }
  }, [selectedGroup, showToast, threadKey, updateThread]);

  const handleJoinInvite = useCallback(async (invite) => {
    if (!invite?.match_id || !user?.id || joiningInviteId) return;
    setJoiningInviteId(invite.match_id);
    try {
      const result = await joinMatchFromChatInvite({
        matchId: invite.match_id,
        userId: user.id,
        userName: user.full_name || user.name || 'Spiller',
        userEmail: user.email,
        userAvatar: user.avatar,
        confirmLevel: (match) => {
          const question = matchLevelWarning(match, user.level, match.match_type === 'closed' ? 'Bed om plads' : 'Tilmeld mig');
          return !question || ask(question);
        },
      });
      if (result?.cancelled) return;
      if (result?.alreadyJoined) showToast?.('Du er allerede tilmeldt kampen.');
      else if (result?.alreadyRequested) showToast?.('Du har allerede bedt om en plads i kampen.');
      else if (result?.requested) showToast?.('Du har bedt om en plads. Du får besked, når opretteren har svaret.', 'success');
      else showToast?.('Du er tilmeldt kampen!');
    } catch (e) {
      showToast?.(mapUserFacingError(e, 'Kunne ikke tilmelde kampen.'));
    } finally {
      setJoiningInviteId(null);
    }
  }, [ask, joiningInviteId, showToast, user]);

  const openMatchPicker = async () => {
    setActionSheet('match');
    setPickerLoading(true);
    try {
      const rows = await fetchInvitableMatches(user.id);
      setInvitableMatches(rows);
    } catch {
      showToast?.('Kunne ikke hente dine kampe.');
      setActionSheet(null);
    } finally {
      setPickerLoading(false);
    }
  };

  const openVenuePicker = async () => {
    setActionSheet('venue');
    setPickerLoading(true);
    try {
      const rows = await fetchShareableCourts();
      setShareableCourts(rows);
    } catch {
      showToast?.('Kunne ikke hente baner.');
      setActionSheet(null);
    } finally {
      setPickerLoading(false);
    }
  };

  const openTimePicker = () => {
    setTimeDraft({
      date: copenhagenTodayYmd(new Date(Date.now() + 24 * 60 * 60 * 1000)),
      time: '18:00',
    });
    setActionSheet('time');
  };

  const handlePickMatch = async (match) => {
    setActionSheet(null);
    try {
      const payload = await buildInvitePayloadForMatch(match);
      await send({ messageType: CHAT_MESSAGE_TYPES.MATCH_INVITE, payload });
    } catch {
      showToast?.('Kunne ikke sende invitation.');
    }
  };

  const handlePickCourt = (court) => {
    setActionSheet(null);
    void send({ messageType: CHAT_MESSAGE_TYPES.VENUE_SHARE, payload: buildVenueSharePayload(court) });
  };

  const handlePickTime = () => {
    if (!timeDraft.date) {
      showToast?.('Vælg en dato.');
      return;
    }
    setActionSheet(null);
    void send({
      messageType: CHAT_MESSAGE_TYPES.TIME_SUGGESTION,
      payload: buildTimeSuggestionPayload(timeDraft.date, timeDraft.time),
    });
  };

  const handleSend = () => {
    const text = inputText.trim();
    if (!text || !threadKey) return;
    setInputText('');
    void send({ content: text });
    // Tastaturet bliver fremme, så man kan skrive videre (inde i trykket, ellers siger iPhone nej).
    inputRef.current?.focus({ preventScroll: true });
  };

  const handleKeyDown = (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent?.isComposing) return;
    e.preventDefault();
    handleSend();
  };

  const closeCompose = () => {
    setComposeOpen(false);
    setComposeQuery('');
    setComposeResults([]);
  };

  const openConversation = (otherId) => {
    setSlide(true);
    setSelectedId(otherId);
    setSelectedGroup(null);
    // Samtalen er et skridt i historikken (uden ny adresse), saa telefonens tilbage lukker
    // samtalen og viser indbakken i stedet for at springe til den forrige fane.
    navigate('/dashboard/beskeder', { replace: Boolean(location.state?.pmThread), state: { pmThread: `dm:${otherId}` } });
    ensureProfile(otherId);
    closeCompose();
  };

  const openGroupConversation = (ref) => {
    setSlide(true);
    setSelectedGroup(ref);
    setSelectedId(null);
    navigate(groupChatPath(ref), { replace: Boolean(location.state?.pmThread), state: { pmThread: ref } });
    closeCompose();
  };

  const closeThread = () => {
    if (leaving) return;
    const finishClose = () => {
      setSlide(false);
      setLeaving(false);
      setSelectedId(null);
      setSelectedGroup(null);
      // Aabnet herfra: gaa et skridt tilbage (samme som telefonens tilbage). Ellers (direkte link) erstat.
      if (location.state?.pmThread) navigate(-1);
      else navigate('/dashboard/beskeder', { replace: true });
    };
    if (!isMobileView) {
      finishClose();
      return;
    }
    // Tastaturet lukker, mens samtalen glider ud.
    blurActiveMobileChatFocus();
    setLeaving(true);
    leaveTimerRef.current = window.setTimeout(finishClose, LEAVE_MS);
  };

  // Adressen bestemmer, hvilken samtale der er åben: telefonens tilbage lukker den, og et link
  // til en anden samtale (fx fra en notifikation), mens man står på Beskeder, åbner den.
  useEffect(() => {
    const next = threadFromLocation(location);
    if (next.dm === selectedId && next.group === selectedGroup) return;
    clearTimeout(leaveTimerRef.current);
    setSlide(false);
    setLeaving(false);
    setActionSheet(null);
    setSelectedId(next.dm);
    setSelectedGroup(next.group);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- kun naar historikken skifter
  }, [location.key]);

  const threadOpen = Boolean(threadKey);
  const mobileChatActive = threadOpen && isMobileView;

  // Debounced søgning efter brugere til ny besked
  useEffect(() => {
    if (!composeOpen) {
      setComposeSearching(false);
      return;
    }
    const q = composeQuery.trim();
    if (!q || q.length < 2) {
      setComposeSearching(false);
      setComposeResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      const requestId = ++composeSearchSeqRef.current;
      setComposeSearching(true);
      try {
        const orFilter = buildProfileNameSearchOrFilter(q);
        if (!orFilter) {
          if (requestId === composeSearchSeqRef.current) setComposeResults([]);
          return;
        }
        const { data } = await supabase
          .from('profiles')
          .select('id, full_name, name, avatar, level, city, area')
          .or(orFilter)
          .neq('id', user.id)
          .order('full_name', { ascending: true })
          .limit(25);
        if (requestId === composeSearchSeqRef.current) {
          const rows = (data || []).filter((p) => !dmHiddenIds.has(String(p.id)));
          setComposeResults(rows);
        }
      } finally {
        if (requestId === composeSearchSeqRef.current) {
          setComposeSearching(false);
        }
      }
    }, 280);
    return () => {
      clearTimeout(timer);
      composeSearchSeqRef.current += 1;
    };
  }, [composeQuery, composeOpen, user.id, dmHiddenIds]);

  // Fokusér søgefeltet når compose åbner
  useEffect(() => {
    if (composeOpen) setTimeout(() => composeRef.current?.focus(), 50);
  }, [composeOpen]);

  // Husk listen, som den står nu, til næste gang man åbner Beskeder.
  useEffect(() => {
    const cached = CONVO_CACHE_BY_USER.get(String(user?.id));
    if (!cached?.ok) return;
    CONVO_CACHE_BY_USER.set(String(user.id), { ...cached, conversations, groups, profiles });
  }, [conversations, groups, profiles, user?.id]);

  const getName = (id) => {
    const p = profiles[id] || getCachedChatPartner(id);
    return p?.full_name || p?.name || 'Spiller';
  };

  const onlineIds = useOnlineIds();

  const inboxItems = useMemo(() => {
    const dmItems = conversations.map((convo) => {
      const p = profiles[convo.otherId];
      const isFromMe = convo.lastMessage.sender_id === user.id;
      const previewText = messagePreview(convo.lastMessage);
      return {
        key: `dm:${convo.otherId}`,
        kind: 'dm',
        id: convo.otherId,
        title: p?.full_name || p?.name || 'Spiller',
        avatarUrl: p?.avatar || null,
        preview: `${convo.lastMessage.sendState === 'failed' ? 'Ikke sendt: ' : isFromMe ? 'Dig: ' : ''}${previewText}`,
        time: convo.lastMessage.created_at,
        unread: convo.unread,
        online: onlineIds.has(String(convo.otherId)),
      };
    });

    const groupItems = groups.map((chat) => {
      const text = describeGroup(chat);
      return {
        key: chat.ref,
        kind: 'group',
        id: chat.ref,
        title: text.title,
        // En kamp har ikke forbogstaver som en person; uden navn vises ketsjeren.
        avatarName: text.to ? '' : text.title,
        search: text.sub,
        tag: text.tag,
        preview: groupPreview(chat.lastMessage, user.id),
        time: chat.lastMessage?.created_at,
        unread: chat.unread,
      };
    });

    return [...dmItems, ...groupItems].sort(
      (a, b) => new Date(b.time || 0).getTime() - new Date(a.time || 0).getTime()
    );
  }, [conversations, groups, profiles, user.id, onlineIds]);

  // ── Beskedtråd (DM, liga-hold, kamp eller turnering) ───────────────────────────────────────
  const renderThread = () => {
    const groupText = group ? describeGroup(group) : null;
    const richThread = !selectedGroup || groupIsRich(selectedGroup);
    const otherProfile = !groupText ? (profiles[selectedId] || getCachedChatPartner(selectedId)) : null;
    const chatIsGone = goneChats.has(String(selectedGroup || selectedId));
    const chatIsBlocked = !groupText && dmHiddenIds.has(String(selectedId));
    const iBlockedThem = !groupText && blockedByMeIds.has(String(selectedId));
    const partnerOnline = !groupText && onlineIds.has(String(selectedId));
    const threadTitle = groupText ? groupText.title : chatIsGone ? 'Slettet spiller' : getName(selectedId);
    const partnerLevelTag = !groupText && otherProfile
      ? (levelAndEloLabel({ level: otherProfile.level, elo: otherProfile.elo_rating, games: otherProfile.games_played }) || null)
      : null;

    const threadSubtitle = chatIsGone
      ? ''
      : groupText
      ? groupText.sub
      : onlineStatusLabel(partnerOnline, otherProfile?.last_active_at, partnerLevelTag || '');

    const threadHeader = (
      <ChatThreadHeader
        title={threadTitle}
        subtitle={threadSubtitle}
        avatarName={threadTitle}
        showAvatar={!groupText?.to}
        avatarUrl={otherProfile?.avatar || null}
        online={partnerOnline}
        onBack={closeThread}
        levelTag={threadSubtitle === partnerLevelTag ? null : partnerLevelTag}
        actionsSlot={chatIsGone ? null : groupText ? (groupText.to ? (
          <button
            type="button"
            className="pm-chat-v2-thread-link"
            onClick={() => navigate(groupText.to, { state: { backTo: groupChatPath(selectedGroup) } })}
          >
            {groupText.toLabel}
          </button>
        ) : null) : (
          <BeskedChatActions
            otherUserId={selectedId}
            otherName={getName(selectedId)}
            iBlockedThem={iBlockedThem}
            round
            onBlocked={async () => {
              await refreshBlockState();
              closeThread();
              void loadConversations({ force: true });
            }}
            onUnblocked={async () => {
              await refreshBlockState();
              void loadConversations({ force: true });
            }}
          />
        )}
      />
    );

    const threadMessages = (
      <>
        {chatIsBlocked && (
          <div className="pm-chat-v2-blocked">
            {iBlockedThem
              ? `Du har blokeret ${getName(selectedId)}. Fjern blokeringen via ⋮ for at skrive igen.`
              : `Du kan ikke sende beskeder til ${getName(selectedId)} i denne samtale.`}
          </div>
        )}

        <ChatMessageList
          key={threadKey}
          userId={user.id}
          messages={visibleMessages}
          loading={!threadLoaded && !threadFailed}
          error={threadFailed ? (
            <>
              Beskederne kunne ikke hentes. Tjek din forbindelse.
              <button type="button" className="pm-chat-v2-rich-btn" onClick={() => setRefreshTick((n) => n + 1)}>Prøv igen</button>
            </>
          ) : null}
          emptyText={
            chatIsGone
              ? (groupText ? groupText.gone : 'Spilleren er ikke på PadelMakker længere.')
              : groupText
              ? groupText.empty
              : chatIsBlocked ? 'Ingen beskeder' : (
                <>
                  {`Start samtalen med ${getName(selectedId)}`}
                  <span className="pm-chat-starters">
                    {chatStarters(otherProfile || profiles[selectedId]).map((text) => (
                      <button key={text} type="button" onClick={() => handleInputChange(text)}>{text}</button>
                    ))}
                  </span>
                </>
              )
          }
          groupMode
          showSenderNames={Boolean(groupText)}
          profilesById={
            groupText
              ? null
              : {
                  ...profiles,
                  ...(otherProfile?.id ? { [otherProfile.id]: otherProfile } : {}),
                  ...(selectedId && otherProfile ? { [selectedId]: otherProfile } : {}),
                }
          }
          selfProfile={user}
          typingVisible={otherTyping}
          onReact={richThread ? handleReact : undefined}
          onRetry={handleRetry}
          onDiscard={handleDiscard}
          onJoinInvite={handleJoinInvite}
          joiningInviteId={joiningInviteId}
          onOpenInviteMatch={(invite) => {
            if (!invite?.match_id) return;
            // backTo: tilbage-knappen på kampdetaljer skal lande i denne tråd igen.
            const backTo = selectedGroup
              ? groupChatPath(selectedGroup)
              : selectedId
                ? `/dashboard/beskeder?med=${selectedId}`
                : '/dashboard/beskeder';
            navigate(buildKampe2v2DetailPath(invite.match_id), { state: { backTo } });
          }}
          onAcceptTime={handleAcceptTime}
          loadOlderSlot={hiddenMessageCount > 0 ? (
            <div className="pm-besked-load-older">
              <button
                type="button"
                className="pm-ui-btn-chip"
                onClick={() => setOlder({ key: threadKey, hidden: Math.max(0, hiddenMessageCount - CHAT_WINDOW_SIZE) })}
              >
                Vis tidligere beskeder
              </button>
            </div>
          ) : null}
        />
      </>
    );

    const threadFooter = (
      <ChatInputBar
        inputRef={inputRef}
        value={inputText}
        onChange={handleInputChange}
        onSend={handleSend}
        onKeyDown={handleKeyDown}
        onBlur={mobileChatActive ? () => nudgeMobileChatViewportAfterKeyboard() : undefined}
        enableQuickActions={richThread && !chatIsBlocked && !chatIsGone}
        onInviteMatch={() => void openMatchPicker()}
        onShareVenue={() => void openVenuePicker()}
        onSuggestTime={openTimePicker}
        placeholder={
          chatIsGone
            ? 'Du kan ikke skrive her længere'
            : groupText
            ? groupText.placeholder
            : (chatIsBlocked ? 'Beskeder er blokeret' : 'Besked…')
        }
        disabled={chatIsBlocked || chatIsGone}
      />
    );

    const threadSheets = (
      <>
        <BottomSheet
          open={actionSheet === 'match'}
          title="Invitér til kamp"
          onClose={() => setActionSheet(null)}
        >
          {pickerLoading ? (
            <div className="pm-chat-v2-action-sheet-status">Henter kampe…</div>
          ) : invitableMatches.length === 0 ? (
            <div className="pm-chat-v2-action-sheet-status">
              Du har ingen kommende åbne kampe at dele. Kampe med passeret dato vises ikke — opret en ny under Kampe.
            </div>
          ) : (
            invitableMatches.map((match) => (
              <button
                key={match.id}
                type="button"
                className="pm-chat-v2-action-sheet-row"
                onClick={() => void handlePickMatch(match)}
              >
                <span className="pm-chat-v2-action-sheet-row-title">{formatMatchInviteTitle(match)}</span>
                <span className="pm-chat-v2-action-sheet-row-sub">{match.court_name || 'Bane ikke angivet'}</span>
              </button>
            ))
          )}
        </BottomSheet>

        <BottomSheet
          open={actionSheet === 'venue'}
          title="Del bane"
          onClose={() => setActionSheet(null)}
        >
          {pickerLoading ? (
            <div className="pm-chat-v2-action-sheet-status">Henter baner…</div>
          ) : shareableCourts.length === 0 ? (
            <div className="pm-chat-v2-action-sheet-status">Ingen baner fundet.</div>
          ) : (
            shareableCourts.map((court) => (
              <button
                key={court.id}
                type="button"
                className="pm-chat-v2-action-sheet-row"
                onClick={() => handlePickCourt(court)}
              >
                <span className="pm-chat-v2-action-sheet-row-title">{court.name}</span>
                {court.city ? <span className="pm-chat-v2-action-sheet-row-sub">{court.city}</span> : null}
              </button>
            ))
          )}
        </BottomSheet>

        <BottomSheet
          open={actionSheet === 'time'}
          title="Foreslå tid"
          onClose={() => setActionSheet(null)}
        >
          <div className="pm-chat-v2-time-picker">
            <label>
              Dato
              <DateInputField
                value={timeDraft.date}
                onChange={(e) => setTimeDraft((prev) => ({ ...prev, date: e.target.value }))}
                className="pm-chat-v2-time-picker-field"
                inputStyle={{ marginBottom: 0 }}
                aria-label="Dato"
              />
            </label>
            <label>
              Tid
              <DateInputField
                type="time"
                value={timeDraft.time}
                onChange={(e) => setTimeDraft((prev) => ({ ...prev, time: e.target.value }))}
                className="pm-chat-v2-time-picker-field"
                inputStyle={{ marginBottom: 0 }}
                aria-label="Tid"
              />
            </label>
            <button type="button" className="pm-chat-v2-time-picker-send" onClick={handlePickTime}>
              Send forslag
            </button>
          </div>
        </BottomSheet>
      </>
    );

    if (mobileChatActive) {
      return (
        <>
          <MobileChatOverlay header={threadHeader} footer={threadFooter} onClose={closeThread} slide={slide} leaving={leaving}>
            <div className="pm-chat-v2-thread pm-chat-v2-thread--mobile">
              {threadMessages}
            </div>
          </MobileChatOverlay>
          {threadSheets}
        </>
      );
    }

    return (
      <div className="pm-chat-v2-thread">
        {threadHeader}
        {threadMessages}
        {threadFooter}
        {threadSheets}
      </div>
    );
  };

  // På computer fylder samtalen siden. På telefonen lægger den sig oven på indbakken, så listen
  // står klar nedenunder, når man går tilbage (før blev den bygget forfra: et blink).
  if (threadOpen && !isMobileView) return renderThread();

  // ── Samtaleliste ──────────────────────────────────────────────────────────
  return (
    <div className="pm-besked-page">
      <ScreenHeader
        title="Beskeder"
        back="mobile"
        showMessages={false}
        actions={(
          <ChatComposeButton
            composeOpen={composeOpen}
            onToggleCompose={() => {
              // Søgefeltet skjules under "Ny besked"; en gammel søgning må ikke
              // blive ved med at filtrere listen usynligt.
              if (!composeOpen) setInboxSearch('');
              setComposeOpen((o) => !o);
            }}
          />
        )}
      />
      <ChatInbox
        items={inboxItems}
        loading={loadingConvos}
        failed={convoLoadError}
        onRetry={() => { setLoadingConvos(true); void loadConversations({ force: true }); }}
        searchQuery={inboxSearch}
        onSearchChange={setInboxSearch}
        composeOpen={composeOpen}
        onOpenItem={(item) => {
          if (item.kind === 'group') openGroupConversation(item.id);
          else openConversation(item.id);
        }}
        onPrepareItem={(item) => {
          if (item.kind === 'dm') void prefetchDmThread(user.id, item.id, { maxAgeMs: THREAD_FRESH_MS }).catch(() => {});
        }}
        composeSlot={(
          <div className="pm-ui-card pm-besked-compose">
            <div className="pm-besked-compose-search">
              <Search size={15} color={theme.textLight} style={{ flexShrink: 0 }} />
              <input
                ref={composeRef}
                value={composeQuery}
                onChange={(e) => setComposeQuery(e.target.value)}
                placeholder="Søg efter spiller..."
              />
              {composeQuery ? (
                <button
                  type="button"
                  className="pm-besked-compose-search-clear"
                  onClick={() => { setComposeQuery(''); setComposeResults([]); }}
                >
                  <X size={14} />
                </button>
              ) : null}
            </div>
            {composeSearching && <div className="pm-besked-compose-hint">Søger…</div>}
            {!composeSearching && composeQuery && composeResults.length === 0 && (
              <div className="pm-besked-compose-hint">
                Ingen spillere fundet.
                {setTab ? (
                  <>
                    {' '}
                    <button
                      type="button"
                      onClick={() => setTab('makkere')}
                      style={{ background: 'none', border: 'none', padding: 0, color: theme.accent, fontWeight: 700, cursor: 'pointer', font: 'inherit' }}
                    >
                      Gå til Find makker
                    </button>
                  </>
                ) : null}
              </div>
            )}
            {!composeSearching && !composeQuery && (
              <div className="pm-besked-compose-hint">Skriv et navn for at søge.</div>
            )}
            {composeResults.map((p) => (
              <div
                key={p.id}
                role="button"
                tabIndex={0}
                className="pm-besked-compose-row"
                onClick={() => openConversation(p.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openConversation(p.id);
                  }
                }}
              >
                <AvatarCircle avatar={p.avatar} name={p.full_name || p.name} size={38} emojiSize="18px" style={{ background: theme.surfaceMuted, border: `1px solid ${theme.border}`, flexShrink: 0 }} />
                <span className="pm-besked-compose-row-text">
                  <span className="pm-besked-compose-row-name">{p.full_name || p.name || 'Spiller'}</span>
                  {playerPlaceLine(p) ? <span className="pm-besked-compose-row-info">{playerPlaceLine(p)}</span> : null}
                </span>
              </div>
            ))}
          </div>
        )}
        emptySlot={(
          <EmptyState
            title="Ingen samtaler endnu"
            copy="Find en spiller på dit niveau, og spørg, om I skal spille."
            primary={setTab ? { label: 'Find makker', onClick: () => setTab('makkere') } : null}
          />
        )}
      />
      {inboxItems.length > 0 ? <PushNudge userId={user?.id} title="Få besked, når du får svar" /> : null}
      {mobileChatActive ? renderThread() : null}
    </div>
  );
}

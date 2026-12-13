import { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import {
  ChevronLeft, Send, Smile, ArrowDown, Paperclip, Image, Video, FileText,
  MapPin, Check, CheckCheck, X, Trash2, Undo2, Loader2, Mic, Square,
  Pencil, Star, Pin, Search, Play, Pause, Reply, Camera, Images, RefreshCw,
  Phone, Video as VideoIcon,
} from 'lucide-react';
import Avatar from '@/components/Avatar';
import EmptyState from '@/components/EmptyState';
import { useAuth } from '@/context/AuthContext';
import { useNav } from '@/context/NavContext';
import {
  getMessages, sendMessage, sendMessageWithOptions, markMessagesRead, markMessagesDelivered, getProfile,
  uploadChatMedia, sendMediaMessage, sendLocationMessage, getMediaUrl, downloadMedia,
  sendBatchMedia, deleteChatForMe,
  deleteMessageForMe, unsendMessage, removeMediaObject,
  editMessage, toggleStar, togglePin, setReaction,
} from '@/lib/api';
import type { BatchItemState } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { useCall } from '@/context/CallContext';
import { formatChatTime, formatLastSeen } from '@/lib/utils';
import type { Message, Profile } from '@/types';

const EMOJIS = ['😀','😂','😍','🥰','😎','🤔','😢','😭','😡','👍','👎','❤️','🔥','✨','🎉','👏','🤝','👋','💯','🤣','😅','🥳','😴','🤯','🙏','💪','⭐','🌟','💙','💜'];
const REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

type AttachmentKind = 'camera' | 'gallery' | 'image' | 'video' | 'file';

export default function ChatScreen({ friendId }: { friendId: string }) {
  const { user } = useAuth();
  const { goBack } = useNav();
  const { startCall } = useCall();
  const [messages, setMessages] = useState<Message[]>([]);
  const [friend, setFriend] = useState<Profile | null>(null);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [showEmojis, setShowEmojis] = useState(false);
  const [showAttach, setShowAttach] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  // Batch upload progress card
  const [batchFiles, setBatchFiles] = useState<File[]>([]);
  const [batchItems, setBatchItems] = useState<BatchItemState[] | null>(null);
  const [showDeleteChat, setShowDeleteChat] = useState(false);
  const [actionMsg, setActionMsg] = useState<Message | null>(null);
  const [reactMsg, setReactMsg] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const [mediaUrls, setMediaUrls] = useState<Record<string, string>>({});
  // Voice recording
  const [recording, setRecording] = useState(false);
  const [recordingSecs, setRecordingSecs] = useState(0);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Swipe-right-to-reply (WhatsApp style): bubble follows the finger and a
  // reply icon fades in; release past the threshold to set the reply target
  const swipeStart = useRef<{ x: number; y: number; id: string } | null>(null);
  const [swipedId, setSwipedId] = useState<string | null>(null);
  const [swipeDx, setSwipeDx] = useState(0);

  // Drafts survive leaving and re-entering the chat (per friend, per browser)
  const draftKey = `zchat-draft-${friendId}`;
  const searchKey = `zchat-search-open`;

  const scrollToBottom = useCallback((smooth = true) => {
    bottomRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
  }, []);

  const loadData = useCallback(async () => {
    if (!user) return;
    const [msgs, profile] = await Promise.all([getMessages(friendId, user.id), getProfile(friendId)]);
    setMessages(msgs); setFriend(profile); setLoading(false);
    setInput(sessionStorage.getItem(draftKey) ?? '');
    setTimeout(() => scrollToBottom(false), 100);
    await markMessagesRead(friendId);
  }, [user, friendId, scrollToBottom, draftKey]);

  useEffect(() => { loadData(); }, [loadData]);

  // Restore chat search state while navigating back and forth
  useEffect(() => {
    if (sessionStorage.getItem(searchKey) === '1') setShowSearch(true);
    return () => sessionStorage.removeItem(searchKey);
  }, [searchKey]);

  // Resolve signed URLs for media messages (private bucket)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (const m of messages) {
        if (!m.media_path || mediaUrls[m.id] || m.media_type === 'location') continue;
        const url = await getMediaUrl(m.media_path);
        if (!cancelled && url) setMediaUrls(prev => ({ ...prev, [m.id]: url }));
      }
    })();
    return () => { cancelled = true; };
  }, [messages]); // eslint-disable-line react-hooks/exhaustive-deps

  // Real-time: new messages + receipt updates (delivered/seen/unsend arrive as UPDATEs)
  useEffect(() => {
    if (!user) return;
    const filter = `or(and(sender_id.eq.${friendId},receiver_id.eq.${user.id}),and(sender_id.eq.${user.id},receiver_id.eq.${friendId}))`;
    const channel = supabase.channel(`chat-${friendId}-${user.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter },
        (payload) => {
          const newMsg = payload.new as Message;
          setMessages(prev => prev.some(m => m.id === newMsg.id) ? prev : [...prev, newMsg]);
          if (newMsg.sender_id === friendId) markMessagesRead(friendId);
          setTimeout(() => scrollToBottom(), 100);
        })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter },
        (payload) => {
          const updated = payload.new as Message;
          const hiddenFromMe = updated.deleted_at !== null || (updated.deleted_for ?? []).includes(user.id);
          setMessages(prev => hiddenFromMe
            ? prev.filter(m => m.id !== updated.id)
            : prev.map(m => (m.id === updated.id ? updated : m))
          );
        })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user, friendId, scrollToBottom]);

  // Mark friend's messages delivered as soon as they arrive while chat is open
  useEffect(() => {
    if (!user) return;
    const t = setInterval(() => markMessagesDelivered(friendId), 4000);
    return () => clearInterval(t);
  }, [user, friendId]);

  // Real-time subscription for friend presence
  useEffect(() => {
    const channel = supabase.channel(`presence-${friendId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${friendId}` },
        (payload) => setFriend(payload.new as Profile))
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [friendId]);

  const handleSend = async () => {
    if (!user || !input.trim() || sending) return;
    const content = input.trim();
    setInput(''); sessionStorage.removeItem(draftKey);
    setSending(true);
    if (editingMsg) {
      const { error: err } = await editMessage(editingMsg.id, content);
      setEditingMsg(null);
      setSending(false);
      if (err) setError('Could not update the message.');
      return;
    }
    const { error: err } = await sendMessageWithOptions(user.id, friendId, {
      content, replyToId: replyTo?.id ?? null,
    });
    setReplyTo(null);
    setSending(false);
    if (err) setError('Could not send the message.');
  };

  const handleFilePicked = (kind: AttachmentKind) => {
    setShowAttach(false);
    const ref = kind === 'image' ? imageInputRef
      : kind === 'video' ? videoInputRef
      : kind === 'camera' ? cameraInputRef
      : kind === 'gallery' ? galleryInputRef
      : fileInputRef;
    ref.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (picked.length === 0) return;
    setSelectedFiles(prev => [...prev, ...picked].slice(0, 100));
  };

  const runBatch = useCallback(async (senderId: string, files: File[], indexes?: number[]) => {
    const update = (i: number, s: BatchItemState) => {
      const target = indexes ? indexes[i] : i;
      setBatchItems(prev => prev ? prev.map((it, j) => (j === target ? { ...s } : it)) : prev);
    };
    await sendBatchMedia(senderId, friendId, files, update);
  }, [friendId]);

  const handleConfirmSendMedia = () => {
    if (!user || selectedFiles.length === 0) return;
    setBatchFiles(selectedFiles);
    setBatchItems(selectedFiles.map(() => ({ status: 'queued' as const, progress: 0 })));
    setSelectedFiles([]);
    void runBatch(user.id, selectedFiles);
  };

  const handleRetryFailed = () => {
    if (!user || !batchItems) return;
    const failedIdx = batchItems.map((s, i) => (s.status === 'failed' ? i : -1)).filter(i => i >= 0);
    if (failedIdx.length === 0) return;
    setBatchItems(prev => prev ? prev.map((it, i) => (failedIdx.includes(i) ? { status: 'queued', progress: 0 } : it)) : prev);
    void runBatch(user.id, failedIdx.map(i => batchFiles[i]), failedIdx);
  };

  const batchDone = !!batchItems && batchItems.every(s => s.status === 'sent' || s.status === 'failed');
  const batchFailedCount = batchItems?.filter(s => s.status === 'failed').length ?? 0;
  const batchSentCount = batchItems?.filter(s => s.status === 'sent').length ?? 0;
  const batchPercent = batchItems && batchItems.length > 0
    ? Math.round(batchItems.reduce((sum, s) => sum + (s.status === 'sent' ? 100 : s.progress), 0) / batchItems.length)
    : 0;

  // Auto-dismiss the progress card shortly after a fully successful batch
  useEffect(() => {
    if (batchDone && batchFailedCount === 0) {
      const t = setTimeout(() => { setBatchItems(null); setBatchFiles([]); }, 1500);
      return () => clearTimeout(t);
    }
  }, [batchDone, batchFailedCount]);

  const batchUrls = useMemo(() => batchFiles.map(f => URL.createObjectURL(f)), [batchFiles]);

  const handleDeleteChat = async () => {
    setShowDeleteChat(false);
    const { error: err } = await deleteChatForMe(friendId);
    if (err) { setError('Could not delete the chat.'); return; }
    goBack();
  };

  const handleSendLocation = () => {
    setShowAttach(false);
    if (!('geolocation' in navigator)) {
      setError('Location is not supported on this device.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        if (!user) return;
        setSending(true);
        const { error: err } = await sendLocationMessage(user.id, friendId, pos.coords.latitude, pos.coords.longitude);
        setSending(false);
        if (err) setError(err);
      },
      () => setError('Could not get your location. Check permission settings.'),
      { timeout: 10000 }
    );
  };

  // ============ VOICE MESSAGES ============
  const startRecording = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      rec.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        if (blob.size > 0 && user) {
          setSending(true);
          const file = new File([blob], `voice-${Date.now()}.webm`, { type: 'audio/webm' });
          const up = await uploadChatMedia(file, user.id, friendId);
          if (up.error || !up.path) {
            setError(up.error ?? 'Could not save the voice message.');
          } else {
            const { error: sendErr } = await sendMediaMessage(user.id, friendId, {
              path: up.path, mediaType: 'audio', fileName: 'Voice message',
            });
            if (sendErr) await removeMediaObject(up.path);
          }
          setSending(false);
        }
      };
      rec.start();
      mediaRecorderRef.current = rec;
      setRecording(true);
      setRecordingSecs(0);
      recordTimerRef.current = setInterval(() => setRecordingSecs(s => s + 1), 1000);
    } catch {
      setError('Microphone access is required to record voice messages.');
    }
  };

  const stopRecording = (send: boolean) => {
    if (recordTimerRef.current) { clearInterval(recordTimerRef.current); recordTimerRef.current = null; }
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    if (!send) {
      // Cancel: stop without using the recorded data
      rec.onstop = () => { rec.stream.getTracks().forEach(t => t.stop()); };
    }
    mediaRecorderRef.current = null;
    setRecording(false);
    rec.stop();
  };

  const playAudio = (msg: Message) => {
    if (!audioRef.current) audioRef.current = new Audio();
    const audio = audioRef.current;
    if (playingId === msg.id) {
      audio.pause();
      setPlayingId(null);
      return;
    }
    const url = mediaUrls[msg.id];
    if (!url) return;
    audio.src = url;
    audio.onended = () => setPlayingId(null);
    audio.play().then(() => setPlayingId(msg.id)).catch(() => setError('Could not play the voice message.'));
  };

  // Long-press opens the full action sheet; double-click on own text messages opens reaction bar
  const startPress = (msg: Message) => {
    pressTimer.current = setTimeout(() => {
      pressTimer.current = null;
      setError(null);
      setActionMsg(msg);
    }, 500);
  };
  const cancelPress = () => {
    if (pressTimer.current) { clearTimeout(pressTimer.current); pressTimer.current = null; }
  };

  // Swipe-right-to-reply: horizontal drag right on a bubble replies to it.
  // Left drags nudge slightly for tactile feedback but never trigger.
  const handleSwipeStart = (e: React.PointerEvent, msg: Message) => {
    swipeStart.current = { x: e.clientX, y: e.clientY, id: msg.id };
  };
  const handleSwipeMove = (e: React.PointerEvent) => {
    if (!swipeStart.current) return;
    const dx = e.clientX - swipeStart.current.x;
    const dy = e.clientY - swipeStart.current.y;
    if (Math.abs(dx) < Math.abs(dy) * 2) return; // vertical scroll wins
    if (dx > 0) {
      setSwipedId(swipeStart.current.id);
      setSwipeDx(Math.min(dx, 120));
    } else if (dx < -16) {
      setSwipedId(swipeStart.current.id);
      setSwipeDx(Math.max(dx * 0.2, -8));
    }
  };
  const handleSwipeEnd = () => {
    if (swipeStart.current && swipeDx >= 72) {
      const target = messages.find(m => m.id === swipeStart.current!.id);
      if (target) setReplyTo(target);
    }
    swipeStart.current = null;
    setSwipedId(null);
    setSwipeDx(0);
  };

  const handleDeleteForMe = async () => {
    if (!user || !actionMsg) return;
    const { error: err } = await deleteMessageForMe(actionMsg.id, user.id);
    setActionMsg(null);
    if (!err) setMessages(prev => prev.filter(m => m.id !== actionMsg.id));
    else setError('Could not delete message.');
  };

  const handleUnsend = async () => {
    if (!user || !actionMsg) return;
    const target = actionMsg;
    setActionMsg(null);
    const { error: err } = await unsendMessage(target.id);
    if (!err) {
      setMessages(prev => prev.filter(m => m.id !== target.id));
      if (target.media_path && target.media_type !== 'location') await removeMediaObject(target.media_path);
    } else {
      setError('Could not unsend message.');
    }
  };

  const handleToggleStar = async (msg: Message) => {
    const { error: err } = await toggleStar(msg.id);
    setActionMsg(null);
    if (err) setError('Could not star the message.');
  };

  const handleTogglePin = async (msg: Message) => {
    const { error: err } = await togglePin(msg.id);
    setActionMsg(null);
    if (err) setError('Could not pin the message.');
  };

  const handleStartEdit = (msg: Message) => {
    setEditingMsg(msg);
    setInput(msg.content);
    sessionStorage.setItem(draftKey, msg.content);
    setActionMsg(null);
  };

  const handleReact = async (msg: Message, emoji: string) => {
    const { error: err } = await setReaction(msg.id, emoji);
    setReactMsg(null);
    if (err) setError('Could not react to the message.');
  };

  const openMap = (path: string) => {
    window.open(`https://www.google.com/maps?q=${path}`, '_blank', 'noopener,noreferrer');
  };

  // What the quoted preview of a message says (text or media label)
  const replyPreviewText = (m: Message) => {
    if (m.media_type === 'image') return m.content || 'Photo';
    if (m.media_type === 'video') return m.content || 'Video';
    if (m.media_type === 'audio') return 'Voice message';
    if (m.media_type === 'file') return m.media_name || 'Document';
    if (m.media_type === 'location') return 'Shared location';
    return m.content;
  };

  // Quoted-block visual for replies: real photo/video thumbnails when available
  const ReplyQuote = ({ target }: { target: Message }) => {
    const thumb = target.media_type === 'image' || target.media_type === 'video'
      ? mediaUrls[target.id]
      : undefined;
    return (
      <div className="flex items-center gap-2 mb-1.5">
        {thumb && target.media_type === 'image' && (
          <img src={thumb} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0" />
        )}
        {thumb && target.media_type === 'video' && (
          <video src={thumb} muted className="w-10 h-10 rounded-lg object-cover shrink-0" />
        )}
        <div className={`min-w-0 border-l-2 pl-2 text-[11px] opacity-90 ${target.sender_id === user?.id ? 'border-white/60' : 'border-brand-400'}`}>
          <p className="font-semibold">{target.sender_id === user?.id ? 'You' : (friend?.username ?? 'Friend')}</p>
          <p className="truncate">{replyPreviewText(target)}</p>
        </div>
      </div>
    );
  };

  // WhatsApp-style ticks: one = sent, grey double = delivered, blue double = seen
  const Ticks = ({ msg }: { msg: Message }) => {
    if (msg.read_at) return <CheckCheck size={14} className="text-sky-300 shrink-0" />;
    if (msg.delivered_at) return <CheckCheck size={14} className="text-white/60 shrink-0" />;
    return <Check size={14} className="text-white/60 shrink-0" />;
  };

  // Aggregate reactions as emoji + count (own reaction first)
  const reactionSummary = (msg: Message) => {
    const entries = Object.entries(msg.reactions ?? {});
    if (entries.length === 0) return null;
    const counts = new Map<string, number>();
    for (const [, emoji] of entries) counts.set(emoji, (counts.get(emoji) ?? 0) + 1);
    const mine = msg.reactions[user?.id ?? ''];
    return [...counts.entries()]
      .sort((a, b) => (a[0] === mine ? -1 : b[0] === mine ? 1 : 0))
      .map(([emoji, n]) => (
        <span key={emoji} className={`flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] ${emoji === mine ? 'bg-brand-500/20' : 'bg-dark-700/70'}`}>
          {emoji}{n > 1 && <span className="text-dark-300">{n}</span>}
        </span>
      ));
  };

  const renderMedia = (msg: Message) => {
    if (msg.media_type === 'location') {
      return (
        <button onClick={() => openMap(msg.media_path ?? '')} className="flex items-center gap-2 underline underline-offset-2">
          <MapPin size={16} /> {msg.content || 'Shared location'}
        </button>
      );
    }
    if (msg.media_type === 'audio') {
      const playing = playingId === msg.id;
      return (
        <button onClick={() => playAudio(msg)} className="flex items-center gap-2.5 min-w-[140px]">
          <span className={`w-9 h-9 rounded-full flex items-center justify-center ${msg.sender_id === user?.id ? 'bg-white/20' : 'bg-brand-500/20 text-brand-400'} ${msg.sender_id === user?.id ? 'text-white' : ''}`}>
            {playing ? <Pause size={16} /> : <Play size={16} />}
          </span>
          <span className="flex items-end gap-0.5 flex-1 h-6" aria-hidden="true">
            {[8,14,10,18,12,20,9,15,11,17,7,13].map((h, i) => (
              <span key={i} style={{ height: h }} className="w-0.5 rounded-full bg-current opacity-50" />
            ))}
          </span>
        </button>
      );
    }
    if (msg.media_type === 'image' && mediaUrls[msg.id]) {
      return <img src={mediaUrls[msg.id]} alt={msg.content || 'Photo'} className="rounded-xl max-h-64 w-auto object-cover" />;
    }
    if (msg.media_type === 'video' && mediaUrls[msg.id]) {
      return <video src={mediaUrls[msg.id]} controls className="rounded-xl max-h-64 w-auto" />;
    }
    if (msg.media_type === 'file') {
      const isReady = !!mediaUrls[msg.id];
      return (
        <button
          onClick={() => {
            if (!msg.media_path) return;
            void downloadMedia(msg.media_path, msg.media_name || 'document').then(({ error: err }) => {
              if (err) setError(err);
            });
          }}
          className="flex items-center gap-2 underline underline-offset-2"
        >
          <FileText size={16} /> {msg.media_name || 'Document'}
          {!isReady && <span className="text-[10px] opacity-70">…</span>}
        </button>
      );
    }
    return null;
  };

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    setShowScrollBtn(el.scrollHeight - el.scrollTop - el.clientHeight > 100);
  };

  const online = friend?.status === 'online';
  const byId = new Map(messages.map(m => [m.id, m]));
  const pinned = messages.filter(m => (m.pinned_by ?? []).includes(user?.id ?? ''));
  const starredInChat = messages.filter(m => (m.starred_by ?? []).includes(user?.id ?? ''));
  const q = searchQuery.trim().toLowerCase();
  const visibleMessages = q
    ? messages.filter(m => m.content.toLowerCase().includes(q) || (m.media_name ?? '').toLowerCase().includes(q))
    : messages;

  if (loading) {
    return <div className="flex flex-col h-screen bg-dark-950 items-center justify-center"><div className="w-8 h-8 border-2 border-dark-700 border-t-brand-500 rounded-full animate-spin" /></div>;
  }

  return (
    <div className="flex flex-col h-screen bg-dark-950" onPointerDown={cancelPress}>
      <header className="glass-strong sticky top-0 z-20 border-b border-dark-700/50 safe-top">
        {showSearch ? (
          <div className="flex items-center gap-2 px-4 py-2.5">
            <button onClick={() => { setShowSearch(false); setSearchQuery(''); sessionStorage.removeItem(searchKey); }} className="text-dark-200"><X size={20} /></button>
            <input autoFocus value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder="Search in this chat..."
              className="flex-1 bg-dark-800 border border-dark-700 focus:border-brand-500 rounded-xl px-3 py-2 text-sm text-white placeholder-dark-500 outline-none" />
          </div>
        ) : (
          <div className="flex items-center gap-3 px-4 py-2.5">
            <button onClick={goBack} className="flex items-center justify-center w-9 h-9 -ml-1 rounded-full hover:bg-dark-800 active:scale-90 transition-all text-dark-200"><ChevronLeft size={22} /></button>
            <Avatar id={friend?.id ?? ''} name={friend?.username ?? ''} src={friend?.avatar_url} size="sm" showStatus online={online} />
            <div className="flex-1 min-w-0">
              <h1 className="text-base font-bold text-white truncate">{friend?.full_name || friend?.username}</h1>
              <p className={`text-xs truncate ${online ? 'text-emerald-400' : 'text-dark-400'}`}>{formatLastSeen(friend?.last_seen_at ?? null, friend?.status ?? null)}</p>
            </div>
            <button onClick={() => startCall(friendId, friend?.full_name || friend?.username || 'Friend', friend?.avatar_url ?? null, 'voice')} className="flex items-center justify-center w-9 h-9 rounded-full text-dark-300 hover:bg-dark-800 active:scale-90 transition-all" title="Voice call">
              <Phone size={18} />
            </button>
            <button onClick={() => startCall(friendId, friend?.full_name || friend?.username || 'Friend', friend?.avatar_url ?? null, 'video')} className="flex items-center justify-center w-9 h-9 rounded-full text-dark-300 hover:bg-dark-800 active:scale-90 transition-all" title="Video call">
              <VideoIcon size={19} />
            </button>
            <button onClick={() => { setShowSearch(true); sessionStorage.setItem(searchKey, '1'); }} className="flex items-center justify-center w-9 h-9 rounded-full text-dark-300 hover:bg-dark-800 active:scale-90 transition-all" title="Search in chat">
              <Search size={19} />
            </button>
          </div>
        )}
      </header>

      {/* Pinned + starred summary bar */}
      {(pinned.length > 0 || starredInChat.length > 0) && !showSearch && (
        <div className="flex items-center gap-3 px-4 py-2 bg-dark-900/80 border-b border-dark-800 text-xs overflow-x-auto no-scrollbar shrink-0">
          {pinned.length > 0 && (
            <span className="flex items-center gap-1.5 text-amber-300 whitespace-nowrap">
              <Pin size={12} /> {pinned.length} pinned
            </span>
          )}
          {starredInChat.length > 0 && (
            <span className="flex items-center gap-1.5 text-yellow-300 whitespace-nowrap">
              <Star size={12} /> {starredInChat.length} starred
            </span>
          )}
        </div>
      )}

      <div ref={scrollRef} onScroll={handleScroll} className="flex-1 overflow-y-auto no-scrollbar px-4 py-4">
        {visibleMessages.length === 0 ? (
          <div className="h-full flex items-center justify-center">
            <EmptyState icon={<Smile size={32} />} title={q ? 'No matches' : 'Start the conversation'} description={q ? `Nothing matches "${searchQuery}" in this chat.` : `Send your first message to ${friend?.username}.`} />
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {visibleMessages.map((msg, idx) => {
              const isMe = msg.sender_id === user?.id;
              const prev = visibleMessages[idx - 1];
              const showTime = !prev || new Date(prev.created_at).getTime() - new Date(msg.created_at).getTime() > 5 * 60000;
              const replyTarget = msg.reply_to_id ? byId.get(msg.reply_to_id) : null;
              const swiping = swipedId === msg.id;
              return (
                <div key={msg.id}>
                  {showTime && (
                    <div className="flex items-center justify-center my-3">
                      <span className="text-[11px] text-dark-500 font-medium bg-dark-800/80 px-3 py-1 rounded-full">{formatChatTime(msg.created_at)}</span>
                    </div>
                  )}
                  <div
                    className={`flex ${isMe ? 'justify-end' : 'justify-start'} animate-message-pop`}
                    onPointerDown={(e) => { handleSwipeStart(e, msg); }}
                    onPointerMove={handleSwipeMove}
                    onPointerUp={handleSwipeEnd}
                    onPointerCancel={handleSwipeEnd}
                  >
                    {swiping && swipeDx > 8 && (
                      <Reply size={18} className="self-center mr-1.5 text-brand-400 shrink-0" style={{ opacity: Math.min(swipeDx / 72, 1) }} />
                    )}
                    <div
                      onPointerDown={() => startPress(msg)}
                      onPointerUp={cancelPress}
                      onPointerLeave={cancelPress}
                      onDoubleClick={() => setReactMsg(msg)}
                      onContextMenu={(e) => e.preventDefault()}
                      style={swiping ? { transform: `translateX(${swipeDx}px)`, transition: 'none' } : { transition: 'transform 0.18s ease-out' }}
                      className={`max-w-[75%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed break-words select-none cursor-pointer relative ${
                        isMe ? 'gradient-brand text-white rounded-br-md' : 'bg-dark-800 text-dark-100 rounded-bl-md border border-dark-700/50'}`}
                    >
                      {(msg.starred_by ?? []).includes(user?.id ?? '') && (
                        <Star size={12} className="absolute top-1.5 right-2 text-yellow-300 fill-yellow-300" />
                      )}
                      {(msg.pinned_by ?? []).length > 0 && (
                        <Pin size={12} className="absolute top-1.5 left-2 text-amber-300" />
                      )}
                      {replyTarget && <ReplyQuote target={replyTarget} />}
                      {msg.edited_at && <p className="text-[10px] italic opacity-60 mb-0.5">edited</p>}
                      {msg.media_type && msg.media_type !== 'location' && renderMedia(msg)}
                      {(!msg.media_type || msg.media_type === 'location') && (msg.content || renderMedia(msg)) && (
                        <p>{msg.content || renderMedia(msg)}</p>
                      )}
                      <div className={`flex items-center justify-end gap-1 text-[10px] mt-1 ${isMe ? 'text-white/60' : 'text-dark-400'}`}>
                        {formatChatTime(msg.created_at)}
                        {isMe && <Ticks msg={msg} />}
                      </div>
                      {reactionSummary(msg) && (
                        <div className="absolute -bottom-3 right-2 flex items-center gap-1 rounded-full bg-dark-900 border border-dark-700 px-1.5 py-0.5 shadow">
                          {reactionSummary(msg)}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {showScrollBtn && visibleMessages.length > 0 && (
        <button onClick={() => scrollToBottom()} className="absolute bottom-24 right-4 w-10 h-10 rounded-full glass-strong border border-dark-700 flex items-center justify-center text-dark-200 active:scale-90 transition-all animate-fade-in z-10">
          <ArrowDown size={20} />
        </button>
      )}

      {showEmojis && (
        <div className="glass-strong border-t border-dark-700/50 px-3 py-3 animate-slide-up">
          <div className="grid grid-cols-10 gap-1">
            {EMOJIS.map(emoji => (
              <button key={emoji} onClick={() => setInput(prev => prev + emoji)} className="text-2xl p-1 rounded-lg hover:bg-dark-800 active:scale-90 transition-all">{emoji}</button>
            ))}
          </div>
        </div>
      )}

      {showAttach && (
        <div className="glass-strong border-t border-dark-700/50 px-4 py-4 animate-slide-up">
          <div className="grid grid-cols-3 gap-3">
            <button onClick={() => handleFilePicked('camera')} className="flex flex-col items-center gap-2 py-3 rounded-2xl bg-dark-800/70 hover:bg-dark-700 active:scale-95 transition-all">
              <span className="w-11 h-11 rounded-full glossy-bubble-idle text-brand-300 flex items-center justify-center"><Camera size={20} /></span>
              <span className="text-xs text-dark-200">Camera</span>
            </button>
            <button onClick={() => handleFilePicked('gallery')} className="flex flex-col items-center gap-2 py-3 rounded-2xl bg-dark-800/70 hover:bg-dark-700 active:scale-95 transition-all">
              <span className="w-11 h-11 rounded-full glossy-bubble-idle text-amber-400 flex items-center justify-center"><Images size={20} /></span>
              <span className="text-xs text-dark-200">Gallery</span>
            </button>
            <button onClick={() => handleFilePicked('image')} className="flex flex-col items-center gap-2 py-3 rounded-2xl bg-dark-800/70 hover:bg-dark-700 active:scale-95 transition-all">
              <span className="w-11 h-11 rounded-full glossy-bubble-idle text-violet-400 flex items-center justify-center"><Image size={20} /></span>
              <span className="text-xs text-dark-200">Photos</span>
            </button>
            <button onClick={() => handleFilePicked('video')} className="flex flex-col items-center gap-2 py-3 rounded-2xl bg-dark-800/70 hover:bg-dark-700 active:scale-95 transition-all">
              <span className="w-11 h-11 rounded-full glossy-bubble-idle text-rose-400 flex items-center justify-center"><Video size={20} /></span>
              <span className="text-xs text-dark-200">Videos</span>
            </button>
            <button onClick={() => handleFilePicked('file')} className="flex flex-col items-center gap-2 py-3 rounded-2xl bg-dark-800/70 hover:bg-dark-700 active:scale-95 transition-all">
              <span className="w-11 h-11 rounded-full glossy-bubble-idle text-sky-400 flex items-center justify-center"><FileText size={20} /></span>
              <span className="text-xs text-dark-200">Documents</span>
            </button>
            <button onClick={handleSendLocation} className="flex flex-col items-center gap-2 py-3 rounded-2xl bg-dark-800/70 hover:bg-dark-700 active:scale-95 transition-all">
              <span className="w-11 h-11 rounded-full glossy-bubble-idle text-emerald-400 flex items-center justify-center"><MapPin size={20} /></span>
              <span className="text-xs text-dark-200">Location</span>
            </button>
          </div>
        </div>
      )}

      {/* Batch upload progress card */}
      {batchItems && (
        <div className="px-3 pb-1">
          <div className="rounded-2xl bg-dark-900 border border-dark-700/60 p-3 animate-slide-up">
            <div className="flex items-center justify-between mb-1.5">
              <p className="text-xs font-semibold text-white">
                {batchFailedCount > 0 && batchDone ? `${batchFailedCount} failed` : batchDone ? 'Completed' : batchSentCount > 0 ? `Uploading… ${batchSentCount}/${batchItems.length} sent` : 'Sending…'}
              </p>
              <div className="flex items-center gap-2">
                <span className="text-xs text-dark-300 font-medium">{batchPercent}%</span>
                {batchDone && (
                  <button onClick={() => { setBatchItems(null); setBatchFiles([]); }} className="text-dark-400 hover:text-white" title="Dismiss">
                    <X size={15} />
                  </button>
                )}
              </div>
            </div>
            <div className="h-1.5 rounded-full bg-dark-700 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${batchFailedCount > 0 && batchDone ? 'bg-red-500' : 'gradient-brand'}`}
                style={{ width: `${batchPercent}%` }}
              />
            </div>
            <div className="flex items-center gap-1.5 mt-2 overflow-x-auto no-scrollbar">
              {batchFiles.map((file, i) => {
                const st = batchItems[i];
                const url = batchUrls[i];
                const isImage = file.type.startsWith('image/');
                const isVideo = file.type.startsWith('video/');
                return (
                  <div key={`${file.name}-${i}`} className="relative w-12 h-12 rounded-lg overflow-hidden bg-dark-800 shrink-0">
                    {isImage ? (
                      <img src={url} alt={file.name} className={`w-full h-full object-cover ${st.status === 'failed' ? 'opacity-40' : ''}`} />
                    ) : isVideo ? (
                      <video src={url} className={`w-full h-full object-cover ${st.status === 'failed' ? 'opacity-40' : ''}`} muted />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center"><FileText size={16} className="text-sky-400" /></div>
                    )}
                    {st.status === 'uploading' && (
                      <>
                        <div className="absolute inset-x-0 bottom-0 h-0.5 bg-dark-700">
                          <div className="h-full gradient-brand" style={{ width: `${st.progress}%` }} />
                        </div>
                        <span className="absolute top-0.5 right-0.5 text-[8px] font-bold text-white bg-black/60 rounded px-0.5">{st.progress}%</span>
                      </>
                    )}
                    {st.status === 'sending' && <span className="absolute top-0.5 right-0.5 text-[8px] font-bold text-amber-300 bg-black/60 rounded px-0.5">Sending</span>}
                    {st.status === 'sent' && (
                      <span className="absolute top-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 flex items-center justify-center"><Check size={9} className="text-white" /></span>
                    )}
                    {st.status === 'failed' && (
                      <span className="absolute inset-0 flex items-center justify-center bg-black/50"><X size={14} className="text-red-400" /></span>
                    )}
                    {st.status === 'queued' && <span className="absolute top-0.5 right-0.5 text-[8px] font-bold text-dark-300 bg-black/60 rounded px-0.5">…</span>}
                  </div>
                );
              })}
            </div>
            {batchDone && batchFailedCount > 0 && (
              <button onClick={handleRetryFailed} className="mt-2 w-full flex items-center justify-center gap-1.5 bg-dark-800 border border-dark-700 text-xs font-semibold text-amber-300 py-2 rounded-xl active:scale-95 transition-all">
                <RefreshCw size={13} /> Retry {batchFailedCount} failed
              </button>
            )}
          </div>
        </div>
      )}

      <div className="glass-strong border-t border-dark-700/50 safe-bottom">
        {error && (
          <div className="px-3 pt-2">
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs">
              <X size={14} className="shrink-0" /><span className="flex-1">{error}</span>
              <button onClick={() => setError(null)}><X size={14} /></button>
            </div>
          </div>
        )}

        {/* Reply / edit context strip above the input */}
        {(replyTo || editingMsg) && (
          <div className="px-3 pt-2">
            <div className="flex items-center gap-2 rounded-xl bg-dark-800 border-l-2 border-brand-500 px-3 py-2">
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-semibold text-brand-400">{editingMsg ? 'Editing message' : `Replying to ${replyTo!.sender_id === user?.id ? 'yourself' : (friend?.username ?? 'friend')}`}</p>
                <p className="text-xs text-dark-300 truncate">{replyPreviewText((editingMsg ?? replyTo)!)}</p>
              </div>
              <button onClick={() => { setReplyTo(null); setEditingMsg(null); setInput(editingMsg ? '' : input); }} className="text-dark-400 hover:text-white">
                <X size={16} />
              </button>
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 px-3 py-2.5">
          <button onClick={() => { setShowEmojis(false); setShowAttach(s => !s); }} disabled={uploading}
            className={`flex items-center justify-center w-9 h-9 rounded-full transition-all active:scale-90 ${showAttach ? 'text-brand-400 bg-brand-500/10' : 'text-dark-400 hover:text-dark-200 hover:bg-dark-800'}`}>
            <Paperclip size={20} />
          </button>
          <button onClick={() => { setShowAttach(false); setShowEmojis(s => !s); }}
            className={`flex items-center justify-center w-9 h-9 rounded-full transition-all active:scale-90 ${showEmojis ? 'text-brand-400 bg-brand-500/10' : 'text-dark-400 hover:text-dark-200 hover:bg-dark-800'}`}>
            <Smile size={22} />
          </button>
          {recording ? (
            <>
              <span className="flex-1 flex items-center gap-2 text-sm text-red-400">
                <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" /> Recording {recordingSecs}s
              </span>
              <button onClick={() => stopRecording(false)} className="flex items-center justify-center w-10 h-10 rounded-full bg-dark-800 text-dark-300 active:scale-90 transition-all" title="Cancel">
                <X size={18} />
              </button>
              <button onClick={() => stopRecording(true)} className="flex items-center justify-center w-10 h-10 rounded-full gradient-brand text-white active:scale-90 transition-all" title="Send">
                <Square size={16} />
              </button>
            </>
          ) : (
            <>
              <input
                value={input}
                onChange={e => { setInput(e.target.value); sessionStorage.setItem(draftKey, e.target.value); }}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
                placeholder="Type a message..."
                className="flex-1 bg-dark-800 border border-dark-700 focus:border-brand-500 rounded-xl px-4 py-2.5 text-sm text-white placeholder-dark-500 outline-none transition-colors"
              />
              {input.trim() ? (
                <button onClick={handleSend} disabled={sending || uploading}
                  className="flex items-center justify-center w-10 h-10 rounded-full gradient-brand text-white shadow-lg shadow-brand-600/20 active:scale-90 transition-all disabled:opacity-40 disabled:shadow-none">
                  {sending || uploading ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
                </button>
              ) : (
                <button onClick={startRecording} disabled={sending}
                  className="flex items-center justify-center w-10 h-10 rounded-full bg-dark-800 text-dark-200 hover:text-brand-400 active:scale-90 transition-all" title="Record voice message">
                  <Mic size={20} />
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Hidden file inputs for the attachment menu (multi-select, camera capture) */}
      <input ref={imageInputRef} type="file" accept="image/*" multiple hidden onChange={handleFileChange} />
      <input ref={videoInputRef} type="file" accept="video/*" multiple hidden onChange={handleFileChange} />
      <input ref={fileInputRef} type="file" multiple hidden onChange={handleFileChange}
        accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" />
      <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" hidden onChange={handleFileChange} />
      <input ref={galleryInputRef} type="file" accept="image/*,video/*" multiple hidden onChange={handleFileChange} />

      {/* Multi-file preview before sending */}
      {selectedFiles.length > 0 && (
        <div className="fixed inset-0 z-40 bg-black/80 flex items-end justify-center sm:items-center p-4" onClick={() => setSelectedFiles([])}>
          <div className="bg-dark-900 border border-dark-700 rounded-2xl p-4 max-w-sm w-full animate-scale-in" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-white">{selectedFiles.length} {selectedFiles.length === 1 ? 'item' : 'items'} selected</h3>
              <button onClick={() => setSelectedFiles([])} className="text-dark-400 hover:text-white"><X size={18} /></button>
            </div>
            <div className="grid grid-cols-3 gap-2 max-h-72 overflow-y-auto mb-3">
              {selectedFiles.map((file, i) => {
                const url = URL.createObjectURL(file);
                const isImage = file.type.startsWith('image/');
                const isVideo = file.type.startsWith('video/');
                return (
                  <div key={`${file.name}-${i}`} className="relative rounded-xl overflow-hidden bg-dark-800 aspect-square animate-scale-in">
                    {isImage ? (
                      <img src={url} alt={file.name} className="w-full h-full object-cover" />
                    ) : isVideo ? (
                      <video src={url} className="w-full h-full object-cover" muted />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-1 px-1 text-center">
                        <FileText size={20} className="text-sky-400" />
                        <span className="text-[10px] text-dark-200 truncate w-full">{file.name}</span>
                      </div>
                    )}
                    {!isImage && !isVideo && null}
                    <button
                      onClick={() => setSelectedFiles(prev => prev.filter((_, j) => j !== i))}
                      className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/70 flex items-center justify-center text-white active:scale-90 transition-transform"
                      title="Remove"
                    >
                      <X size={13} />
                    </button>
                    <span className="absolute bottom-1 left-1 text-[9px] text-white/80 bg-black/60 rounded px-1">{(file.size / 1024 / 1024).toFixed(1)} MB</span>
                  </div>
                );
              })}
            </div>
            <button onClick={handleConfirmSendMedia} disabled={sending}
              className="w-full gradient-brand text-white font-semibold py-2.5 rounded-xl text-sm active:scale-95 transition-all disabled:opacity-50 flex items-center justify-center gap-2">
              {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
              {sending ? 'Sending…' : `Send ${selectedFiles.length > 1 ? `all ${selectedFiles.length}` : ''}`.trim()}
            </button>
          </div>
        </div>
      )}

      {/* Delete chat confirmation (my side only) */}
      {showDeleteChat && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-6" onClick={() => setShowDeleteChat(false)}>
          <div className="bg-dark-900 border border-dark-700 rounded-2xl p-5 max-w-xs w-full animate-scale-in" onClick={e => e.stopPropagation()}>
            <h3 className="text-base font-bold text-white">Delete this chat?</h3>
            <p className="text-xs text-dark-400 mt-1.5 leading-relaxed">
              All messages with {friend?.full_name || friend?.username} will be removed from your chat list and history. {friend?.full_name || friend?.username} will still see the conversation — only your side is deleted.
            </p>
            <div className="flex gap-2 mt-4">
              <button onClick={() => setShowDeleteChat(false)} className="flex-1 bg-dark-800 border border-dark-700 text-dark-200 text-sm font-semibold py-2.5 rounded-xl active:scale-95 transition-all">Cancel</button>
              <button onClick={handleDeleteChat} className="flex-1 bg-red-500/90 text-white text-sm font-semibold py-2.5 rounded-xl active:scale-95 transition-all">Delete for Me</button>
            </div>
          </div>
        </div>
      )}

      {/* Quick reaction bar (double-tap a bubble) */}
      {reactMsg && (
        <div className="fixed inset-0 z-40 bg-black/60 flex items-center justify-center p-6" onClick={() => setReactMsg(null)}>
          <div className="flex items-center gap-2 bg-dark-900 border border-dark-700 rounded-full px-4 py-3 animate-scale-in" onClick={e => e.stopPropagation()}>
            {REACTION_EMOJIS.map(emoji => (
              <button key={emoji} onClick={() => handleReact(reactMsg, emoji)} className="text-2xl hover:scale-125 active:scale-95 transition-transform">
                {emoji}
              </button>
            ))}
            <button onClick={() => setReactMsg(null)} className="ml-1 text-dark-400 hover:text-white"><X size={18} /></button>
          </div>
        </div>
      )}

      {/* Long-press message actions */}
      {actionMsg && (
        <div className="fixed inset-0 z-40 bg-black/60 flex items-end justify-center" onClick={() => setActionMsg(null)}>
          <div className="bg-dark-900 border border-dark-700 rounded-t-2xl w-full max-w-md p-2 pb-6 animate-slide-up" onClick={e => e.stopPropagation()}>
            <div className="px-4 py-3 text-xs text-dark-400">{formatChatTime(actionMsg.created_at)}</div>

            {/* Quick reactions row inside the action sheet */}
            <div className="flex items-center justify-between px-3 pb-2">
              {REACTION_EMOJIS.map(emoji => (
                <button key={emoji} onClick={() => handleReact(actionMsg, emoji)} className="text-2xl hover:scale-125 active:scale-95 transition-transform">{emoji}</button>
              ))}
            </div>

            <button onClick={() => { setReplyTo(actionMsg); setActionMsg(null); }} className="w-full flex items-center gap-3 px-4 py-3.5 rounded-xl text-sm text-white hover:bg-dark-800 active:bg-dark-700 transition-colors">
              <Reply size={18} className="text-sky-400" /> Reply
            </button>
            {actionMsg.media_path && actionMsg.media_type !== 'location' && (
              <button
                onClick={() => {
                  void downloadMedia(actionMsg.media_path!, actionMsg.media_name || `${actionMsg.media_type}-download`).then(({ error: err }) => {
                    if (err) setError(err);
                  });
                  setActionMsg(null);
                }}
                className="w-full flex items-center gap-3 px-4 py-3.5 rounded-xl text-sm text-white hover:bg-dark-800 active:bg-dark-700 transition-colors"
              >
                <FileText size={18} className="text-emerald-400" /> Save to device
              </button>
            )}
            {actionMsg.sender_id === user?.id && !actionMsg.media_type && (
              <button onClick={() => handleStartEdit(actionMsg)} className="w-full flex items-center gap-3 px-4 py-3.5 rounded-xl text-sm text-white hover:bg-dark-800 active:bg-dark-700 transition-colors">
                <Pencil size={18} className="text-sky-400" /> Edit
              </button>
            )}
            <button onClick={() => handleToggleStar(actionMsg)} className="w-full flex items-center gap-3 px-4 py-3.5 rounded-xl text-sm text-white hover:bg-dark-800 active:bg-dark-700 transition-colors">
              <Star size={18} className="text-yellow-300" /> {(actionMsg.starred_by ?? []).includes(user?.id ?? '') ? 'Unstar' : 'Star'}
            </button>
            <button onClick={() => handleTogglePin(actionMsg)} className="w-full flex items-center gap-3 px-4 py-3.5 rounded-xl text-sm text-white hover:bg-dark-800 active:bg-dark-700 transition-colors">
              <Pin size={18} className="text-amber-400" /> {(actionMsg.pinned_by ?? []).includes(user?.id ?? '') ? 'Unpin' : 'Pin'}
            </button>
            <button onClick={handleDeleteForMe} className="w-full flex items-center gap-3 px-4 py-3.5 rounded-xl text-sm text-white hover:bg-dark-800 active:bg-dark-700 transition-colors">
              <Trash2 size={18} className="text-amber-400" /> Delete for Me
            </button>
            {actionMsg.sender_id === user?.id && (
              <button onClick={handleUnsend} className="w-full flex items-center gap-3 px-4 py-3.5 rounded-xl text-sm text-white hover:bg-dark-800 active:bg-dark-700 transition-colors">
                <Undo2 size={18} className="text-red-400" /> Unsend for Everyone
              </button>
            )}
            <button onClick={() => setActionMsg(null)} className="w-full flex items-center gap-3 px-4 py-3.5 rounded-xl text-sm text-dark-300 hover:bg-dark-800 transition-colors">
              <X size={18} /> Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

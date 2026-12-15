import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import {
  Activity,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Bell,
  Check,
  CheckCheck,
  ClipboardList,
  CircleHelp,
  Coins,
  Command,
  Heart,
  Flag,
  Forward,
  ImagePlus,
  Inbox,
  LockKeyhole,
  LogOut,
  MessageCircle,
  MoreHorizontal,
  Paperclip,
  Plus,
  Search,
  Send,
  Settings2,
  Shield,
  Smile,
  Sparkles,
  Users,
  UserPlus,
  Wallet,
} from "lucide-react";
import {
  api,
  ApiError,
  clearSession,
  connectSocket,
  date,
  errorMessage,
  mediaUrl,
  messagePreview,
  saveSession,
  time,
  upload,
  type Conversation,
  type Group,
  type Message,
  type User,
} from "./lib/api";
import {
  Avatar,
  Brand,
  Empty,
  IconButton,
  Modal,
  Spinner,
  Toasts,
  spring,
} from "./ui";
import PublicTasks from "./PublicTasks";
import { VoiceRecordControl } from "./VoiceRecordControl";
import { AccountPreferences } from "./AccountPreferences";
import { ConversationSettings, readMutedConversations } from "./ConversationSettings";
import AdminPage from "./AdminPage";
import "./message-tools.css";

type ToastItem = { id: number; message: string; error?: boolean };
type FriendRequest = {
  id: number;
  senderId: number;
  nickname: string;
  username: string;
  avatar?: string;
  message: string;
  createdAt: string;
};
type Notice = {
  id: number;
  type: string;
  title: string;
  content: string;
  isRead: boolean;
  createdAt: string;
};
const pages = [
  { path: "/chat", label: "消息", Icon: MessageCircle },
  { path: "/mail", label: "收件箱", Icon: Inbox },
  { path: "/tasks", label: "公共任务", Icon: ClipboardList },
  { path: "/wallet", label: "坤币", Icon: Coins },
  { path: "/profile", label: "个人资料", Icon: Settings2 },
];
function storedUser(): User | null {
  try {
    return JSON.parse(localStorage.getItem("fuckchat_user") || "null");
  } catch {
    return null;
  }
}

export default function App() {
  const [user, setUser] = useState<User | null>(storedUser);
  const [path, setPath] = useState(location.pathname);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [friends, setFriends] = useState<User[]>([]);
  const [onlineUsers, setOnlineUsers] = useState<User[]>([]);
  const [notifications, setNotifications] = useState<Notice[]>([]);
  const [requests, setRequests] = useState<FriendRequest[]>([]);
  const [balance, setBalance] = useState(0);
  const [compose, setCompose] = useState(false);
  const [quick, setQuick] = useState(false);
  const [quickTerm, setQuickTerm] = useState("");
  const [pendingConversation, setPendingConversation] = useState<{
    id: number;
    kind: "user" | "group";
  } | null>(null);
  const clearPendingConversation = useCallback(
    () => setPendingConversation(null),
    [],
  );
  const toast = useCallback((message: string, error = false) => {
    const id = Date.now() + Math.random();
    setToasts((items) => [...items, { id, message, error }]);
    window.setTimeout(
      () => setToasts((items) => items.filter((item) => item.id !== id)),
      3300,
    );
  }, []);
  const navigate = useCallback((next: string) => {
    history.pushState({}, "", next);
    setPath(next);
    setQuick(false);
  }, []);
  const refresh = useCallback(async () => {
    if (!user) return;
    try {
      const [g, f, u, n, r, b] = await Promise.all([
        api<any>("/api/chat/groups"),
        api<any>("/api/friends"),
        api<any>("/api/chat/users"),
        api<any>("/api/notifications?page_size=50"),
        api<any>("/api/friends/requests?status=pending"),
        api<any>("/api/kunbi/balance"),
      ]);
      setGroups(g.groups || []);
      setFriends(
        (f.friends || []).map((x: any) => ({
          id: x.friendId,
          username: x.username || "",
          nickname: x.nickname || x.username,
          avatar: x.avatar,
          status: x.status,
        })),
      );
      setOnlineUsers(u.users || []);
      setNotifications(n.notifications || n.items || []);
      setRequests(r.requests || []);
      setBalance(b.balance ?? b.kunbi ?? 0);
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404))
        toast(errorMessage(e), true);
    }
  }, [user?.id, toast]);
  const refreshProfile = useCallback(async () => {
    if (!user) return;
    try {
      const result: any = await api("/api/auth/profile");
      if (result.user) {
        setUser(result.user);
        localStorage.setItem("fuckchat_user", JSON.stringify(result.user));
        setBalance(result.user.kunbi || 0);
      }
    } catch (e) {
      toast(errorMessage(e), true);
    }
  }, [user?.id, toast]);
  useEffect(() => {
    const pop = () => setPath(location.pathname);
    const expired = () => {
      clearSession();
      setUser(null);
      toast("登录已过期，请重新登录", true);
    };
    const shortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setQuick(true);
      }
    };
    window.addEventListener("popstate", pop);
    window.addEventListener("session-expired", expired);
    window.addEventListener("keydown", shortcut);
    return () => {
      window.removeEventListener("popstate", pop);
      window.removeEventListener("session-expired", expired);
      window.removeEventListener("keydown", shortcut);
    };
  }, [toast]);
  useEffect(() => {
    if (!user) return;
    void refresh();
    void refreshProfile();
    const socket = connectSocket();
    const update = () => {
      void refresh();
    };
    socket.on("notification", update);
    socket.on("friend_request", update);
    return () => {
      socket.off("notification", update);
      socket.off("friend_request", update);
    };
  }, [user?.id]);
  const page = path.startsWith("/admin")
    ? "admin"
    : path === "/profile"
      ? "profile"
      : path === "/wallet"
        ? "wallet"
        : path === "/mail"
          ? "mail"
          : path === "/tasks"
            ? "tasks"
          : path === "/about"
            ? "about"
            : "chat";
  const conversations = useMemo<Conversation[]>(
    () => [
      ...friends.map((f) => ({
        id: f.id,
        kind: "user" as const,
        name: f.nickname || f.username,
        subtitle: f.status === "online" ? "在线" : "好友",
        avatar: f.avatar,
        status: f.status,
      })),
      ...onlineUsers
        .filter((u) => !friends.some((f) => f.id === u.id))
        .map((u) => ({
          id: u.id,
          kind: "user" as const,
          name: u.nickname || u.username,
          subtitle: "在线",
          avatar: u.avatar,
          status: u.status,
        })),
      ...groups.map((g) => ({
        id: g.id,
        kind: "group" as const,
        name: g.name,
        subtitle: (g.memberCount || 0) + " 位成员",
        memberCount: g.memberCount,
      })),
    ],
    [friends, onlineUsers, groups],
  );
  const startChat = (id: number, kind: "user" | "group", name?: string) => {
    if (kind === "group" && name && !groups.some((group) => group.id === id)) {
      setGroups((items) => [
        ...items,
        { id, name, description: "", memberCount: 1, creatorId: user?.id },
      ]);
    }
    setPendingConversation({ id, kind });
    navigate("/chat");
  };
  const login = (session: { token: string; user: User }) => {
    saveSession(session);
    setUser(session.user);
    setPath("/chat");
    history.pushState({}, "", "/chat");
  };
  if (!user)
    return (
      <>
        <AuthPage
          mode={path === "/register" ? "register" : "login"}
          onLogin={login}
          navigate={navigate}
          toast={toast}
        />
        <Toasts items={toasts} />
      </>
    );
  const unread =
    notifications.filter((n) => !n.isRead).length + requests.length;
  return (
    <LayoutGroup>
      <div className="app-shell">
        <aside className="rail">
          <Brand compact />
          <nav className="rail-nav">
            {pages.map(({ path: href, label, Icon }) => (
              <a
                href={href}
                key={href}
                title={label}
                aria-label={label}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(href);
                }}
                className={
                  "rail-link " + (page === href.slice(1) ? "active" : "")
                }
              >
                {page === href.slice(1) && (
                  <motion.i
                    layoutId="rail-indicator"
                    className="rail-indicator"
                    transition={spring}
                  />
                )}
                <Icon size={20} />
                {href === "/mail" && unread > 0 && (
                  <b className="rail-unread" />
                )}
              </a>
            ))}
            {user.isAdmin && (
              <a
                href="/admin"
                title="管理后台"
                onClick={(e) => {
                  e.preventDefault();
                  navigate("/admin");
                }}
                className={"rail-link " + (page === "admin" ? "active" : "")}
              >
                <Shield size={20} />
              </a>
            )}
          </nav>
          <div className="rail-bottom">
            <button
              className="rail-link"
              title="关于"
              onClick={() => navigate("/about")}
            >
              <CircleHelp size={20} />
            </button>
            <button
              className="rail-link"
              title="全局搜索"
              onClick={() => setQuick(true)}
            >
              <Search size={20} />
            </button>
            <button
              className="rail-avatar"
              title="个人资料"
              onClick={() => navigate("/profile")}
            >
              <Avatar name={user.nickname || user.username} src={user.avatar} />
              <i />
            </button>
          </div>
        </aside>
        <main className="workspace">
          {page === "chat" && (
            <ChatPage
              user={user}
              conversations={conversations}
              groups={groups}
              balance={balance}
              toast={toast}
              onCompose={() => setCompose(true)}
              onBalance={setBalance}
              onNavigate={navigate}
              pendingConversation={pendingConversation}
              onConversationOpened={clearPendingConversation}
            />
          )}
          {page === "profile" && (
            <ProfilePage user={user} refresh={refreshProfile} toast={toast} />
          )}
          {page === "wallet" && (
            <WalletPage
              user={user}
              friends={friends}
              balance={balance}
              refresh={refresh}
              toast={toast}
            />
          )}
          {page === "mail" && (
            <InboxPage
              notifications={notifications}
              requests={requests}
              refresh={refresh}
              toast={toast}
            />
          )}
          {page === "tasks" && <PublicTasks user={user} toast={toast} />}
          {page === "about" && <AboutPage />}
          {page === "admin" && user.isAdmin && <AdminPage toast={toast} currentUserId={user.id} />}
        </main>
        <AnimatePresence>
          {compose && (
            <ComposeModal
              users={conversations.filter((c) => c.kind === "user")}
              friendIds={new Set(friends.map((friend) => friend.id))}
              groups={groups}
              close={() => setCompose(false)}
              start={(id, kind, name) => {
                setCompose(false);
                startChat(id, kind, name);
              }}
              toast={toast}
            />
          )}
        </AnimatePresence>
        <AnimatePresence>
          {quick && (
            <QuickSearch
              users={conversations.filter((c) => c.kind === "user")}
              groups={groups}
              term={quickTerm}
              setTerm={setQuickTerm}
              close={() => setQuick(false)}
              start={startChat}
              navigate={navigate}
            />
          )}
        </AnimatePresence>
        <Toasts items={toasts} />
      </div>
    </LayoutGroup>
  );
}

function AuthPage({
  mode,
  onLogin,
  navigate,
  toast,
}: {
  mode: "login" | "register";
  onLogin: (v: { token: string; user: User }) => void;
  navigate: (p: string) => void;
  toast: (m: string, e?: boolean) => void;
}) {
  const [register, setRegister] = useState(mode === "register");
  const [busy, setBusy] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [nickname, setNickname] = useState("");
  const [visible, setVisible] = useState(false);
  useEffect(() => setRegister(mode === "register"), [mode]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (register) {
        const created: any = await api("/api/auth/register", {
          method: "POST",
          body: { username, password, nickname: nickname || username },
        });
        const logged: any = await api("/api/auth/login", {
          method: "POST",
          body: { username, password },
        });
        onLogin({ token: logged.token, user: logged.user || created.user });
      } else {
        const value: any = await api("/api/auth/login", {
          method: "POST",
          body: { username, password },
        });
        onLogin(value);
      }
    } catch (err) {
      toast(errorMessage(err), true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="auth-page">
      <section className="auth-art">
        <div className="art-glow glow-a" />
        <div className="art-glow glow-b" />
        <div className="auth-brand">
          <Brand />
        </div>
        <div className="auth-story">
          <span className="eyebrow">
            <i className="online-dot" /> A QUIETER KIND OF CONNECTION
          </span>
          <h1>
            把距离，
            <br />
            <em>聊成日常。</em>
          </h1>
          <p>一段对话，一个灵感，一点刚刚好的陪伴。让沟通回到它本来的样子。</p>
          <div className="auth-proof">
            <div className="avatar-stack">
              <Avatar name="林" size="small" />
              <Avatar name="周" size="small" />
              <Avatar name="陈" size="small" />
            </div>
            熟悉的朋友，都在这里
          </div>
        </div>
        <div className="art-footer">
          <span>DESIGNED FOR EVERYDAY CONVERSATIONS</span>
          <span>01 / 03</span>
        </div>
      </section>
      <section className="auth-form-side">
        <button className="auth-about" onClick={() => navigate("/about")}>
          <CircleHelp size={16} /> 关于项目
        </button>
        <motion.div
          className="auth-card"
          key={register ? "register" : "login"}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={spring}
        >
          <span className="eyebrow">
            {register ? "START A NEW CONVERSATION" : "WELCOME BACK"}
          </span>
          <h2>{register ? "创建你的账号" : "欢迎回来"}</h2>
          <p>
            {register
              ? "只需一点点信息，我们就可以开始。"
              : "你的对话还在，接着聊吧。"}
          </p>
          <form className="form-stack" onSubmit={submit}>
            {register && (
              <label>
                昵称
                <input
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  maxLength={32}
                  placeholder="朋友怎么称呼你"
                />
              </label>
            )}
            <label>
              用户名
              <input
                autoComplete="username"
                required
                minLength={3}
                maxLength={32}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="字母、数字或下划线"
              />
            </label>
            <label>
              密码
              <span className="password-input">
                <input
                  type={visible ? "text" : "password"}
                  autoComplete={register ? "new-password" : "current-password"}
                  required
                  minLength={register ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    register ? "至少 8 位，含字母和数字" : "输入你的密码"
                  }
                />
                <button type="button" onClick={() => setVisible(!visible)}>
                  {visible ? "隐藏" : "显示"}
                </button>
              </span>
            </label>
            {register && (
              <small className="form-hint">
                密码至少 8 位，同时包含字母和数字。
              </small>
            )}
            <motion.button
              className="button primary auth-submit"
              disabled={busy}
              whileTap={{ scale: 0.98 }}
            >
              {busy ? <Spinner /> : register ? "创建账号" : "登录"}
              <ArrowRight size={17} />
            </motion.button>
          </form>
          <div className="auth-switch">
            {register ? "已经有账号了？" : "第一次来？"}{" "}
            <button
              onClick={() => {
                setRegister(!register);
                navigate(register ? "/login" : "/register");
              }}
            >
              {register ? "直接登录" : "创建账号"}
            </button>
          </div>
          <div className="auth-note">
            账户和消息由当前服务实例管理。
            <br />
            请在可信的局域网环境中使用。
          </div>
        </motion.div>
      </section>
    </div>
  );
}

function normalizeMessage(raw: any): Message {
  return {
    id: Number(raw.id ?? raw.messageId ?? Date.now()),
    senderId: Number(raw.senderId ?? raw.sender_id ?? raw.sender ?? 0),
    senderNickname: raw.senderNickname ?? raw.sender_nickname ?? raw.nickname,
    receiverId:
      raw.receiverId == null && raw.receiver_id == null
        ? undefined
        : Number(raw.receiverId ?? raw.receiver_id),
    groupId:
      raw.groupId == null && raw.group_id == null
        ? undefined
        : Number(raw.groupId ?? raw.group_id),
    type: raw.type ?? raw.message_type ?? "text",
    content: String(raw.content ?? raw.message ?? ""),
    createdAt:
      raw.createdAt ??
      raw.created_at ??
      raw.timestamp ??
      new Date().toISOString(),
  };
}

type MessageSearchResult = Message;

function ChatPage({
  user,
  conversations,
  groups,
  balance,
  toast,
  onCompose,
  onBalance,
  onNavigate,
  pendingConversation,
  onConversationOpened,
}: {
  user: User;
  conversations: Conversation[];
  groups: Group[];
  balance: number;
  toast: (m: string, e?: boolean) => void;
  onCompose: () => void;
  onBalance: (n: number) => void;
  onNavigate: (path: string) => void;
  pendingConversation: { id: number; kind: "user" | "group" } | null;
  onConversationOpened: () => void;
}) {
  const [active, setActive] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);
  const [term, setTerm] = useState("");
  const [draft, setDraft] = useState("");
  const [tab, setTab] = useState<"all" | "people" | "groups">("all");
  const [emoji, setEmoji] = useState(false);
  const [sending, setSending] = useState(false);
  const [mobileList, setMobileList] = useState(false);
  const [packetOpen, setPacketOpen] = useState(false);
  const [packetAmount, setPacketAmount] = useState("");
  const [packetSending, setPacketSending] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [messageSearchOpen, setMessageSearchOpen] = useState(false);
  const [messageSearchTerm, setMessageSearchTerm] = useState("");
  const [messageSearchResults, setMessageSearchResults] = useState<MessageSearchResult[]>([]);
  const [messageSearchBusy, setMessageSearchBusy] = useState(false);
  const [messageSearchFocusId, setMessageSearchFocusId] = useState<number | null>(null);
  const [mutedConversations, setMutedConversations] = useState<Set<string>>(
    () => readMutedConversations(user.id),
  );
  const [notificationPreferences, setNotificationPreferences] = useState({
    notification_sound: true,
    message_preview: true,
  });
  const notificationAudio = useRef<AudioContext | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const activeRef = useRef<Conversation | null>(null);
  const selectionRequest = useRef(0);
  useEffect(() => {
    activeRef.current = active;
  }, [active]);
  useEffect(() => {
    let current = true;
    setMutedConversations(readMutedConversations(user.id));
    api<{ settings?: Partial<typeof notificationPreferences> }>("/api/auth/settings")
      .then((result) => {
        if (current) setNotificationPreferences((value) => ({ ...value, ...result.settings }));
      })
      .catch((error) => {
        if (!(error instanceof ApiError && error.status === 404))
          toast(errorMessage(error), true);
      });
    return () => { current = false; };
  }, [user.id, toast]);
  useEffect(() => {
    const unlockAudio = () => {
      const AudioContextClass = window.AudioContext;
      if (!AudioContextClass) return;
      notificationAudio.current ||= new AudioContextClass();
      if (notificationAudio.current.state === "suspended")
        void notificationAudio.current.resume().catch(() => undefined);
    };
    window.addEventListener("pointerdown", unlockAudio);
    window.addEventListener("keydown", unlockAudio);
    return () => {
      window.removeEventListener("pointerdown", unlockAudio);
      window.removeEventListener("keydown", unlockAudio);
    };
  }, []);
  const currentConversationMuted = Boolean(
    active && mutedConversations.has(`${active.kind}:${active.id}`),
  );
  const setCurrentConversationMuted = (muted: boolean) => {
    if (!active) return;
    const key = `${active.kind}:${active.id}`;
    const next = new Set(mutedConversations);
    if (muted) next.add(key);
    else next.delete(key);
    setMutedConversations(next);
    localStorage.setItem(`fuckchat_muted_conversations:${user.id}`, JSON.stringify([...next]));
    toast(muted ? "此会话已静音" : "已恢复此会话提示");
  };
  const select = useCallback(
    (conv: Conversation) => {
      const requestId = ++selectionRequest.current;
      setActive(conv);
      setMessages([]);
      setMobileList(false);
      setLoading(true);
      api<any>(
        "/api/chat/messages?type=" +
          conv.kind +
          "&target_id=" +
          conv.id +
          "&limit=100",
      )
        .then((data) => {
          if (selectionRequest.current === requestId)
            setMessages(data.messages || []);
        })
        .catch((e) => {
          if (selectionRequest.current === requestId)
            toast(errorMessage(e), true);
        })
        .finally(() => {
          if (selectionRequest.current === requestId) setLoading(false);
        });
    },
    [toast],
  );
  useEffect(() => {
    if (!pendingConversation) return;
    const found = conversations.find(
      (item) =>
        item.id === pendingConversation.id &&
        item.kind === pendingConversation.kind,
    );
    if (found) {
      select(found);
      onConversationOpened();
    }
  }, [conversations, onConversationOpened, pendingConversation, select]);
  useEffect(() => {
    const socket = connectSocket();
    const join = () => {
      socket.emit("join", { room: "user_" + user.id });
      groups.forEach((g) => socket.emit("join", { room: "group_" + g.id }));
    };
    const receive = (raw: any) => {
      const msg = normalizeMessage(raw);
      if (!msg.id) return;
      const selected = activeRef.current;
      const belongs =
        selected &&
        (selected.kind === "group"
          ? Number(msg.groupId) === selected.id
          : !msg.groupId &&
            (msg.senderId === selected.id ||
              Number(msg.receiverId) === selected.id));
      if (belongs) {
        setMessages((items) =>
          items.some((x) => x.id === msg.id) ? items : [...items, msg],
        );
      } else if (msg.senderId !== user.id) {
        const targetId = msg.groupId
          ? Number(msg.groupId)
          : msg.senderId === user.id
            ? Number(msg.receiverId)
            : msg.senderId;
        const targetKind = msg.groupId ? "group" : "user";
        const muted = readMutedConversations(user.id).has(`${targetKind}:${targetId}`);
        if (!muted) {
          const preview = notificationPreferences.message_preview
            ? `：${messagePreview(msg).slice(0, 48)}`
            : "";
          toast(`${msg.senderNickname || "新消息"}${preview}`);
          if (notificationPreferences.notification_sound && notificationAudio.current?.state === "running") {
            try {
              const context = notificationAudio.current;
              const oscillator = context.createOscillator();
              const gain = context.createGain();
              oscillator.frequency.value = 660;
              gain.gain.value = 0.035;
              oscillator.connect(gain);
              gain.connect(context.destination);
              oscillator.start();
              oscillator.stop(context.currentTime + 0.09);
            } catch {
              // Audio can be unavailable before the user grants playback.
            }
          }
        }
      }
    };
    socket.on("connect", join);
    socket.on("new_message", receive);
    socket.on("message", receive);
    socket.on("error", (e: any) => e?.message && toast(e.message, true));
    if (socket.connected) join();
    return () => {
      socket.off("connect", join);
      socket.off("new_message", receive);
      socket.off("message", receive);
    };
  }, [user.id, groups, toast, notificationPreferences]);
  useEffect(() => {
    scroll.current?.scrollTo({
      top: scroll.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages]);
  useEffect(() => {
    if (messageSearchFocusId === null || loading) return;
    const target = scroll.current?.querySelector<HTMLElement>(
      `[data-message-id="${messageSearchFocusId}"]`,
    );
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      target.classList.add("message-search-match");
      window.setTimeout(() => target.classList.remove("message-search-match"), 2400);
    } else {
      toast("已打开会话；这条消息不在当前加载的最近记录中", true);
    }
    setMessageSearchFocusId(null);
  }, [messageSearchFocusId, loading, messages, toast]);
  const listed = conversations.filter(
    (c) =>
      (tab === "all" ||
        (tab === "people" && c.kind === "user") ||
        (tab === "groups" && c.kind === "group")) &&
      (c.name + " " + (c.subtitle || ""))
        .toLowerCase()
        .includes(term.toLowerCase()),
  );
  const send = async (content = draft.trim(), type = "text") => {
    if (!active || !content || sending) return;
    setSending(true);
    setDraft("");
    setEmoji(false);
    const optimistic: Message = {
      id: -Date.now(),
      senderId: user.id,
      senderNickname: user.nickname,
      type,
      content,
      createdAt: new Date().toISOString(),
      ...(active.kind === "group"
        ? { groupId: active.id }
        : { receiverId: active.id }),
    };
    setMessages((items) => [...items, optimistic]);
    try {
      const body =
        active.kind === "group"
          ? { group_id: active.id, type, content }
          : { receiver_id: active.id, type, content };
      const result: any = await api<any>("/api/chat/messages", {
        method: "POST",
        body,
      });
      if (result.message)
        setMessages((items) =>
          items.map((x) =>
            x.id === optimistic.id ? normalizeMessage(result.message) : x,
          ),
        );
      else if (result.messageId)
        setMessages((items) =>
          items.some((x) => x.id === result.messageId)
            ? items.filter((x) => x.id !== optimistic.id)
            : items.map((x) =>
                x.id === optimistic.id ? { ...x, id: result.messageId } : x,
              ),
        );
    } catch (e) {
      setMessages((items) => items.filter((x) => x.id !== optimistic.id));
      setDraft(content);
      toast(errorMessage(e), true);
    } finally {
      setSending(false);
    }
  };
  const sendFile = async (fileValue?: File) => {
    if (!fileValue || !active) return;
    try {
      const isImage = fileValue.type.startsWith("image/");
      const isVoice = fileValue.type.startsWith("audio/");
      const result: any = await upload(
        isImage
          ? "/api/upload/image"
          : isVoice
            ? "/api/upload/voice"
            : "/api/upload/file",
        fileValue,
      );
      await send(result.url, isImage ? "image" : isVoice ? "voice" : "file");
    } catch (e) {
      toast(errorMessage(e), true);
    }
  };
  const sendPacket = async (e: FormEvent) => {
    e.preventDefault();
    if (!active || packetSending) return;
    setPacketSending(true);
    try {
      const amount = Number(packetAmount);
      const path =
        active.kind === "user"
          ? "/api/kunbi/redpacket/send"
          : "/api/kunbi/redpacket/send_multi";
      const body =
        active.kind === "user"
          ? { receiver_id: active.id, amount, message: "一点小小心意" }
          : {
              group_id: active.id,
              amount,
              count: Math.min(amount, 10),
              message: "群里的小惊喜",
            };
      const value: any = await api(path, { method: "POST", body });
      await send(String(value.transactionId), "kunbi");
      onBalance(value.balance ?? Math.max(0, balance - amount));
      setPacketOpen(false);
      setPacketAmount("");
      toast("红包已送达");
    } catch (e) {
      toast(errorMessage(e), true);
    } finally {
      setPacketSending(false);
    }
  };
  const searchMessages = async (event: FormEvent) => {
    event.preventDefault();
    const keyword = messageSearchTerm.trim();
    if (!keyword) {
      setMessageSearchResults([]);
      return;
    }
    setMessageSearchBusy(true);
    try {
      const params = new URLSearchParams({ keyword, page_size: "50" });
      const result: any = await api(`/api/messages/search?${params.toString()}`);
      setMessageSearchResults((result.items || result.messages || []).map(normalizeMessage));
    } catch (error) {
      toast(errorMessage(error), true);
      setMessageSearchResults([]);
    } finally {
      setMessageSearchBusy(false);
    }
  };
  const openSearchResult = (result: MessageSearchResult) => {
    const kind = result.groupId ? "group" : "user";
    const targetId = kind === "group"
      ? Number(result.groupId)
      : Number(result.senderId === user.id ? result.receiverId : result.senderId);
    if (!targetId) {
      toast("无法识别这条消息所属的会话", true);
      return;
    }
    const found = conversations.find((item) => item.id === targetId && item.kind === kind);
    const targetGroup = kind === "group" ? groups.find((item) => item.id === targetId) : undefined;
    const target: Conversation = found || {
      id: targetId,
      kind,
      name: targetGroup?.name || (result.senderId === user.id ? `用户 ${targetId}` : result.senderNickname || `用户 ${targetId}`),
      subtitle: kind === "group" ? "群聊" : "私聊",
      memberCount: targetGroup?.memberCount,
    };
    setMessageSearchFocusId(result.id);
    select(target);
    setMessageSearchOpen(false);
  };
  return (
    <div className={"chat-layout " + (mobileList ? "list-open" : "")}>
      <section className="conversation-panel">
        <div className="panel-title">
          <div>
            <span className="eyebrow">YOUR SPACE</span>
            <h1>
              消息 <small>{conversations.length}</small>
            </h1>
          </div>
          <IconButton label="开始新对话" onClick={onCompose}>
            <Plus size={19} />
          </IconButton>
        </div>
        <label className="search-field">
          <Search size={16} />
          <input
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="搜索会话"
          />
          <kbd>⌘ K</kbd>
        </label>
        <div className="conversation-tabs">
          <button
            className={tab === "all" ? "selected" : ""}
            onClick={() => setTab("all")}
          >
            全部
          </button>
          <button
            className={tab === "people" ? "selected" : ""}
            onClick={() => setTab("people")}
          >
            好友
          </button>
          <button
            className={tab === "groups" ? "selected" : ""}
            onClick={() => setTab("groups")}
          >
            群组
          </button>
        </div>
        <div className="conversation-list">
          <div className="list-section">
            最近对话{" "}
            <button onClick={onCompose}>
              <Plus size={14} />
            </button>
          </div>
          {listed.length === 0 ? (
            <div className="list-empty">
              还没有会话。
              <button onClick={onCompose}>
                认识新朋友 <ArrowRight size={14} />
              </button>
            </div>
          ) : (
            listed.map((c, index) => (
              <motion.button
                key={c.kind + "-" + c.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(index * 0.02, 0.16), ...spring }}
                className={
                  "conversation-item " +
                  (active?.id === c.id && active?.kind === c.kind
                    ? "selected"
                    : "")
                }
                onClick={() => select(c)}
              >
                <Avatar
                  name={c.name}
                  src={c.avatar}
                  group={c.kind === "group"}
                />
                <span className="conversation-text">
                  <strong>{c.name}</strong>
                  <small>{c.subtitle || "开始聊天吧"}</small>
                </span>
                <i
                  className={
                    c.status === "online" ? "online-dot" : "offline-dot"
                  }
                />
              </motion.button>
            ))
          )}
        </div>
        <div className="panel-bottom">
          <button
            className="balance-mini"
            onClick={() => onNavigate("/wallet")}
          >
            <span>
              <Coins size={16} />
            </span>
            <small>
              我的坤币<strong>{Number(balance).toLocaleString()}</strong>
            </small>
            <ArrowUpRight size={14} />
          </button>
          <div className="profile-mini">
            <Avatar name={user.nickname || user.username} src={user.avatar} />
            <span>
              <strong>{user.nickname || user.username}</strong>
              <small>@{user.username}</small>
            </span>
            <button
              aria-label="退出登录"
              onClick={() => {
                clearSession();
                location.assign("/login");
              }}
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </section>
      <section className="chat-panel">
        {active ? (
          <>
            <header className="chat-topbar">
              <IconButton
                label="返回会话列表"
                className="back-mobile"
                onClick={() => setMobileList(true)}
              >
                <ArrowRight size={18} />
              </IconButton>
              <Avatar
                name={active.name}
                src={active.avatar}
                group={active.kind === "group"}
              />
              <div className="chat-title">
                <h2>{active.name}</h2>
                <p>
                  {active.kind === "group"
                    ? (active.memberCount || 0) + " 位成员 · 群聊"
                    : active.subtitle || "私聊"}
                </p>
              </div>
              <span className="live-status">
                <i className="online-dot" />
                实时连接
              </span>
              <IconButton label="搜索消息" onClick={() => setMessageSearchOpen(true)}>
                <Search size={18} />
              </IconButton>
              <IconButton label="会话设置" onClick={() => setSettingsOpen(true)}>
                <MoreHorizontal size={20} />
              </IconButton>
            </header>
            <div className="messages-view" ref={scroll}>
              {loading ? (
                <div className="loading-state">
                  <Spinner />
                  正在找回对话…
                </div>
              ) : messages.length === 0 ? (
                <Empty
                  title="从一句你好开始"
                  description="分享此刻的想法，让对话自然发生。"
                />
              ) : (
                <>
                  <div className="conversation-begin">
                    <span />
                    这是你和 {active.name} 的对话开始
                    <span />
                  </div>
                  <AnimatePresence initial={false}>
                    {messages.map((msg, index) => (
                      <MessageBubble
                        key={msg.id}
                        message={msg}
                        mine={msg.senderId === user.id}
                        showName={active.kind === "group"}
                        name={msg.senderNickname || active.name}
                        index={index}
                        onBalance={onBalance}
                        toast={toast}
                        conversations={conversations}
                      />
                    ))}
                  </AnimatePresence>
                </>
              )}
            </div>
            <form
              className="message-composer"
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <div className="composer-actions">
                <VoiceRecordControl
                  key={active.kind + "-" + active.id}
                  onSend={sendFile}
                  disabled={sending}
                  toast={toast}
                />
                <IconButton
                  label="上传文件"
                  onClick={() => file.current?.click()}
                >
                  <Paperclip size={18} />
                </IconButton>
                <input
                  className="hidden-input"
                  ref={file}
                  type="file"
                  accept="image/*,audio/*,.pdf,.txt,.zip"
                  onChange={(e) => {
                    void sendFile(e.target.files?.[0]);
                    e.currentTarget.value = "";
                  }}
                />
                <IconButton label="插入表情" onClick={() => setEmoji(!emoji)}>
                  <Smile size={18} />
                </IconButton>
                <IconButton
                  label="发送坤币红包"
                  onClick={() => setPacketOpen(true)}
                >
                  <Coins size={18} />
                </IconButton>
                <span className="composer-assurance">消息会保存在本地服务</span>
              </div>
              <AnimatePresence>
                {emoji && (
                  <motion.div
                    className="emoji-picker"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 5 }}
                  >
                    {[
                      "👋",
                      "✨",
                      "🌱",
                      "☀️",
                      "💚",
                      "😄",
                      "🥳",
                      "🤍",
                      "🙌",
                      "🍵",
                      "🌿",
                      "🫶",
                    ].map((item) => (
                      <button
                        type="button"
                        key={item}
                        onClick={() => void send(item, "emoji")}
                      >
                        {item}
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
              <div className="composer-input">
                <textarea
                  rows={1}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                  placeholder="写一条消息…"
                />
                <motion.button
                  className="send-action"
                  disabled={!draft.trim() || sending}
                  whileTap={{ scale: 0.9 }}
                  aria-label="发送消息"
                >
                  {sending ? <Spinner /> : <Send size={17} />}
                </motion.button>
              </div>
              <div className="composer-hint">
                <span>Enter 发送 · Shift + Enter 换行</span>
                <span>
                  GOOD CONVERSATIONS TAKE A LITTLE SPACE <Sparkles size={11} />
                </span>
              </div>
            </form>
          </>
        ) : (
          <div className="chat-empty">
            <div className="empty-halo" />
            <div className="empty-center">
              <span className="empty-logo">
                <MessageCircle size={26} />
              </span>
              <span className="eyebrow">A SPACE FOR GOOD CONVERSATIONS</span>
              <h2>
                所有好对话，
                <br />
                <em>都从现在开始。</em>
              </h2>
              <p>
                选择一个会话，或者和新朋友打声招呼。
                <br />
                这里总有一个刚刚好的位置。
              </p>
              <button className="button primary" onClick={onCompose}>
                <Plus size={17} /> 开始一段对话
              </button>
              <small>
                <i className="online-dot" />
                你的空间已准备就绪
              </small>
            </div>
            <span className="deco deco-left" />
            <span className="deco deco-right" />
          </div>
        )}
        {packetOpen && (
          <Modal
            title="发送坤币红包"
            description={
              active?.kind === "group"
                ? "给群里的朋友送上一点惊喜。"
                : "给朋友送上一点心意。"
            }
            onClose={() => setPacketOpen(false)}
          >
            <form className="form-stack packet-form" onSubmit={sendPacket}>
              <label>
                红包总金额
                <div className="amount-field">
                  <Coins size={17} />
                  <input
                    type="number"
                    min={active?.kind === "group" ? 2 : 1}
                    max={balance}
                    value={packetAmount}
                    onChange={(e) => setPacketAmount(e.target.value)}
                    placeholder="0"
                    required
                  />
                  <span>坤币</span>
                </div>
              </label>
              {active?.kind === "group" && (
                <p className="form-hint">
                  红包会平均分成最多 10 份，每人限领一次。
                </p>
              )}
              <div className="packet-balance">
                当前余额 <strong>{balance}</strong> 坤币
              </div>
              <button
                className="button primary"
                disabled={
                  packetSending ||
                  !packetAmount ||
                  Number(packetAmount) > balance
                }
              >
                {packetSending ? <Spinner /> : "确认发送"}{" "}
                <ArrowRight size={16} />
              </button>
            </form>
          </Modal>
        )}
      </section>
      <AnimatePresence>
        {settingsOpen && active && (
          <ConversationSettings
            active={active}
            user={user}
            muted={currentConversationMuted}
            onMutedChange={setCurrentConversationMuted}
            onClose={() => setSettingsOpen(false)}
            onCleared={() => setMessages([])}
            toast={toast}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {messageSearchOpen && (
          <Modal
            title="搜索聊天消息"
            description="搜索你参与的私聊和群聊内容。"
            onClose={() => setMessageSearchOpen(false)}
          >
            <form className="message-search-form" onSubmit={searchMessages}>
              <label className="search-field">
                <Search size={16} />
                <input
                  autoFocus
                  value={messageSearchTerm}
                  onChange={(event) => setMessageSearchTerm(event.target.value)}
                  placeholder="输入消息关键词"
                  maxLength={100}
                />
              </label>
              <button className="button primary" disabled={messageSearchBusy || !messageSearchTerm.trim()}>
                {messageSearchBusy ? <Spinner /> : <Search size={15} />} 搜索消息
              </button>
            </form>
            <div className="message-search-results" aria-live="polite">
              {messageSearchBusy ? (
                <div className="message-search-empty"><Spinner /> 正在搜索消息</div>
              ) : messageSearchResults.length ? (
                messageSearchResults.map((result) => {
                  const targetKind = result.groupId ? "group" : "user";
                  const targetId = targetKind === "group"
                    ? Number(result.groupId)
                    : Number(result.senderId === user.id ? result.receiverId : result.senderId);
                  const target = conversations.find((item) => item.kind === targetKind && item.id === targetId);
                  const group = targetKind === "group" ? groups.find((item) => item.id === targetId) : undefined;
                  const conversationName = target?.name || group?.name || (targetKind === "group" ? `群组 ${targetId}` : result.senderId === user.id ? `用户 ${targetId}` : result.senderNickname || `用户 ${targetId}`);
                  return (
                    <button type="button" className="message-search-result" key={result.id} onClick={() => openSearchResult(result)}>
                      <span className="message-search-result-top"><strong>{conversationName}</strong><time>{time(result.createdAt)}</time></span>
                      <span className="message-search-result-body">{messagePreview(result) === "[图片]" || messagePreview(result) === "[语音]" || messagePreview(result) === "[文件]" ? messagePreview(result) : result.content}</span>
                    </button>
                  );
                })
              ) : messageSearchTerm.trim() ? (
                <div className="message-search-empty">没有找到匹配的消息</div>
              ) : (
                <div className="message-search-empty">输入关键词，查找你参与的会话记录</div>
              )}
            </div>
          </Modal>
        )}
      </AnimatePresence>
    </div>
  );
}

function MessageBubble({
  message,
  mine,
  showName,
  name,
  index,
  onBalance,
  toast,
  conversations,
}: {
  message: Message;
  mine: boolean;
  showName: boolean;
  name: string;
  index: number;
  onBalance: (n: number) => void;
  toast: (message: string, error?: boolean) => void;
  conversations: Conversation[];
}) {
  const image =
    message.type === "image" ? mediaUrl(message.content) : undefined;
  const audio =
    message.type === "voice" ? mediaUrl(message.content) : undefined;
  const [busy, setBusy] = useState(false);
  const [grabbed, setGrabbed] = useState(false);
  const [forwardOpen, setForwardOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const grab = async () => {
    const id = Number(message.content);
    if (!Number.isInteger(id) || id < 1 || busy || grabbed) return;
    setBusy(true);
    try {
      const value: any = await api("/api/kunbi/redpacket/grab/" + id, {
        method: "POST",
      });
      if (typeof value.balance === "number") onBalance(value.balance);
      setGrabbed(true);
      toast(
        "领取成功，获得 " +
          Number(value.amount || 0).toLocaleString() +
          " 坤币",
      );
    } catch (e) {
      toast(errorMessage(e), true);
    } finally {
      setBusy(false);
    }
  };
  const forwardTo = async (conversation: Conversation) => {
    setActionBusy(true);
    try {
      await api("/api/messages/forward", {
        method: "POST",
        body: conversation.kind === "group"
          ? { message_id: message.id, group_id: conversation.id }
          : { message_id: message.id, receiver_id: conversation.id },
      });
      toast(`已转发到${conversation.name}`);
      setForwardOpen(false);
    } catch (error) {
      toast(errorMessage(error), true);
    } finally {
      setActionBusy(false);
    }
  };
  const report = async (event: FormEvent) => {
    event.preventDefault();
    const reason = reportReason.trim();
    if (!reason) return;
    setActionBusy(true);
    try {
      await api("/api/messages/report", { method: "POST", body: { message_id: message.id, reason } });
      toast("举报已提交，管理员会尽快处理");
      setReportOpen(false);
      setReportReason("");
    } catch (error) {
      toast(errorMessage(error), true);
    } finally {
      setActionBusy(false);
    }
  };
  return (
    <motion.div
      className={"message-line " + (mine ? "mine" : "")}
      data-message-id={message.id}
      layout
      initial={{ opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0 }}
      transition={{ delay: Math.min(index * 0.01, 0.1), ...spring }}
    >
      <div className={"message-card " + (mine ? "sent" : "received")}>
        {showName && !mine && (
          <strong className="message-author">{name}</strong>
        )}
        {image ? (
          <a href={image} target="_blank" rel="noreferrer">
            <img
              className="chat-image"
              src={image}
              alt="聊天图片"
              loading="lazy"
            />
          </a>
        ) : audio ? (
          <audio controls src={audio} />
        ) : message.type === "kunbi" ? (
          <div className="packet-message">
            <Coins size={18} />
            <strong>坤币红包</strong>
            {mine ? (
              <small>已发送 · 等待好运开启</small>
            ) : (
              <button
                type="button"
                disabled={busy || grabbed}
                onClick={() => void grab()}
              >
                {busy ? <Spinner /> : grabbed ? "已领取" : "打开看看好运"}
              </button>
            )}
          </div>
        ) : (
          <p>{message.content}</p>
        )}
        <time>{time(message.createdAt)}</time>
        <div className="message-action-row">
          <button type="button" onClick={() => setForwardOpen(true)} disabled={message.id < 1}>
            <Forward size={13} /> 转发
          </button>
          {!mine && (
            <button type="button" onClick={() => setReportOpen(true)} disabled={message.id < 1}>
              <Flag size={13} /> 举报
            </button>
          )}
        </div>
      </div>
      <AnimatePresence>
        {forwardOpen && (
          <Modal title="转发消息" description="选择要发送到的会话。" onClose={() => setForwardOpen(false)}>
            <div className="message-forward-list">
              {conversations.length ? conversations.map((conversation) => (
                <button type="button" key={`${conversation.kind}-${conversation.id}`} onClick={() => void forwardTo(conversation)} disabled={actionBusy}>
                  <Avatar name={conversation.name} src={conversation.avatar} group={conversation.kind === "group"} />
                  <span><strong>{conversation.name}</strong><small>{conversation.kind === "group" ? "群聊" : "私聊"}</small></span>
                  {actionBusy ? <Spinner /> : <ArrowRight size={16} />}
                </button>
              )) : <div className="message-search-empty">暂无可转发的会话</div>}
            </div>
          </Modal>
        )}
        {reportOpen && (
          <Modal title="举报这条消息" description="请说明原因，管理员将据此审核。" onClose={() => setReportOpen(false)}>
            <form className="message-report-form" onSubmit={report}>
              <label>举报原因<textarea autoFocus rows={4} maxLength={200} required value={reportReason} onChange={(event) => setReportReason(event.target.value)} placeholder="简要说明这条消息的问题" /></label>
              <div className="message-report-footer"><small>{reportReason.trim().length}/200</small><button className="button primary" disabled={actionBusy || !reportReason.trim()}>{actionBusy ? <Spinner /> : <Flag size={15} />} 提交举报</button></div>
            </form>
          </Modal>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
function ProfilePage({
  user,
  refresh,
  toast,
}: {
  user: User;
  refresh: () => Promise<void>;
  toast: (m: string, e?: boolean) => void;
}) {
  const [form, setForm] = useState<User>(user);
  const [saving, setSaving] = useState(false);
  const [password, setPassword] = useState({
    current_password: "",
    new_password: "",
  });
  const avatarInput = useRef<HTMLInputElement>(null);
  useEffect(() => setForm(user), [user]);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api("/api/auth/profile", {
        method: "POST",
        body: {
          nickname: form.nickname,
          signature: form.signature,
          location: form.location,
          gender: form.gender,
          birthday: form.birthday,
          email: form.email,
          phone: form.phone,
        },
      });
      await refresh();
      toast("个人资料已更新");
    } catch (e) {
      toast(errorMessage(e), true);
    } finally {
      setSaving(false);
    }
  };
  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api("/api/auth/password", {
        method: "POST",
        body: {
          current_password: password.current_password,
          new_password: password.new_password,
        },
      });
      setPassword({ current_password: "", new_password: "" });
      toast("密码已更新");
    } catch (e) {
      toast(errorMessage(e), true);
    }
  };
  const changeAvatar = async (image?: File) => {
    if (!image) return;
    try {
      await upload("/api/upload/avatar", image);
      await refresh();
      toast("头像已更新");
    } catch (e) {
      toast(errorMessage(e), true);
    }
  };
  return (
    <div className="content-page">
      <PageHeader
        eyebrow="YOUR PROFILE"
        title="个人资料"
        detail="用你喜欢的方式介绍自己。"
      />
      <div className="profile-layout">
        <section className="surface-card profile-card">
          <div className="profile-identity">
            <button
              onClick={() => avatarInput.current?.click()}
              className="avatar-change"
            >
              <Avatar
                name={form.nickname || form.username}
                src={form.avatar}
                size="large"
              />
              <span>
                <ImagePlus size={16} />
              </span>
            </button>
            <input
              ref={avatarInput}
              type="file"
              accept="image/*"
              className="hidden-input"
              onChange={(e) => {
                void changeAvatar(e.target.files?.[0]);
                e.currentTarget.value = "";
              }}
            />
            <div>
              <h2>{form.nickname || form.username}</h2>
              <p>@{form.username}</p>
              <span className="status-tag">
                <i className="online-dot" />
                {form.status === "online" ? "在线" : "已登录"}
              </span>
            </div>
          </div>
          <form className="form-stack profile-form" onSubmit={save}>
            <div className="input-grid">
              <label>
                显示名称
                <input
                  maxLength={32}
                  value={form.nickname || ""}
                  onChange={(e) =>
                    setForm({ ...form, nickname: e.target.value })
                  }
                />
              </label>
              <label>
                电子邮箱
                <input
                  type="email"
                  value={form.email || ""}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </label>
              <label>
                所在位置
                <input
                  maxLength={64}
                  value={form.location || ""}
                  onChange={(e) =>
                    setForm({ ...form, location: e.target.value })
                  }
                />
              </label>
              <label>
                生日
                <input
                  value={form.birthday || ""}
                  onChange={(e) =>
                    setForm({ ...form, birthday: e.target.value })
                  }
                  placeholder="YYYY-MM-DD"
                />
              </label>
              <label>
                联系电话
                <input
                  type="tel"
                  value={form.phone || ""}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </label>
              <label>
                性别
                <select
                  value={form.gender || "other"}
                  onChange={(e) => setForm({ ...form, gender: e.target.value })}
                >
                  <option value="other">暂不填写</option>
                  <option value="female">女性</option>
                  <option value="male">男性</option>
                </select>
              </label>
            </div>
            <label>
              个性签名
              <textarea
                rows={3}
                maxLength={200}
                value={form.signature || ""}
                onChange={(e) =>
                  setForm({ ...form, signature: e.target.value })
                }
                placeholder="写一句最近想说的话"
              />
            </label>
            <div className="form-footer">
              <small>账号创建于 {date(user.createdAt)}</small>
              <button className="button primary" disabled={saving}>
                {saving ? <Spinner /> : "保存资料"}
              </button>
            </div>
          </form>
        </section>
        <section className="surface-card password-card">
          <div className="card-heading">
            <span className="soft-icon">
              <LockKeyhole size={18} />
            </span>
            <div>
              <h3>登录安全</h3>
              <p>定期更新密码，保护你的账号。</p>
            </div>
          </div>
          <form className="form-stack" onSubmit={changePassword}>
            <label>
              当前密码
              <input
                type="password"
                autoComplete="current-password"
                required
                value={password.current_password}
                onChange={(e) =>
                  setPassword({ ...password, current_password: e.target.value })
                }
              />
            </label>
            <label>
              新密码
              <input
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={password.new_password}
                onChange={(e) =>
                  setPassword({ ...password, new_password: e.target.value })
                }
              />
            </label>
            <button className="button secondary">
              更新密码 <ArrowRight size={16} />
            </button>
          </form>
          <div className="security-tip">
            <Shield size={16} />
            账户数据保存在当前 FUCKCHAT 服务中。
          </div>
        </section>
        <AccountPreferences user={user} toast={toast} />
      </div>
    </div>
  );
}

function WalletPage({
  user,
  friends,
  balance,
  refresh,
  toast,
}: {
  user: User;
  friends: User[];
  balance: number;
  refresh: () => Promise<void>;
  toast: (m: string, e?: boolean) => void;
}) {
  const [transactions, setTransactions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [target, setTarget] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const data: any = await api("/api/kunbi/transactions?page_size=50");
      setTransactions(data.transactions || data.items || []);
    } catch (e) {
      toast(errorMessage(e), true);
    } finally {
      setLoading(false);
    }
  }, [toast]);
  useEffect(() => {
    void load();
  }, [load]);
  const transfer = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/kunbi/transfer", {
        method: "POST",
        body: {
          to_user_id: Number(target),
          amount: Number(amount),
          message: note,
        },
      });
      setAmount("");
      setNote("");
      await refresh();
      await load();
      toast("转账已完成");
    } catch (e) {
      toast(errorMessage(e), true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="content-page">
      <PageHeader
        eyebrow="A LITTLE SOMETHING TO SHARE"
        title="坤币"
        detail="记录每一次分享，也看看余额的来去。"
      />
      <div className="wallet-layout">
        <section className="wallet-hero">
          <div className="wallet-shimmer" />
          <div className="wallet-top">
            <span>AVAILABLE BALANCE</span>
            <span className="wallet-mark">
              <Coins size={14} /> KUNBI
            </span>
          </div>
          <div className="wallet-total">
            {Number(balance || user.kunbi || 0).toLocaleString()}
            <small>枚</small>
          </div>
          <div className="wallet-bottom">
            <span>属于 {user.nickname || user.username} 的小小余额</span>
            <span>
              所有转账即时到账 <ArrowUpRight size={14} />
            </span>
          </div>
        </section>
        <section className="surface-card transfer-card">
          <div className="card-heading">
            <span className="soft-icon">
              <ArrowUpRight size={18} />
            </span>
            <div>
              <h3>转给朋友</h3>
              <p>让一份好心情继续传递。</p>
            </div>
          </div>
          <form className="form-stack" onSubmit={transfer}>
            <label>
              选择好友
              <select
                required
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              >
                <option value="">选择一位朋友</option>
                {friends.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.nickname || f.username}
                  </option>
                ))}
              </select>
            </label>
            <label>
              转账数量
              <span className="amount-input">
                <Coins size={16} />
                <input
                  required
                  type="number"
                  min="1"
                  max={balance}
                  placeholder="0"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
                <small>坤币</small>
              </span>
            </label>
            <label>
              附上一句话
              <input
                maxLength={100}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="愿这一天多一点好事"
              />
            </label>
            <button
              className="button primary"
              disabled={
                busy ||
                !target ||
                !amount ||
                Number(amount) > (balance || user.kunbi || 0)
              }
            >
              {busy ? <Spinner /> : "确认转账"}
              <ArrowRight size={16} />
            </button>
          </form>
        </section>
        <section className="surface-card ledger-card">
          <div className="section-heading">
            <div>
              <span className="eyebrow">RECENT ACTIVITY</span>
              <h2>最近记录</h2>
            </div>
            <span className="count-label">{transactions.length} 条</span>
          </div>
          {loading ? (
            <div className="loading-state">
              <Spinner />
              正在整理记录…
            </div>
          ) : transactions.length === 0 ? (
            <Empty
              title="还没有交易记录"
              description="下一次分享会记录在这里。"
            />
          ) : (
            <div className="ledger-list">
              {transactions.map((t: any) => (
                <div className="ledger-row" key={t.id}>
                  <span
                    className={
                      "ledger-symbol " +
                      (t.direction === "in" ? "credit" : "debit")
                    }
                  >
                    {t.direction === "in" ? (
                      <ArrowDownLeft size={17} />
                    ) : (
                      <ArrowUpRight size={17} />
                    )}
                  </span>
                  <span className="ledger-description">
                    <strong>{t.message || "坤币转账"}</strong>
                    <small>
                      {t.direction === "in"
                        ? "来自 " + (t.senderNickname || "朋友")
                        : "发送给 " + (t.receiverNickname || "朋友")}{" "}
                      · {date(t.createdAt)}
                    </small>
                  </span>
                  <b className={t.direction === "in" ? "positive" : ""}>
                    {t.direction === "in" ? "+" : "−"}
                    {Number(t.amount).toLocaleString()}
                  </b>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function InboxPage({
  notifications,
  requests,
  refresh,
  toast,
}: {
  notifications: Notice[];
  requests: FriendRequest[];
  refresh: () => Promise<void>;
  toast: (m: string, e?: boolean) => void;
}) {
  const [tab, setTab] = useState<"notifications" | "requests">("notifications");
  const [busy, setBusy] = useState<number | null>(null);
  const read = async (id?: number) => {
    try {
      await api("/api/notifications/read", {
        method: "POST",
        body: id ? { id } : {},
      });
      await refresh();
    } catch (e) {
      toast(errorMessage(e), true);
    }
  };
  const respond = async (id: number, action: "accept" | "reject") => {
    setBusy(id);
    try {
      await api("/api/friends/respond", {
        method: "POST",
        body: { request_id: id, action },
      });
      await refresh();
      toast(action === "accept" ? "已添加为好友" : "已拒绝申请");
    } catch (e) {
      toast(errorMessage(e), true);
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="content-page">
      <PageHeader
        eyebrow="STAY IN THE LOOP"
        title="收件箱"
        detail="通知和好友申请都收在这里。"
        action={
          <button
            className="button secondary small-button"
            onClick={() =>
              tab === "notifications" ? void read() : void refresh()
            }
          >
            {tab === "notifications" ? (
              <>
                <CheckCheck size={15} /> 全部已读
              </>
            ) : (
              <>
                <Activity size={15} /> 刷新
              </>
            )}
          </button>
        }
      />
      <div className="inbox-layout">
        <section className="surface-card inbox-nav">
          <button
            className={tab === "notifications" ? "selected" : ""}
            onClick={() => setTab("notifications")}
          >
            <Bell size={17} />
            通知
            <span>{notifications.filter((n) => !n.isRead).length || ""}</span>
          </button>
          <button
            className={tab === "requests" ? "selected" : ""}
            onClick={() => setTab("requests")}
          >
            <Users size={17} />
            好友申请<span>{requests.length || ""}</span>
          </button>
          <div className="inbox-note">
            <span className="soft-icon">
              <Heart size={16} />
            </span>
            <strong>每一次连接都值得</strong>
            <p>在这里回应朋友的邀请，也不会错过重要消息。</p>
          </div>
        </section>
        <section className="surface-card inbox-content">
          {tab === "notifications" ? (
            notifications.length === 0 ? (
              <Empty
                title="收件箱很安静"
                description="新消息和系统通知会出现在这里。"
              />
            ) : (
              <div>
                {notifications.map((n) => (
                  <motion.article
                    layout
                    key={n.id}
                    className={"notice-row " + (!n.isRead ? "unread" : "")}
                  >
                    <span className="notice-icon">
                      {n.type === "system" ? (
                        <Sparkles size={18} />
                      ) : n.type.includes("friend") ? (
                        <Users size={18} />
                      ) : (
                        <Bell size={18} />
                      )}
                    </span>
                    <div className="notice-copy">
                      <div>
                        <h3>{n.title}</h3>
                        <small>{date(n.createdAt)}</small>
                      </div>
                      <p>{n.content}</p>
                    </div>
                    {!n.isRead && (
                      <button
                        className="mark-read"
                        aria-label="标记为已读"
                        onClick={() => void read(n.id)}
                      >
                        <Check size={15} />
                      </button>
                    )}
                  </motion.article>
                ))}
              </div>
            )
          ) : requests.length === 0 ? (
            <Empty
              title="暂时没有好友申请"
              description="有人想和你成为朋友时，会出现在这里。"
            />
          ) : (
            <div>
              {requests.map((r) => (
                <article className="request-row" key={r.id}>
                  <Avatar name={r.nickname || r.username} src={r.avatar} />
                  <div className="request-info">
                    <strong>
                      {r.nickname || r.username}
                      <small>@{r.username}</small>
                    </strong>
                    <p>{r.message || "想和你成为朋友。"}</p>
                    <small>{date(r.createdAt)}</small>
                  </div>
                  <div className="request-buttons">
                    <button
                      className="button secondary small-button"
                      disabled={busy === r.id}
                      onClick={() => void respond(r.id, "reject")}
                    >
                      稍后
                    </button>
                    <button
                      className="button primary small-button"
                      disabled={busy === r.id}
                      onClick={() => void respond(r.id, "accept")}
                    >
                      {busy === r.id ? <Spinner /> : <Check size={14} />}接受
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function ComposeModal({
  users,
  friendIds,
  groups,
  close,
  start,
  toast,
}: {
  users: Conversation[];
  friendIds: Set<number>;
  groups: Group[];
  close: () => void;
  start: (id: number, kind: "user" | "group", name?: string) => void;
  toast: (m: string, e?: boolean) => void;
}) {
  const [tab, setTab] = useState<"people" | "groups">("people");
  const [term, setTerm] = useState("");
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [requestingId, setRequestingId] = useState<number | null>(null);
  const [requestedIds, setRequestedIds] = useState<number[]>([]);
  const people = users.filter((u) =>
    u.name.toLowerCase().includes(term.toLowerCase()),
  );
  const create = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const data: any = await api("/api/chat/groups", {
        method: "POST",
        body: { name, description },
      });
      toast("群组已创建");
      start(data.groupId, "group", name);
    } catch (e) {
      toast(errorMessage(e), true);
    } finally {
      setBusy(false);
    }
  };
  const sendFriendRequest = async (targetId: number) => {
    setRequestingId(targetId);
    try {
      await api("/api/friends/request", {
        method: "POST",
        body: { friend_id: targetId },
      });
      setRequestedIds((current) => [...current, targetId]);
      toast("好友申请已发送");
    } catch (e) {
      toast(errorMessage(e), true);
    } finally {
      setRequestingId(null);
    }
  };
  return (
    <Modal
      title={creating ? "创建一个群组" : "开始一段对话"}
      description={
        creating
          ? "创建你的新空间，邀请朋友一起加入。"
          : "选择一位朋友，或者打开你的群聊。"
      }
      onClose={close}
    >
      <div className="modal-tabs">
        <button
          className={tab === "people" ? "selected" : ""}
          onClick={() => setTab("people")}
        >
          <Users size={15} />
          好友
        </button>
        <button
          className={tab === "groups" ? "selected" : ""}
          onClick={() => setTab("groups")}
        >
          <MessageCircle size={15} />
          群组
        </button>
        <button className="modal-create" onClick={() => setCreating(!creating)}>
          <Plus size={15} />
          {creating ? "选择会话" : "创建群组"}
        </button>
      </div>
      {creating ? (
        <form className="form-stack create-group-form" onSubmit={create}>
          <label>
            群名称
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={64}
              placeholder="给这个空间一个名字"
              required
            />
          </label>
          <label>
            群介绍
            <textarea
              rows={3}
              maxLength={200}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="这里会聊些什么？"
            />
          </label>
          <button className="button primary" disabled={busy}>
            {busy ? <Spinner /> : "创建群组"}
            <ArrowRight size={16} />
          </button>
        </form>
      ) : (
        <>
          <label className="search-field modal-search">
            <Search size={16} />
            <input
              autoFocus
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="搜索名字"
            />
          </label>
          <div className="compose-results">
            {tab === "people" ? (
              people.length === 0 ? (
                <Empty
                  title="暂时没有在线用户"
                  description="有朋友上线时会显示在这里。"
                />
              ) : (
                people.map((p) => (
                  <div className="compose-person-row" key={p.id}>
                    <button
                      className="compose-user-main"
                      onClick={() => start(p.id, "user")}
                    >
                      <Avatar name={p.name} src={p.avatar} />
                      <span>
                        <strong>{p.name}</strong>
                        <small>{p.subtitle || "朋友"}</small>
                      </span>
                      <ArrowRight size={16} />
                    </button>
                    {!friendIds.has(p.id) && (
                      <button
                        className="compose-add-friend"
                        aria-label={`向 ${p.name} 发送好友申请`}
                        title={
                          requestedIds.includes(p.id) ? "申请已发送" : "添加好友"
                        }
                        disabled={
                          requestingId === p.id || requestedIds.includes(p.id)
                        }
                        onClick={() => void sendFriendRequest(p.id)}
                      >
                        {requestingId === p.id ? (
                          <Spinner />
                        ) : requestedIds.includes(p.id) ? (
                          <Check size={16} />
                        ) : (
                          <UserPlus size={16} />
                        )}
                      </button>
                    )}
                  </div>
                ))
              )
            ) : groups.length === 0 ? (
              <Empty
                title="还没有群组"
                description="创建一个空间，和朋友一起聊。"
              />
            ) : (
              groups
                .filter((g) =>
                  g.name.toLowerCase().includes(term.toLowerCase()),
                )
                .map((g) => (
                  <button
                    className="compose-user"
                    key={g.id}
                    onClick={() => start(g.id, "group")}
                  >
                    <Avatar name={g.name} group />
                    <span>
                      <strong>{g.name}</strong>
                      <small>{g.memberCount || 0} 位成员</small>
                    </span>
                    <ArrowRight size={16} />
                  </button>
                ))
            )}
          </div>
        </>
      )}
    </Modal>
  );
}

function QuickSearch({
  users,
  groups,
  term,
  setTerm,
  close,
  start,
  navigate,
}: {
  users: Conversation[];
  groups: Group[];
  term: string;
  setTerm: (s: string) => void;
  close: () => void;
  start: (id: number, kind: "user" | "group", name?: string) => void;
  navigate: (p: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [close]);
  const people = users
    .filter((u) => u.name.toLowerCase().includes(term.toLowerCase()))
    .slice(0, 5);
  const rooms = groups
    .filter((g) => g.name.toLowerCase().includes(term.toLowerCase()))
    .slice(0, 3);
  return (
    <motion.div
      className="quick-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={(e) => e.currentTarget === e.target && close()}
    >
      <motion.div
        className="quick-modal"
        initial={{ opacity: 0, y: -12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -8 }}
        transition={spring}
      >
        <div className="quick-search">
          <Search size={19} />
          <input
            ref={input}
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="搜索对话、朋友、页面…"
          />
          <kbd>ESC</kbd>
        </div>
        <div className="quick-items">
          {term ? (
            <>
              {people.map((p) => (
                <button
                  key={"u" + p.id}
                  onClick={() => {
                    close();
                    start(p.id, "user");
                  }}
                >
                  <Avatar name={p.name} src={p.avatar} size="small" />
                  <span>
                    {p.name}
                    <small>用户 · {p.subtitle}</small>
                  </span>
                  <ArrowRight size={15} />
                </button>
              ))}
              {rooms.map((g) => (
                <button
                  key={"g" + g.id}
                  onClick={() => {
                    close();
                    start(g.id, "group");
                  }}
                >
                  <Avatar name={g.name} group size="small" />
                  <span>
                    {g.name}
                    <small>群组 · {g.memberCount || 0} 位成员</small>
                  </span>
                  <ArrowRight size={15} />
                </button>
              ))}
              {people.length + rooms.length === 0 && (
                <p className="quick-none">没有找到结果</p>
              )}
            </>
          ) : (
            <>
              {[
                { path: "/chat", label: "消息", Icon: MessageCircle },
                { path: "/mail", label: "收件箱", Icon: Inbox },
                { path: "/wallet", label: "坤币", Icon: Wallet },
                { path: "/profile", label: "个人资料", Icon: Settings2 },
              ].map((p) => (
                <button
                  key={p.path}
                  onClick={() => {
                    close();
                    navigate(p.path);
                  }}
                >
                  <span className="quick-icon">
                    <p.Icon size={16} />
                  </span>
                  <span>
                    {p.label}
                    <small>打开页面</small>
                  </span>
                  <kbd>↵</kbd>
                </button>
              ))}
            </>
          )}
        </div>
        <div className="quick-footer">
          <span>
            <Command size={13} /> K 搜索
          </span>
          <span>轻一点，慢慢聊</span>
        </div>
      </motion.div>
    </motion.div>
  );
}

function PageHeader({
  eyebrow,
  title,
  detail,
  action,
}: {
  eyebrow: string;
  title: string;
  detail: string;
  action?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{detail}</p>
      </div>
      {action}
    </header>
  );
}
function AboutPage() {
  return (
    <div className="content-page about-page">
      <PageHeader
        eyebrow="A LITTLE CLOSER, EVERY DAY"
        title="让交流，回到自然的样子。"
        detail="为同一片网络下的你我，创造一个专注、轻盈、有温度的聊天空间。"
      />
      <div className="about-grid">
        {[
          {
            Icon: MessageCircle,
            title: "连接，即刻发生",
            body: "私聊、群聊与实时消息，让灵感在同一个空间里流动。",
          },
          {
            Icon: Sparkles,
            title: "让互动自然一点",
            body: "恰到好处的动效和清晰反馈，让每次交流多一点从容。",
          },
          {
            Icon: Shield,
            title: "掌握自己的空间",
            body: "部署在你的局域网，让数据和日常对话留在熟悉的环境里。",
          },
        ].map((card) => (
          <article className="surface-card about-card" key={card.title}>
            <span className="soft-icon">
              <card.Icon size={19} />
            </span>
            <h2>{card.title}</h2>
            <p>{card.body}</p>
          </article>
        ))}
      </div>
      <div className="about-signature">
        <Brand />
        <span>
          FUCKCHAT 3.0 · 本项目已由 Codex 重构
          <br />
          动画 Motion · 图标 Lucide · 视觉参考 Linear / Radix Colors
        </span>
      </div>
    </div>
  );
}

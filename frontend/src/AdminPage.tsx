import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  Activity, ArrowDown, ArrowUp, Bell, Check, ChevronLeft, ChevronRight, Coins, Database, HardDrive, MessageCircle, RefreshCw, Search, Settings2, Shield, Sparkles, Users,
} from "lucide-react";
import { api, date, errorMessage, type User } from "./lib/api";
import { Avatar, Empty, Modal, Spinner } from "./ui";
import "./admin-reports.css";

type Toast = (message: string, error?: boolean) => void;
type Tab = "overview" | "users" | "groups" | "reports" | "logs" | "database" | "settings";
type AdminUser = Pick<User, "id" | "username" | "nickname" | "avatar" | "status" | "kunbi" | "createdAt" | "created_at" | "isAdmin"> & { is_admin?: boolean };
type PageInfo = { page: number; page_size: number; total: number; pages: number };
type LogItem = { id: number; type: string; content: string; userId?: number; user_id?: number; username?: string; createdAt?: string; created_at?: string };
type Backup = { id: string; name: string; filename: string; size?: number; sizeHuman?: string; createdAt?: string; created_at?: string; type?: string };
type Settings = Record<string, Record<string, unknown>>;
type Report = {
  id: number;
  messageId?: number;
  messageContent?: string;
  message_content?: string;
  reporterId?: number;
  reporterNickname?: string;
  reporterUsername?: string;
  reporter_name?: string;
  reason?: string;
  status?: "pending" | "resolved" | "dismissed" | string;
  createdAt?: string;
  created_at?: string;
  reviewNote?: string;
};

const pageSize = 20;
const logPageSize = 30;
const tabLabels: Record<Tab, string> = { overview: "总览", users: "用户", groups: "群组", reports: "举报", logs: "系统日志", database: "数据库", settings: "系统设置" };

export default function AdminPage({ toast, currentUserId }: { toast: Toast; currentUserId?: number }) {
  const [tab, setTab] = useState<Tab>("overview");
  const [stats, setStats] = useState<any>({});
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [groups, setGroups] = useState<any[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [reportPage, setReportPage] = useState(1);
  const [reportPagination, setReportPagination] = useState<PageInfo>({ page: 1, page_size: pageSize, total: 0, pages: 0 });
  const [reportNotes, setReportNotes] = useState<Record<number, string>>({});
  const [logs, setLogs] = useState<LogItem[]>([]);
  const [settings, setSettings] = useState<Settings>({});
  const [dbInfo, setDbInfo] = useState<any>({});
  const [dbTables, setDbTables] = useState<any[]>([]);
  const [backups, setBackups] = useState<Backup[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [userPage, setUserPage] = useState(1);
  const [logPage, setLogPage] = useState(1);
  const [userPagination, setUserPagination] = useState<PageInfo>({ page: 1, page_size: pageSize, total: 0, pages: 0 });
  const [logPagination, setLogPagination] = useState<PageInfo>({ page: 1, page_size: logPageSize, total: 0, pages: 0 });
  const [searchInput, setSearchInput] = useState("");
  const [userKeyword, setUserKeyword] = useState("");
  const [logTypeInput, setLogTypeInput] = useState("");
  const [logType, setLogType] = useState("");
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [editNickname, setEditNickname] = useState("");
  const [coinTarget, setCoinTarget] = useState<AdminUser | null>(null);
  const [coinDelta, setCoinDelta] = useState("");
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [notifyTitle, setNotifyTitle] = useState("系统通知");
  const [notifyContent, setNotifyContent] = useState("");
  const [notifyTarget, setNotifyTarget] = useState<"all" | "user" | "group">("all");
  const [notifyTargetId, setNotifyTargetId] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setUserPage(1);
      setUserKeyword(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === "overview") {
        setStats(await api("/api/admin/stats"));
      } else if (tab === "users") {
        const query = new URLSearchParams({ page: String(userPage), page_size: String(pageSize) });
        if (userKeyword) query.set("keyword", userKeyword);
        const result: any = await api(`/api/admin/users?${query}`);
        setUsers(result.users || result.items || []);
        setUserPagination(result.pagination || { page: userPage, page_size: pageSize, total: 0, pages: 0 });
      } else if (tab === "groups") {
        const result: any = await api("/api/admin/groups?page=1&page_size=100");
        setGroups(result.groups || result.items || []);
      } else if (tab === "reports") {
        const query = new URLSearchParams({ page: String(reportPage), page_size: String(pageSize) });
        const result: any = await api(`/api/admin/reported-messages?${query}`);
        const items = result.reports || result.reportedMessages || result.items || [];
        setReports(items);
        setReportPagination(result.pagination || { page: reportPage, page_size: pageSize, total: 0, pages: 0 });
      } else if (tab === "logs") {
        const query = new URLSearchParams({ page: String(logPage), page_size: String(logPageSize) });
        if (logType) query.set("type", logType);
        const result: any = await api(`/api/admin/logs?${query}`);
        setLogs(result.logs || result.items || []);
        setLogPagination(result.pagination || { page: logPage, page_size: logPageSize, total: 0, pages: 0 });
      } else if (tab === "database") {
        const [info, tables, backupsResult]: any[] = await Promise.all([
          api("/api/admin/database/info"),
          api("/api/admin/database/tables"),
          api("/api/admin/database/backups"),
        ]);
        setDbInfo(info);
        setDbTables(tables.tables || []);
        setBackups(backupsResult.backups || []);
      } else if (tab === "settings") {
        setSettings((await api("/api/admin/settings")) as Settings);
      }
    } catch (error) {
      toast(errorMessage(error), true);
    } finally {
      setLoading(false);
    }
  }, [tab, userPage, userKeyword, reportPage, logPage, logType, toast]);

  useEffect(() => { void load(); }, [load]);

  const remove = async (kind: "users" | "groups", id: number, label: string) => {
    if (!window.confirm(`确定删除${kind === "users" ? "用户" : "群组"}「${label}」？此操作不可撤销。`)) return;
    setBusyKey(`${kind}-${id}`);
    try {
      await api(`/api/admin/${kind}/${id}`, { method: "DELETE" });
      await load();
      toast(kind === "users" ? "用户已删除" : "群组已删除");
    } catch (error) { toast(errorMessage(error), true); }
    finally { setBusyKey(null); }
  };

  const toggleBan = async (user: AdminUser) => {
    if (user.id === currentUserId) { toast("不能封禁当前管理员账号", true); return; }
    const nextStatus = user.status === "banned" ? "offline" : "banned";
    const action = nextStatus === "banned" ? "封禁" : "解除封禁";
    if (!window.confirm(`确定${action} @${user.username}？`)) return;
    setBusyKey(`ban-${user.id}`);
    try {
      await api(`/api/admin/users/${user.id}`, { method: "PUT", body: { status: nextStatus } });
      await load();
      toast(nextStatus === "banned" ? "账号已封禁，当前会话已失效" : "已解除封禁，账号将以离线状态恢复");
    } catch (error) { toast(errorMessage(error), true); }
    finally { setBusyKey(null); }
  };

  const saveNickname = async (event: FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    const nickname = editNickname.trim();
    if (!nickname || nickname.length > 32) { toast("昵称需要为 1–32 个字符", true); return; }
    setBusyKey(`edit-${editing.id}`);
    try {
      await api(`/api/admin/users/${editing.id}`, { method: "PUT", body: { nickname } });
      setEditing(null);
      await load();
      toast("用户昵称已更新");
    } catch (error) { toast(errorMessage(error), true); }
    finally { setBusyKey(null); }
  };

  const adjustCoins = async (event: FormEvent) => {
    event.preventDefault();
    if (!coinTarget) return;
    const delta = Number(coinDelta);
    const current = Number(coinTarget.kunbi || 0);
    const next = current + delta;
    if (!Number.isSafeInteger(delta) || delta === 0) { toast("请输入非零整数", true); return; }
    if (next < 0 || next > 1_000_000_000) { toast("调整后余额需在 0 至 1,000,000,000 之间", true); return; }
    setBusyKey(`coins-${coinTarget.id}`);
    try {
      // 现有 PUT 契约接受最终 kunbi 余额；先按当前列表余额计算，再刷新确认服务端结果。
      await api(`/api/admin/users/${coinTarget.id}`, { method: "PUT", body: { kunbi: next } });
      setCoinTarget(null);
      setCoinDelta("");
      await load();
      toast(`余额已调整为 ${next.toLocaleString()}`);
    } catch (error) { toast(errorMessage(error), true); }
    finally { setBusyKey(null); }
  };

  const createBackup = async () => {
    setBusyKey("backup");
    try {
      const result: any = await api("/api/admin/database/backup", { method: "POST" });
      await load();
      toast(`备份已创建：${result.name || "完成"}`);
    } catch (error) { toast(errorMessage(error), true); }
    finally { setBusyKey(null); }
  };

  const optimizeDatabase = async () => {
    if (!window.confirm("将执行 VACUUM 和 ANALYZE，可能会短暂占用数据库。继续吗？")) return;
    setBusyKey("optimize");
    try { await api("/api/admin/database/optimize", { method: "POST" }); await load(); toast("数据库优化完成"); }
    catch (error) { toast(errorMessage(error), true); }
    finally { setBusyKey(null); }
  };

  const sendNotification = async (event: FormEvent) => {
    event.preventDefault();
    const content = notifyContent.trim();
    if (!content || content.length > 500) { toast("通知内容需要为 1–500 个字符", true); return; }
    const body: Record<string, unknown> = { title: notifyTitle.trim() || "系统通知", content, target_type: notifyTarget };
    if (notifyTarget !== "all") {
      const id = Number(notifyTargetId);
      if (!Number.isInteger(id) || id < 1) { toast("请输入有效的用户或群组 ID", true); return; }
      body.target_id = id;
    }
    setBusyKey("notification");
    try {
      const result: any = await api("/api/admin/notification", { method: "POST", body });
      setNotifyOpen(false); setNotifyContent(""); setNotifyTargetId("");
      toast(`通知已发送给 ${result.recipients ?? 0} 位用户`);
    } catch (error) { toast(errorMessage(error), true); }
    finally { setBusyKey(null); }
  };

  const applyLogFilter = () => { setLogPage(1); setLogType(logTypeInput.trim()); };

  const reviewReport = async (report: Report, status: "resolved" | "dismissed") => {
    const note = (reportNotes[report.id] || "").trim();
    setBusyKey(`report-${report.id}`);
    try {
      await api(`/api/admin/reported-messages/${report.id}/review`, {
        method: "POST",
        body: { status, note },
      });
      setReportNotes((current) => ({ ...current, [report.id]: "" }));
      await load();
      toast(status === "resolved" ? "举报已标记为已处理" : "举报已驳回");
    } catch (error) {
      toast(errorMessage(error), true);
    } finally {
      setBusyKey(null);
    }
  };
  const summaryCards = useMemo(() => [
    { label: "注册用户", value: stats.totalUsers ?? stats.user_count, Icon: Users },
    { label: "当前在线", value: stats.onlineUsers ?? stats.online_user_count, Icon: Activity },
    { label: "群组总数", value: stats.totalGroups ?? stats.group_count, Icon: MessageCircle },
    { label: "累计消息", value: stats.totalMessages ?? stats.message_count, Icon: Sparkles },
  ], [stats]);

  return (
    <div className="content-page">
      <header className="page-header">
        <div><span className="eyebrow">SYSTEM OVERVIEW</span><h1>管理后台</h1><p>管理用户、数据和系统运行状态。</p></div>
        <button className="button secondary small-button" onClick={() => void load()} disabled={loading}><RefreshCw size={15} className={loading ? "spin" : ""} />刷新</button>
      </header>
      <nav className="admin-tabs" aria-label="管理模块">
        {(Object.keys(tabLabels) as Tab[]).map((item) => <button key={item} className={tab === item ? "selected" : ""} onClick={() => setTab(item)}>{tabLabels[item]}</button>)}
        <button className="broadcast-button" onClick={() => setNotifyOpen(true)}><Bell size={15} />发送通知</button>
      </nav>

      {loading ? <div className="loading-state admin-loading"><Spinner />正在读取管理数据…</div> : (
        <>
          {tab === "overview" && <Overview stats={stats} cards={summaryCards} />}
          {tab === "users" && <section className="admin-workspace" style={{ display: "grid", gap: 12 }}>
            <div className="admin-toolbar surface-card" style={styles.toolbar}>
              <div><h2>用户管理</h2><p>编辑公开昵称、调整坤币或管理账号状态。</p></div>
              <label className="search-field admin-search"><Search size={16} /><input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="搜索昵称或账号" /></label>
            </div>
            <DataTable title="用户列表" description={`共 ${userPagination.total} 个账号`} columns={["用户", "账号", "坤币", "状态", "加入时间", "管理"]} rows={users.map((user) => [
              <span className="table-user"><Avatar name={user.nickname || user.username} src={user.avatar} size="small" />{user.nickname || user.username}</span>,
              `@${user.username}`, Number(user.kunbi || 0).toLocaleString(), <Status user={user} />, date(user.createdAt || user.created_at),
              <span className="admin-row-actions" style={styles.rowActions}>
                <button className="button secondary small-button" onClick={() => { setEditing(user); setEditNickname(user.nickname || user.username); }}>编辑</button>
                <button className="button secondary small-button" onClick={() => { setCoinTarget(user); setCoinDelta(""); }}><Coins size={14} />调整</button>
                <button className={user.status === "banned" ? "button secondary small-button" : "table-delete"} disabled={busyKey === `ban-${user.id}` || user.id === currentUserId || (user.isAdmin ?? user.is_admin)} title={user.id === currentUserId ? "不能操作当前账号" : (user.isAdmin ?? user.is_admin) ? "不能封禁管理员账号" : ""} onClick={() => void toggleBan(user)}>{busyKey === `ban-${user.id}` ? <Spinner /> : user.status === "banned" ? "解除封禁" : "封禁"}</button>
                {!user.isAdmin && !user.is_admin && user.id !== currentUserId && <button className="table-delete" disabled={busyKey === `users-${user.id}`} onClick={() => void remove("users", user.id, user.nickname || user.username)}>删除</button>}
              </span>,
            ])} />
            <Pager page={userPage} pages={userPagination.pages} total={userPagination.total} onChange={setUserPage} />
          </section>}
          {tab === "groups" && <DataTable title="群组管理" description="查看群组规模并管理已创建的空间。" columns={["群组", "创建者", "成员", "创建时间", ""]} rows={groups.map((group) => [group.name, group.creatorNickname || "—", group.memberCount ?? group.member_count, date(group.createdAt || group.created_at), <button className="table-delete" disabled={busyKey === `groups-${group.id}`} onClick={() => void remove("groups", group.id, group.name)}>{busyKey === `groups-${group.id}` ? <Spinner /> : "删除"}</button>])} />}
          {tab === "reports" && <section className="admin-reports-workspace">
            <div className="admin-toolbar surface-card" style={styles.toolbar}>
              <div><h2>消息举报</h2><p>查看举报原因与被举报消息，记录处理结论和备注。</p></div>
              <span className="admin-report-count">共 {reportPagination.total} 条</span>
            </div>
            {reports.length === 0 ? <div className="surface-card admin-reports-empty"><Empty title="暂无举报" description="新提交的消息举报会显示在这里。" /></div> : <div className="admin-reports-list">
              {reports.map((report) => {
                const status = report.status || "pending";
                const statusLabel = status === "resolved" ? "已处理" : status === "dismissed" ? "已驳回" : "待处理";
                const reporter = report.reporterNickname || report.reporter_name || report.reporterUsername || `用户 ${report.reporterId ?? "—"}`;
                const message = report.messageContent || report.message_content || "消息快照不可用";
                const isPending = status === "pending" || status === "open";
                const busy = busyKey === `report-${report.id}`;
                return <article className="surface-card admin-report-card" key={report.id}>
                  <div className="admin-report-topline">
                    <div><span className={`admin-report-status status-${status}`}>{statusLabel}</span><span className="admin-report-reason">{report.reason || "未填写原因"}</span></div>
                    <time>{date(report.createdAt || report.created_at)}</time>
                  </div>
                  <div className="admin-report-reporter"><Shield size={14} />{reporter}{report.reporterUsername && report.reporterNickname && <small>@{report.reporterUsername}</small>}{report.messageId && <small>消息 #{report.messageId}</small>}</div>
                  <blockquote className="admin-reported-message">{message}</blockquote>
                  {report.reviewNote && <p className="admin-report-review-note"><strong>处理备注：</strong>{report.reviewNote}</p>}
                  {isPending ? <div className="admin-report-review">
                    <label><span>处理备注 <small>选填</small></span><textarea rows={2} maxLength={500} value={reportNotes[report.id] || ""} onChange={(event) => setReportNotes((current) => ({ ...current, [report.id]: event.target.value }))} placeholder="记录核查结果或驳回理由" /></label>
                    <div><button className="button secondary small-button" disabled={busy} onClick={() => void reviewReport(report, "dismissed")}>{busy ? <Spinner /> : "驳回举报"}</button><button className="button primary small-button" disabled={busy} onClick={() => void reviewReport(report, "resolved")}>{busy ? <Spinner /> : <Check size={14} />}标记已处理</button></div>
                  </div> : <p className="admin-report-closed">此举报已进入处理记录。</p>}
                </article>;
              })}
            </div>}
            <Pager page={reportPage} pages={reportPagination.pages} total={reportPagination.total} onChange={setReportPage} />
          </section>}
          {tab === "logs" && <section className="admin-workspace" style={{ display: "grid", gap: 12 }}>
            <div className="admin-toolbar surface-card" style={styles.toolbar}>
              <div><h2>系统日志</h2><p>日志仅提供查看和筛选，不提供删除操作。</p></div>
              <form className="admin-filter" style={styles.filter} onSubmit={(event) => { event.preventDefault(); applyLogFilter(); }}><input value={logTypeInput} onChange={(event) => setLogTypeInput(event.target.value)} placeholder="按事件类型筛选，如 ADMIN" aria-label="日志类型筛选" /><button className="button secondary small-button" type="submit"><Search size={14} />筛选</button>{logType && <button className="button secondary small-button" type="button" onClick={() => { setLogTypeInput(""); setLogType(""); setLogPage(1); }}>清除</button>}</form>
            </div>
            <DataTable title="审计记录" description={`${logPagination.total} 条记录${logType ? ` · 类型 ${logType}` : ""}`} columns={["类型", "事件", "用户", "时间"]} rows={logs.map((log) => [log.type, log.content, log.username || `用户 ${log.userId || log.user_id || "—"}`, date(log.createdAt || log.created_at)])} />
            <Pager page={logPage} pages={logPagination.pages} total={logPagination.total} onChange={setLogPage} />
          </section>}
          {tab === "database" && <section className="admin-workspace" style={{ display: "grid", gap: 14 }}>
            <div className="stats-grid">
              <StatCard label="数据库大小" value={dbInfo.sizeHuman || formatBytes(dbInfo.size)} Icon={Database} />
              <StatCard label="数据表" value={dbInfo.tableCount ?? dbInfo.table_count ?? dbTables.length} Icon={HardDrive} />
              <StatCard label="记录总数" value={Number(dbInfo.total_count || 0).toLocaleString()} Icon={Activity} />
              <StatCard label="最近备份" value={dbInfo.last_backup ? date(dbInfo.last_backup) : "暂无"} Icon={Shield} />
            </div>
            <div className="admin-db-actions" style={styles.dbActions}><button className="button primary" disabled={busyKey === "backup"} onClick={() => void createBackup()}>{busyKey === "backup" ? <Spinner /> : <HardDrive size={16} />}创建数据库备份</button><button className="button secondary" disabled={busyKey === "optimize"} onClick={() => void optimizeDatabase()}>{busyKey === "optimize" ? <Spinner /> : <RefreshCw size={16} />}优化数据库</button><span>备份按服务端保留策略自动清理旧文件。</span></div>
            <div className="admin-db-grid" style={styles.dbGrid}><DataTable title="数据表" description="只展示表名和当前行数。" columns={["表名", "记录数"]} rows={dbTables.map((table) => [table.name, Number(table.rows ?? table.row_count ?? 0).toLocaleString()])} /><DataTable title="备份记录" description="最近创建的数据库备份。" columns={["文件", "大小", "创建时间"]} rows={backups.map((backup) => [backup.name || backup.filename, backup.sizeHuman || formatBytes(backup.size), date(backup.createdAt || backup.created_at)])} /></div>
          </section>}
          {tab === "settings" && <SettingsPanel settings={settings} />}
        </>
      )}

      {editing && <Modal title="编辑用户" description={`更新 @${editing.username} 的显示名称`} onClose={() => setEditing(null)}><form className="form-stack admin-modal-form" style={styles.modalForm} onSubmit={(event) => void saveNickname(event)}><label>显示名称<input maxLength={32} autoFocus value={editNickname} onChange={(event) => setEditNickname(event.target.value)} /></label><div className="admin-modal-actions" style={styles.modalActions}><button type="button" className="button secondary" onClick={() => setEditing(null)}>取消</button><button className="button primary" disabled={busyKey === `edit-${editing.id}`}>{busyKey === `edit-${editing.id}` ? <Spinner /> : <Check size={15} />}保存更改</button></div></form></Modal>}
      {coinTarget && <Modal title="调整坤币" description={`@${coinTarget.username} 当前余额 ${Number(coinTarget.kunbi || 0).toLocaleString()}`} onClose={() => setCoinTarget(null)}><form className="form-stack admin-modal-form" style={styles.modalForm} onSubmit={(event) => void adjustCoins(event)}><label>变动数量<input type="number" step="1" required value={coinDelta} onChange={(event) => setCoinDelta(event.target.value)} placeholder="正数增加，负数扣减" /></label><p className="admin-form-hint" style={{ color: "var(--muted)", fontSize: 11 }}>调整后余额：{(Number(coinTarget.kunbi || 0) + (Number(coinDelta) || 0)).toLocaleString()}。此操作会写入管理员审计日志。</p><div className="admin-modal-actions" style={styles.modalActions}><button type="button" className="button secondary" onClick={() => setCoinTarget(null)}>取消</button><button className="button primary" disabled={busyKey === `coins-${coinTarget.id}`}>{busyKey === `coins-${coinTarget.id}` ? <Spinner /> : Number(coinDelta) < 0 ? <ArrowDown size={15} /> : <ArrowUp size={15} />}确认调整</button></div></form></Modal>}
      {notifyOpen && <Modal title="发送系统通知" description="通知会写入收件箱并实时推送给目标用户。" onClose={() => setNotifyOpen(false)}><form className="form-stack admin-modal-form" style={styles.modalForm} onSubmit={(event) => void sendNotification(event)}><label>通知标题<input maxLength={100} value={notifyTitle} onChange={(event) => setNotifyTitle(event.target.value)} /></label><label>发送范围<select value={notifyTarget} onChange={(event) => setNotifyTarget(event.target.value as typeof notifyTarget)}><option value="all">所有用户</option><option value="user">指定用户 ID</option><option value="group">指定群组 ID</option></select></label>{notifyTarget !== "all" && <label>{notifyTarget === "user" ? "用户" : "群组"} ID<input required type="number" min="1" value={notifyTargetId} onChange={(event) => setNotifyTargetId(event.target.value)} /></label>}<label>通知内容<textarea required maxLength={500} rows={4} value={notifyContent} onChange={(event) => setNotifyContent(event.target.value)} /></label><div className="admin-modal-actions" style={styles.modalActions}><button type="button" className="button secondary" onClick={() => setNotifyOpen(false)}>取消</button><button className="button primary" disabled={busyKey === "notification"}>{busyKey === "notification" ? <Spinner /> : <Bell size={15} />}发送通知</button></div></form></Modal>}
    </div>
  );
}

function Overview({ stats, cards }: { stats: any; cards: { label: string; value: unknown; Icon: typeof Users }[] }) {
  const trend: { date: string; count: number }[] = stats.messageTrend || [];
  const max = Math.max(1, ...trend.map((item) => Number(item.count) || 0));
  return <><div className="stats-grid">{cards.map((card) => <StatCard key={card.label} {...card} value={Number(card.value || 0).toLocaleString()} />)}</div><div className="admin-overview-grid"><section className="surface-card health-card"><div className="card-heading"><span className="soft-icon"><Shield size={18} /></span><div><h3>服务运行状态</h3><p>当前管理界面连接到服务端。</p></div></div>{[["API 服务", "连接正常"], ["数据存储", "SQLite"], ["即时通信", "Socket.IO"]].map((row) => <div className="health-row" key={row[0]}><i className="online-dot" />{row[0]}<span>{row[1]}</span></div>)}</section><section className="surface-card trend-card"><div className="section-heading"><div><span className="eyebrow">LAST 7 DAYS</span><h2>消息趋势</h2></div><small>每日消息数</small></div>{trend.length ? <div className="trend-graph">{trend.map((item) => <div className="trend-column" key={item.date}><i style={{ height: `${Math.max(6, Math.min(100, (Number(item.count) / max) * 100))}%` }} title={`${item.count} 条`} /><small>{new Date(item.date).toLocaleDateString("zh-CN", { weekday: "short" })}</small></div>)}</div> : <Empty title="暂无趋势数据" description="开始产生消息后会显示最近一周的统计。" />}</section></div></>;
}

function StatCard({ label, value, Icon }: { label: string; value: ReactNode; Icon: typeof Users }) { return <article className="surface-card stat-card"><span className="soft-icon"><Icon size={18} /></span><small>{label}</small><strong>{value as any}</strong><span>来自服务端数据</span></article>; }
function Status({ user }: { user: AdminUser }) { return <span className="status-tag"><i className={user.status === "online" ? "online-dot" : "offline-dot"} />{user.status === "online" ? "在线" : user.status === "banned" ? "已封禁" : "离线"}</span>; }
function DataTable({ title, description, columns, rows }: { title: string; description: string; columns: string[]; rows: ReactNode[][] }) {
  return <section className="surface-card table-card"><div className="table-title"><div><h2>{title}</h2><p>{description}</p></div><small>{rows.length} 条显示</small></div>{rows.length === 0 ? <Empty title="暂无数据" description="筛选条件下没有记录。" /> : <div className="table-scroll"><table><thead><tr>{columns.map((column, index) => <th key={`${column}-${index}`}>{column}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>)}</tbody></table></div>}</section>;
}
function Pager({ page, pages, total, onChange }: { page: number; pages: number; total: number; onChange: (page: number) => void }) {
  if (!total) return null;
  return <div className="admin-pager" style={styles.pager}><span>共 {total} 条 · 第 {page} / {Math.max(1, pages)} 页</span><div style={styles.rowActions}><button className="button secondary small-button" aria-label="上一页" disabled={page <= 1} onClick={() => onChange(page - 1)}><ChevronLeft size={15} />上一页</button><button className="button secondary small-button" aria-label="下一页" disabled={page >= pages} onClick={() => onChange(page + 1)}>下一页<ChevronRight size={15} /></button></div></div>;
}
function SettingsPanel({ settings }: { settings: Settings }) {
  const sections: { key: string; label: string; Icon: typeof Settings2 }[] = [{ key: "app", label: "应用", Icon: MessageCircle }, { key: "server", label: "服务", Icon: Activity }, { key: "security", label: "安全", Icon: Shield }, { key: "chat", label: "聊天", Icon: Users }, { key: "ui", label: "界面", Icon: Settings2 }];
  return <div className="admin-settings-grid" style={styles.settingsGrid}>{sections.map(({ key, label, Icon }) => { const values = settings[key] || {}; return <section className="surface-card admin-setting-card" style={styles.settingCard} key={key}><div className="card-heading"><span className="soft-icon"><Icon size={17} /></span><div><h3>{label}设置</h3><p>由服务端配置提供，只读展示</p></div></div>{Object.entries(values).map(([name, value]) => <div className="admin-setting-row" style={styles.settingRow} key={name}><span>{settingLabel(name)}</span><strong>{displayValue(value)}</strong></div>)}</section>; })}</div>;
}
function settingLabel(name: string) { return ({ name: "应用名称", version: "版本", maxContentLength: "内容长度上限", allowedFileExtensions: "允许的文件类型", host: "监听地址", port: "端口", debug: "调试模式", passwordMinLength: "密码最短长度", loginMaxAttempts: "最大登录尝试", loginLockoutSeconds: "登录锁定时长", rateLimitMaxRequests: "速率限制", secretKeyConfigured: "密钥已配置", maxMessageLength: "消息长度上限", historyMessageCount: "历史消息数", animations: "动画效果", theme: "主题" } as Record<string, string>)[name] || name; }
function displayValue(value: unknown): string { if (typeof value === "boolean") return value ? "开启" : "关闭"; if (Array.isArray(value)) return value.join(", ") || "—"; return value === null || value === undefined || value === "" ? "—" : String(value); }
function formatBytes(bytes?: number) { if (!bytes || bytes <= 0) return "0 B"; const units = ["B", "KB", "MB", "GB"]; const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1); return `${(bytes / 1024 ** index).toFixed(1)} ${units[index]}`; }

const styles = {
  toolbar: { display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 14, padding: 20 },
  rowActions: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6 },
  filter: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 7 },
  dbActions: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 9, padding: 16, border: "1px solid var(--line)", borderRadius: 14, background: "#fff" },
  dbGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))", gap: 12 },
  modalForm: { padding: "6px 2px 2px" },
  modalActions: { display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 },
  pager: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", padding: "4px 2px", color: "var(--muted)", fontSize: 11 },
  settingsGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))", gap: 12 },
  settingCard: { padding: 20 },
  settingRow: { display: "flex", justifyContent: "space-between", gap: 16, padding: "11px 0", borderTop: "1px solid var(--line)", color: "var(--muted)", fontSize: 11 },
} as const;

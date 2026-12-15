import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowDownToLine,
  ArrowRight,
  Check,
  CheckCheck,
  CircleDashed,
  Clock3,
  FileText,
  Filter,
  History,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  Upload,
  Users,
  X,
} from "lucide-react";
import { api, date, errorMessage, upload, type User } from "./lib/api";
import { Avatar, Empty, Modal, Spinner, spring } from "./ui";
import "./public-tasks.css";

type TaskStatus = "pending" | "in_progress" | "in_review" | "completed";
type TaskAssignee = Pick<User, "id" | "nickname" | "username">;
type Task = {
  id: number;
  title: string;
  description: string;
  status: TaskStatus;
  created_by: number;
  creator_name: string;
  created_at: string;
  updated_at: string;
  assignees: TaskAssignee[];
};
type TaskAttachment = { url: string; filename: string };
type TaskEvent = {
  id: number;
  task_id: number;
  actor_id: number;
  actor_name: string;
  action: string;
  description: string;
  attachments: TaskAttachment[];
  created_at: string;
};
type TaskToast = (message: string, error?: boolean) => void;

const statusText: Record<TaskStatus, string> = {
  pending: "待开始",
  in_progress: "进行中",
  in_review: "等待确认",
  completed: "已完成",
};
const statusTone: Record<TaskStatus, string> = {
  pending: "pending",
  in_progress: "progress",
  in_review: "review",
  completed: "complete",
};
const eventTitle: Record<string, string> = {
  created: "创建了任务",
  submitted: "提交了完成记录",
  approved: "确认任务完成",
  returned: "退回任务重做",
};

function PublicTasks({ user, toast }: { user: User; toast: TaskToast }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [users, setUsers] = useState<TaskAssignee[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | TaskStatus>("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<Task | null>(null);
  const [detail, setDetail] = useState<{ task: Task; events: TaskEvent[] } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [assigneeIds, setAssigneeIds] = useState<number[]>([]);
  const [submission, setSubmission] = useState("");
  const [returnReason, setReturnReason] = useState("");
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const isAdmin = Boolean(user.isAdmin);

  const refresh = useCallback(async () => {
    try {
      const result = await api<{ tasks?: Task[]; users?: TaskAssignee[] }>("/api/tasks");
      setTasks(result.tasks || []);
      setUsers(result.users || []);
      setSelected((current) =>
        current ? (result.tasks || []).find((item) => item.id === current.id) || current : null,
      );
    } catch (error) {
      toast(errorMessage(error), true);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { void refresh(); }, [refresh]);

  const openTask = async (task: Task) => {
    setSelected(task);
    setDetail(null);
    setSubmission("");
    setReturnReason("");
    setSelectedFiles([]);
    setDetailLoading(true);
    try {
      const result = await api<{ task: Task; events?: TaskEvent[] }>(`/api/tasks/${task.id}`);
      setDetail({ task: result.task || task, events: result.events || [] });
    } catch (error) {
      toast(errorMessage(error), true);
      setDetail({ task, events: [] });
    } finally {
      setDetailLoading(false);
    }
  };

  const visibleTasks = useMemo(
    () => (filter === "all" ? tasks : tasks.filter((task) => task.status === filter)),
    [filter, tasks],
  );
  const counts = useMemo(
    () => ({
      all: tasks.length,
      pending: tasks.filter((task) => task.status === "pending").length,
      in_progress: tasks.filter((task) => task.status === "in_progress").length,
      in_review: tasks.filter((task) => task.status === "in_review").length,
      completed: tasks.filter((task) => task.status === "completed").length,
    }),
    [tasks],
  );

  const createTask = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim() || !assigneeIds.length || busy) return;
    setBusy(true);
    try {
      const result: any = await api("/api/tasks", {
        method: "POST",
        body: { title: title.trim(), description: description.trim(), assignee_ids: assigneeIds },
      });
      setCreateOpen(false);
      setTitle("");
      setDescription("");
      setAssigneeIds([]);
      await refresh();
      toast("公共任务已创建并分配");
      const id = Number(result.task?.id ?? result.taskId ?? result.id);
      if (id) {
        const created: Task = result.task || {
          id, title, description, status: "pending", created_by: user.id,
          creator_name: user.nickname || user.username, created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(), assignees: users.filter((item) => assigneeIds.includes(item.id)),
        };
        await openTask(created);
      }
    } catch (error) {
      toast(errorMessage(error), true);
    } finally {
      setBusy(false);
    }
  };

  const submitTask = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected || !submission.trim() || busy) return;
    setBusy(true);
    try {
      const attachments: TaskAttachment[] = [];
      for (const file of selectedFiles) {
        const uploaded: any = await upload("/api/upload/file", file);
        const resource = uploaded.file || uploaded;
        if (!resource.url) throw new Error(`附件 ${file.name} 上传失败`);
        attachments.push({ url: resource.url, filename: resource.originalName || resource.filename || file.name });
      }
      await api(`/api/tasks/${selected.id}/submit`, {
        method: "POST",
        body: { description: submission.trim(), attachments },
      });
      toast("完成记录已提交，等待管理员确认");
      setSelectedFiles([]);
      await refresh();
      await openTask(selected);
    } catch (error) {
      toast(errorMessage(error), true);
    } finally {
      setBusy(false);
    }
  };

  const decideTask = async (decision: "approve" | "return") => {
    if (!selected || busy) return;
    if (decision === "return" && !returnReason.trim()) return;
    setBusy(true);
    try {
      await api(`/api/tasks/${selected.id}/${decision}`, {
        method: "POST",
        ...(decision === "return" ? { body: { reason: returnReason.trim() } } : {}),
      });
      toast(decision === "approve" ? "任务已确认完成" : "已退回任务并记录原因");
      setReturnReason("");
      await refresh();
      await openTask(selected);
    } catch (error) {
      toast(errorMessage(error), true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="tasks-page">
      <header className="tasks-header">
        <div>
          <span className="eyebrow">TEAM WORKSPACE</span>
          <h1>公共任务</h1>
          <p>团队一起推进，提交记录后由管理员确认完成。</p>
        </div>
        {isAdmin && (
          <motion.button className="button primary tasks-create-button" whileTap={{ scale: 0.97 }} onClick={() => setCreateOpen(true)}>
            <Plus size={17} /> 新建任务
          </motion.button>
        )}
      </header>

      <div className="tasks-toolbar">
        <div className="tasks-filter-label"><Filter size={15} /> 任务进度</div>
        <div className="tasks-filters">
          {([
            ["all", "全部", counts.all],
            ["pending", "待开始", counts.pending],
            ["in_progress", "进行中", counts.in_progress],
            ["in_review", "待确认", counts.in_review],
            ["completed", "已完成", counts.completed],
          ] as const).map(([key, label, count]) => (
            <button key={key} className={filter === key ? "selected" : ""} onClick={() => setFilter(key)}>
              {label}<span>{count}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="tasks-list">
        {loading ? (
          <div className="tasks-loading"><Spinner /> 正在载入任务…</div>
        ) : visibleTasks.length ? (
          <AnimatePresence initial={false}>
            {visibleTasks.map((task, index) => (
              <motion.button
                key={task.id}
                className="task-card"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
                transition={{ delay: Math.min(index * 0.035, 0.18), ...spring }}
                onClick={() => void openTask(task)}
              >
                <span className={`task-status task-status-${statusTone[task.status]}`}>
                  {task.status === "completed" ? <CheckCheck size={15} /> : task.status === "in_review" ? <ShieldCheck size={15} /> : task.status === "in_progress" ? <Clock3 size={15} /> : <CircleDashed size={15} />}
                  {statusText[task.status]}
                </span>
                <h2>{task.title}</h2>
                <p>{task.description || "暂未添加任务说明"}</p>
                <span className="task-card-footer">
                  <span className="task-assignee-preview">
                    <Users size={15} />
                    {task.assignees?.length ? task.assignees.slice(0, 3).map((person) => <Avatar key={person.id} name={person.nickname || person.username} size="small" />) : <span>未分配</span>}
                    {task.assignees?.length > 3 && <small>+{task.assignees.length - 3}</small>}
                  </span>
                  <span>{date(task.updated_at || task.created_at)}<ArrowRight size={15} /></span>
                </span>
              </motion.button>
            ))}
          </AnimatePresence>
        ) : (
          <Empty
            title={filter === "all" ? "还没有公共任务" : `暂无${statusText[filter as TaskStatus]}任务`}
            description={isAdmin && filter === "all" ? "创建任务、分配成员，团队就可以一起开始推进。" : "新的任务和进度会显示在这里。"}
          >
            {isAdmin && filter === "all" && <button className="button primary" onClick={() => setCreateOpen(true)}><Plus size={16} /> 创建第一个任务</button>}
          </Empty>
        )}
      </div>

      <AnimatePresence>
        {createOpen && (
          <Modal title="创建公共任务" description="为团队明确目标，并分配需要参与的员工。" onClose={() => !busy && setCreateOpen(false)}>
            <form className="task-form" onSubmit={(event) => void createTask(event)}>
              <label>任务名称<input required maxLength={120} autoFocus value={title} onChange={(event) => setTitle(event.target.value)} placeholder="例如：完成本周产品回访" /></label>
              <label>任务说明<textarea rows={3} maxLength={2000} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="说明交付目标、注意事项或截止时间" /></label>
              <fieldset className="task-assignee-picker">
                <legend>分配给员工 <span>至少选择一位</span></legend>
                {users.length ? users.map((person) => (
                  <label key={person.id} className="task-assignee-option">
                    <input type="checkbox" checked={assigneeIds.includes(person.id)} onChange={(event) => setAssigneeIds((current) => event.target.checked ? [...current, person.id] : current.filter((id) => id !== person.id))} />
                    <Avatar name={person.nickname || person.username} size="small" />
                    <span>{person.nickname || person.username}<small>@{person.username}</small></span>
                  </label>
                )) : <p className="task-form-hint">暂无可分配员工</p>}
              </fieldset>
              <div className="task-form-actions">
                <button type="button" className="button quiet" onClick={() => setCreateOpen(false)}>取消</button>
                <button className="button primary" disabled={busy || !title.trim() || !assigneeIds.length}>{busy ? <Spinner /> : <Plus size={16} />}创建任务</button>
              </div>
            </form>
          </Modal>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {selected && (
          <Modal title={detail?.task.title || selected.title} description="任务进度、共同提交和只读操作日志" onClose={() => setSelected(null)}>
            {detailLoading ? <div className="tasks-loading detail-loading"><Spinner /> 正在载入任务详情…</div> : detail && (
              <div className="task-detail">
                <div className="task-detail-statusline">
                  <span className={`task-status task-status-${statusTone[detail.task.status]}`}>{statusText[detail.task.status]}</span>
                  <span>创建者：{detail.task.creator_name || "团队成员"}</span>
                  <span>创建于 {date(detail.task.created_at)}</span>
                </div>
                {detail.task.description && <p className="task-detail-description">{detail.task.description}</p>}
                <div className="task-detail-assignees">
                  <strong><Users size={15} /> 参与成员</strong>
                  <div>{detail.task.assignees?.length ? detail.task.assignees.map((person) => <span key={person.id}><Avatar name={person.nickname || person.username} size="small" />{person.nickname || person.username}</span>) : <small>尚未分配</small>}</div>
                </div>

                {detail.task.status !== "completed" && (
                  <form className="task-submit-form" onSubmit={(event) => void submitTask(event)}>
                    <label>共同完成记录 <span>必填</span><textarea rows={3} required maxLength={2000} value={submission} onChange={(event) => setSubmission(event.target.value)} placeholder="描述已完成的工作或团队进展" /></label>
                    <div className="task-upload-row">
                      <label className="button quiet task-upload-button"><Upload size={16} /> 添加附件（选填）<input type="file" multiple onChange={(event) => { const next = Array.from(event.target.files || []); setSelectedFiles((current) => { const accepted = next.slice(0, Math.max(0, 10 - current.length)); if (accepted.length < next.length) toast("每次提交最多添加 10 个附件。", true); return [...current, ...accepted]; }); event.currentTarget.value = ""; }} /></label>
                      <span>支持图片、文档等常见文件</span>
                    </div>
                    {!!selectedFiles.length && <div className="task-selected-files">{selectedFiles.map((file, index) => <span key={`${file.name}-${index}`}><FileText size={14} />{file.name}<button type="button" aria-label={`移除 ${file.name}`} onClick={() => setSelectedFiles((current) => current.filter((_, i) => i !== index))}><X size={13} /></button></span>)}</div>}
                    <div className="task-submit-actions">
                      {isAdmin && detail.task.status === "in_review" && <span className="task-admin-note">管理员可在下方确认或打回</span>}
                      <button className="button primary" disabled={busy || !submission.trim()}>{busy ? <Spinner /> : <Send size={15} />}提交完成记录</button>
                    </div>
                  </form>
                )}

                {isAdmin && detail.task.status === "in_review" && (
                  <div className="task-review-actions">
                    <div className="task-review-heading"><ShieldCheck size={16} /> 管理员审核</div>
                    <div className="task-return-row"><input value={returnReason} onChange={(event) => setReturnReason(event.target.value)} maxLength={500} placeholder="打回时填写需要重做的原因" /><button className="button quiet" type="button" disabled={busy || !returnReason.trim()} onClick={() => void decideTask("return")}><RotateCcw size={15} /> 打回重做</button><button className="button primary" type="button" disabled={busy} onClick={() => void decideTask("approve")}><Check size={15} /> 确认完成</button></div>
                  </div>
                )}

                <section className="task-event-section">
                  <div className="task-event-heading"><History size={16} /><strong>操作日志</strong><span>只读 · 系统保留每次操作</span></div>
                  {detail.events.length ? <ol className="task-event-list">{detail.events.map((event) => <li key={event.id}>
                    <span className="task-event-dot" />
                    <div className="task-event-body">
                      <div><strong>{event.actor_name || "团队成员"}</strong> {eventTitle[event.action] || event.action}</div>
                      <time>{date(event.created_at)}</time>
                      {event.description && <p>{event.description}</p>}
                      {!!event.attachments?.length && <div className="task-event-attachments">{event.attachments.map((attachment, index) => <a key={`${attachment.url}-${index}`} href={attachment.url} target="_blank" rel="noreferrer"><ArrowDownToLine size={14} />{attachment.filename || "查看附件"}</a>)}</div>}
                    </div>
                  </li>)}</ol> : <p className="task-no-events">任务的创建、提交和审核记录会显示在这里。</p>}
                </section>
              </div>
            )}
          </Modal>
        )}
      </AnimatePresence>
    </section>
  );
}

export default PublicTasks;

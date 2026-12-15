import { useCallback, useEffect, useMemo, useState } from "react";
import { Bell, BellOff, Check, Copy, Eraser, LogOut, UserMinus, UserPlus, Users } from "lucide-react";
import { api, errorMessage, type Conversation, type User } from "./lib/api";
import { Avatar, Empty, IconButton, Modal, Spinner } from "./ui";
import "./conversation-settings.css";

type Member = Pick<User, "id" | "username" | "nickname" | "avatar" | "status"> & {
  role?: string;
};

export function conversationKey(conversation: Pick<Conversation, "id" | "kind">) {
  return `${conversation.kind}:${conversation.id}`;
}

export function readMutedConversations(userId: number): Set<string> {
  try {
    const value = JSON.parse(
      localStorage.getItem(`fuckchat_muted_conversations:${userId}`) || "[]",
    );
    return new Set(Array.isArray(value) ? value.filter((x) => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

export function ConversationSettings({
  active,
  user,
  muted,
  onMutedChange,
  onClose,
  onCleared,
  toast,
}: {
  active: Conversation;
  user: User;
  muted: boolean;
  onMutedChange: (muted: boolean) => void;
  onClose: () => void;
  onCleared: () => void;
  toast: (message: string, error?: boolean) => void;
}) {
  const [members, setMembers] = useState<Member[]>([]);
  const [membersBusy, setMembersBusy] = useState(active.kind === "group");
  const [candidates, setCandidates] = useState<Member[]>([]);
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const [membershipBusy, setMembershipBusy] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<number | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [clearConfirm, setClearConfirm] = useState(false);
  const [clearing, setClearing] = useState(false);
  const currentMember = members.find((member) => member.id === user.id);
  const canManageMembers = currentMember?.role === "admin";
  const canLeaveGroup = Boolean(currentMember && currentMember.role !== "admin");
  const availableCandidates = useMemo(
    () => candidates.filter((candidate) => !members.some((member) => member.id === candidate.id)),
    [candidates, members],
  );

  const refreshMembers = useCallback(async () => {
    const result = await api<{ members?: Member[] }>(`/api/chat/groups/${active.id}/members`);
    setMembers(result.members || []);
  }, [active.id]);

  useEffect(() => {
    if (active.kind !== "group") {
      setMembersBusy(false);
      return;
    }
    let current = true;
    setMembers([]);
    setCandidates([]);
    setMembersBusy(true);
    Promise.all([
      api<{ members?: Member[] }>(`/api/chat/groups/${active.id}/members`),
      api<{ users?: Member[] }>("/api/chat/users"),
    ])
      .then(([memberResult, userResult]) => {
        if (current) {
          setMembers(memberResult.members || []);
          setCandidates(userResult.users || []);
        }
      })
      .catch((error) => {
        if (current) toast(errorMessage(error), true);
      })
      .finally(() => {
        if (current) setMembersBusy(false);
      });
    return () => {
      current = false;
    };
  }, [active.id, active.kind, toast]);

  const addMember = async () => {
    const userId = Number(selectedMemberId);
    if (!Number.isInteger(userId) || userId < 1 || membershipBusy) return;
    setMembershipBusy(true);
    try {
      await api(`/api/chat/groups/${active.id}/members`, {
        method: "POST",
        body: { user_id: userId },
      });
      await refreshMembers();
      setSelectedMemberId("");
      toast("成员已加入群聊");
    } catch (error) {
      toast(errorMessage(error), true);
    } finally {
      setMembershipBusy(false);
    }
  };

  const removeMember = async (member: Member) => {
    if (membershipBusy) return;
    setMembershipBusy(true);
    try {
      await api(`/api/chat/groups/${active.id}/members/${member.id}`, { method: "DELETE" });
      await refreshMembers();
      setConfirmRemoveId(null);
      toast("已移除该群成员");
    } catch (error) {
      toast(errorMessage(error), true);
    } finally {
      setMembershipBusy(false);
    }
  };

  const leaveGroup = async () => {
    if (membershipBusy) return;
    setMembershipBusy(true);
    try {
      await api(`/api/chat/groups/${active.id}/leave`, { method: "POST", body: {} });
      toast("已退出群聊");
      onClose();
      window.location.assign("/chat");
    } catch (error) {
      toast(errorMessage(error), true);
      setMembershipBusy(false);
    }
  };

  const clearHistory = async () => {
    setClearing(true);
    try {
      await api("/api/messages/clear", {
        method: "POST",
        body: { target_id: active.id, type: active.kind },
      });
      onCleared();
      toast("已清空你这边的会话记录");
      onClose();
    } catch (error) {
      toast(errorMessage(error), true);
    } finally {
      setClearing(false);
      setClearConfirm(false);
    }
  };

  const copyConversationId = async () => {
    try {
      await navigator.clipboard.writeText(`${active.kind}_${active.id}`);
      toast("会话编号已复制");
    } catch {
      toast("浏览器未授予剪贴板权限", true);
    }
  };

  return (
    <Modal
      title="会话设置"
      description={`${active.kind === "group" ? "群聊" : "私聊"} · ${active.name}`}
      onClose={onClose}
    >
      <div className="conversation-settings">
        <section className="conversation-settings-card">
          <div className="conversation-settings-identity">
            <Avatar name={active.name} src={active.avatar} group={active.kind === "group"} />
            <div>
              <strong>{active.name}</strong>
              <small>
                {active.kind === "group"
                  ? `${active.memberCount ?? members.length} 位成员`
                  : active.subtitle || "个人会话"}
              </small>
            </div>
            <IconButton label="复制会话编号" onClick={() => void copyConversationId()}>
              <Copy size={16} />
            </IconButton>
          </div>
          <div className="conversation-settings-meta">
            <span>会话编号</span>
            <code>{active.kind}_{active.id}</code>
          </div>
        </section>

        <button
          type="button"
          className="conversation-setting-row"
          role="switch"
          aria-checked={muted}
          onClick={() => onMutedChange(!muted)}
        >
          <span className="conversation-setting-icon">
            {muted ? <BellOff size={17} /> : <Bell size={17} />}
          </span>
          <span className="conversation-setting-copy">
            <strong>{muted ? "已静音" : "静音此会话"}</strong>
            <small>只关闭此浏览器中的新消息提示</small>
          </span>
          <span className={"preference-switch " + (muted ? "on" : "")} aria-hidden="true">
            <i />
          </span>
        </button>

        {active.kind === "group" && (
          <section className="conversation-members">
            <div className="conversation-section-title">
              <span><Users size={16} /> 群成员</span>
              <small>{members.length}</small>
            </div>
            {membersBusy ? (
              <div className="conversation-members-loading"><Spinner /> 正在加载成员</div>
            ) : members.length ? (
              <div className="conversation-member-list">
                {members.map((member) => (
                  <div className="conversation-member" key={member.id}>
                    <Avatar name={member.nickname || member.username} src={member.avatar} size="small" />
                    <span>
                      <strong>{member.nickname || member.username}</strong>
                      <small>@{member.username}</small>
                    </span>
                    {member.role === "admin" && <em>管理员</em>}
                    {member.id === user.id && <em>我</em>}
                    {canManageMembers && member.id !== user.id && member.role !== "admin" && (
                      confirmRemoveId === member.id ? (
                        <span className="conversation-member-confirm" role="group" aria-label={`确认移除 ${member.nickname || member.username}`}>
                          <small>移除？</small>
                          <button type="button" onClick={() => void removeMember(member)} disabled={membershipBusy}>
                            {membershipBusy ? <Spinner /> : "确认"}
                          </button>
                          <button type="button" onClick={() => setConfirmRemoveId(null)} disabled={membershipBusy}>取消</button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="conversation-member-action"
                          aria-label={`移除 ${member.nickname || member.username}`}
                          onClick={() => setConfirmRemoveId(member.id)}
                          disabled={membershipBusy}
                        >
                          <UserMinus size={14} />
                        </button>
                      )
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <Empty title="暂时无法读取成员" />
            )}
            {!membersBusy && canManageMembers && (
              <div className="conversation-member-add">
                <label htmlFor="conversation-add-member">添加在线成员</label>
                <div>
                  <select
                    id="conversation-add-member"
                    value={selectedMemberId}
                    onChange={(event) => setSelectedMemberId(event.target.value)}
                    disabled={membershipBusy || availableCandidates.length === 0}
                  >
                    <option value="">{availableCandidates.length ? "选择成员" : "暂无可添加的在线成员"}</option>
                    {availableCandidates.map((candidate) => (
                      <option key={candidate.id} value={candidate.id}>
                        {candidate.nickname || candidate.username} · @{candidate.username}
                      </option>
                    ))}
                  </select>
                  <button type="button" onClick={() => void addMember()} disabled={!selectedMemberId || membershipBusy}>
                    {membershipBusy ? <Spinner /> : <UserPlus size={14} />} 添加
                  </button>
                </div>
                <small>只有群管理员可以添加或移除成员。</small>
              </div>
            )}
            {!membersBusy && canLeaveGroup && (
              confirmLeave ? (
                <div className="conversation-leave-confirm" role="alert">
                  <span>退出后，你将无法继续查看群消息。确定退出吗？</span>
                  <button type="button" onClick={() => void leaveGroup()} disabled={membershipBusy}>
                    {membershipBusy ? <Spinner /> : <Check size={14} />} 确认退出
                  </button>
                  <button type="button" onClick={() => setConfirmLeave(false)} disabled={membershipBusy}>取消</button>
                </div>
              ) : (
                <button type="button" className="conversation-leave-button" onClick={() => setConfirmLeave(true)}>
                  <LogOut size={14} /> 退出群聊
                </button>
              )
            )}
          </section>
        )}

        <section className="conversation-clear">
          {clearConfirm ? (
            <div className="conversation-clear-confirm" role="alert">
              <strong>清空你这边的聊天记录？</strong>
              <p>只会隐藏你账号中的历史记录，其他成员的聊天记录不会被删除。</p>
              <div>
                <button type="button" className="button subtle" onClick={() => setClearConfirm(false)} disabled={clearing}>取消</button>
                <button type="button" className="button danger" onClick={() => void clearHistory()} disabled={clearing}>
                  {clearing ? <Spinner /> : <Check size={15} />} 确认清空
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="conversation-setting-row destructive" onClick={() => setClearConfirm(true)}>
              <span className="conversation-setting-icon"><Eraser size={17} /></span>
              <span className="conversation-setting-copy">
                <strong>清空我的聊天记录</strong>
                <small>仅对你生效，可继续接收新消息</small>
              </span>
            </button>
          )}
        </section>
      </div>
    </Modal>
  );
}

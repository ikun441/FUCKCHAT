import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Bell, Eye, LockKeyhole, Trash2 } from "lucide-react";
import { api, clearSession, errorMessage, type User } from "./lib/api";
import { Spinner } from "./ui";
import "./account-preferences.css";

type Preferences = {
  notification_sound: boolean;
  message_preview: boolean;
};
const defaults: Preferences = {
  notification_sound: true,
  message_preview: true,
};

export function AccountPreferences({
  user,
  toast,
}: {
  user: User;
  toast: (message: string, error?: boolean) => void;
}) {
  const [preferences, setPreferences] = useState<Preferences>(defaults);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleteMode, setDeleteMode] = useState(false);
  const [password, setPassword] = useState("");
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let current = true;
    api<{ settings?: Partial<Preferences> }>("/api/auth/settings")
      .then((result) => {
        if (current) setPreferences({ ...defaults, ...result.settings });
      })
      .catch((error) => {
        if (current) toast(errorMessage(error), true);
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => { current = false; };
  }, [toast]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const result: any = await api("/api/auth/settings", { method: "PUT", body: preferences });
      if (result.settings) setPreferences({ ...defaults, ...result.settings });
      toast("偏好设置已保存");
    } catch (error) {
      toast(errorMessage(error), true);
    } finally {
      setSaving(false);
    }
  };

  const removeAccount = async (event: FormEvent) => {
    event.preventDefault();
    if (!password) return;
    setDeleting(true);
    try {
      await api("/api/auth/account/delete", { method: "POST", body: { password } });
      clearSession();
      location.assign("/login");
    } catch (error) {
      toast(errorMessage(error), true);
      setDeleting(false);
    }
  };

  const toggle = (key: keyof Preferences) => {
    setPreferences((current) => ({ ...current, [key]: !current[key] }));
  };

  return (
    <section className="surface-card account-preferences-card">
      <div className="card-heading">
        <span className="soft-icon"><Bell size={18} /></span>
        <div><h3>通知偏好</h3><p>调整新消息提醒方式，设置会保存在账号中。</p></div>
      </div>
      {loading ? (
        <div className="preferences-loading"><Spinner /> 正在读取你的设置</div>
      ) : (
        <form className="account-preferences-form" onSubmit={save}>
          <PreferenceToggle icon={<Bell size={16} />} title="消息提示音" description="新消息到达时播放提示音" checked={preferences.notification_sound} onChange={() => toggle("notification_sound")} />
          <PreferenceToggle icon={<Eye size={16} />} title="显示消息预览" description="通知中显示收到消息的内容" checked={preferences.message_preview} onChange={() => toggle("message_preview")} />
          <div className="preferences-footer">
            <small>设置会在你的账号登录后同步。</small>
            <button className="button primary" disabled={saving}>{saving ? <Spinner /> : "保存设置"}</button>
          </div>
        </form>
      )}
      {!user.isAdmin && (
        <div className="account-delete-area">
          <div className="account-delete-heading">
            <span className="soft-icon"><Trash2 size={17} /></span>
            <div><strong>注销账号</strong><small>删除个人账号及关联资料，此操作无法撤销。</small></div>
            {!deleteMode && <button type="button" className="button danger-outline" onClick={() => setDeleteMode(true)}>注销账号</button>}
          </div>
          {deleteMode && (
            <form className="delete-account-confirm" onSubmit={removeAccount}>
              <p><LockKeyhole size={14} /> 请再次输入密码确认注销。</p>
              <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="当前密码" required />
              <button type="button" className="button subtle" disabled={deleting} onClick={() => { setDeleteMode(false); setPassword(""); }}>取消</button>
              <button className="button danger" disabled={deleting}>{deleting ? <Spinner /> : "确认永久注销"}</button>
            </form>
          )}
        </div>
      )}
    </section>
  );
}

function PreferenceToggle({
  icon, title, description, checked, onChange,
}: { icon: ReactNode; title: string; description: string; checked: boolean; onChange: () => void }) {
  return (
    <button type="button" className="account-preference-row" role="switch" aria-checked={checked} onClick={onChange}>
      <span className="account-preference-icon">{icon}</span>
      <span className="account-preference-copy"><strong>{title}</strong><small>{description}</small></span>
      <span className={"preference-switch " + (checked ? "on" : "")} aria-hidden="true"><i /></span>
    </button>
  );
}

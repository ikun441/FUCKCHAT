import { useEffect, useRef, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X, LoaderCircle, MessageCircle, ArrowUpRight } from "lucide-react";
import { mediaUrl } from "./lib/api";
export const spring = { type: "spring" as const, stiffness: 360, damping: 32 };
export function Avatar({
  name,
  src,
  size = "normal",
  group = false,
}: {
  name: string;
  src?: string;
  size?: string;
  group?: boolean;
}) {
  const url = mediaUrl(src);
  return (
    <span
      className={"avatar avatar-" + size + (group ? " group-avatar" : "")}
      style={
        {
          "--avatar-tone": (name.charCodeAt(0) || 0) % 5,
        } as React.CSSProperties
      }
    >
      {url && !url.includes("default-avatar") ? (
        <img
          src={url}
          alt={name}
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
      ) : (
        name.slice(0, 1).toUpperCase()
      )}
    </span>
  );
}
export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <a
      className={"brand " + (compact ? "compact" : "")}
      href="/"
      aria-label="FUCKCHAT 首页"
    >
      <span className="brand-mark">
        <MessageCircle size={23} strokeWidth={2} />
        <span />
      </span>
      {!compact && (
        <>
          <strong>
            FUCKCHAT<span>连接，自然发生。</span>
          </strong>
        </>
      )}
    </a>
  );
}
export function Spinner() {
  return <LoaderCircle className="spin" size={18} />;
}
export function Empty({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-symbol">
        <MessageCircle size={28} />
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
      {children}
    </div>
  );
}
export function IconButton({
  label,
  onClick,
  children,
  disabled = false,
  className = "",
}: {
  label: string;
  onClick?: () => void;
  children: ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <motion.button
      whileTap={{ scale: 0.91 }}
      className={"icon-button " + className}
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </motion.button>
  );
}
export function Modal({
  title,
  description,
  children,
  onClose,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    ref.current
      ?.querySelector<HTMLElement>("input,button,select,textarea")
      ?.focus();
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab") {
        const items = ref.current?.querySelectorAll<HTMLElement>(
          "button:not(:disabled),input,select,textarea,a[href]",
        );
        if (!items?.length) return;
        const first = items[0],
          last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          last.focus();
          e.preventDefault();
        } else if (!e.shiftKey && document.activeElement === last) {
          first.focus();
          e.preventDefault();
        }
      }
    };
    document.addEventListener("keydown", handler);
    return () => {
      document.removeEventListener("keydown", handler);
      previous?.focus();
    };
  }, [onClose]);
  return (
    <motion.div
      className="modal-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.div
        ref={ref}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        initial={{ opacity: 0, y: 24, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.98 }}
        transition={spring}
      >
        <div className="modal-top">
          <div>
            <h2>{title}</h2>
            {description && <p>{description}</p>}
          </div>
          <IconButton label="关闭" onClick={onClose}>
            <X size={19} />
          </IconButton>
        </div>
        {children}
      </motion.div>
    </motion.div>
  );
}
export function Toasts({
  items,
}: {
  items: { id: number; message: string; error?: boolean }[];
}) {
  return (
    <div className="toasts" aria-live="polite">
      <AnimatePresence>
        {items.map((item) => (
          <motion.div
            key={item.id}
            layout
            initial={{ opacity: 0, y: -16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12 }}
            className={"toast " + (item.error ? "error" : "")}
          >
            <span>{item.error ? "!" : "✓"}</span>
            {item.message}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
export function About() {
  return (
    <div className="about-content">
      <span className="eyebrow">A LITTLE CLOSER, EVERY DAY</span>
      <h1>
        让交流，
        <br />
        回到自然的样子。
      </h1>
      <p>
        为同一片网络下的你我，创造一个专注、轻盈、有温度的聊天空间。没有信息噪音，只有值得分享的此刻。
      </p>
      <div className="about-grid">
        <article>
          <MessageCircle />
          <h3>连接，即刻发生</h3>
          <p>私聊、群聊与实时消息，让灵感在同一个空间里流动。</p>
        </article>
        <article>
          <ArrowUpRight />
          <h3>用细节回应每次互动</h3>
          <p>从自然的弹簧动画到清晰的状态反馈，让沟通多一点从容。</p>
        </article>
      </div>
      <p className="muted">
        FUCKCHAT 3.0 · 本项目已由 Codex 重构。
        <br />
        动画：Motion · 图标：Lucide · 设计参考：Linear / Radix Colors。
      </p>
    </div>
  );
}

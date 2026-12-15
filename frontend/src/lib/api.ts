import { io, type Socket } from "socket.io-client";
export interface User {
  id: number;
  username: string;
  nickname: string;
  avatar?: string;
  status?: string;
  isAdmin?: boolean;
  kunbi?: number;
  email?: string;
  signature?: string;
  location?: string;
  gender?: string;
  phone?: string;
  birthday?: string;
  createdAt?: string;
  created_at?: string;
}
export interface Group {
  id: number;
  name: string;
  description: string;
  memberCount: number;
  creatorId?: number;
}
export interface Message {
  id: number;
  senderId: number;
  senderNickname?: string;
  senderAvatar?: string;
  receiverId?: number;
  groupId?: number;
  type: string;
  content: string;
  createdAt: string;
}
export interface Conversation {
  id: number;
  kind: "user" | "group";
  name: string;
  subtitle?: string;
  avatar?: string;
  status?: string;
  memberCount?: number;
}
export type ApiOptions = Omit<RequestInit, "body"> & { body?: unknown };
export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
export const token = () => localStorage.getItem("fuckchat_token");
export function saveSession(value: { token: string; user: User }) {
  localStorage.setItem("fuckchat_token", value.token);
  localStorage.setItem("fuckchat_user", JSON.stringify(value.user));
}
export function clearSession() {
  localStorage.removeItem("fuckchat_token");
  localStorage.removeItem("fuckchat_user");
  disconnectSocket();
}
export async function api<T = any>(
  path: string,
  options: ApiOptions = {},
): Promise<T> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 20000);
  const headers = new Headers(options.headers);
  if (token()) headers.set("Authorization", `Bearer ${token()}`);
  let body: BodyInit | undefined;
  if (options.body instanceof FormData) body = options.body;
  else if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(options.body);
  }
  try {
    const response = await fetch(path, {
      ...options,
      body,
      headers,
      signal: options.signal ?? controller.signal,
    });
    const raw = await response.json().catch(() => null);
    if (!response.ok || !raw?.success) {
      if (
        response.status === 401 &&
        !path.includes("/login") &&
        !path.includes("/password")
      )
        window.dispatchEvent(new CustomEvent("session-expired"));
      throw new ApiError(
        raw?.message ?? `请求失败 (${response.status})`,
        response.status,
      );
    }
    return raw.data ?? {};
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === "AbortError")
      throw new Error("请求超时，请稍后重试");
    throw new Error("无法连接服务器，请检查网络后重试");
  } finally {
    window.clearTimeout(timeout);
  }
}
export async function upload(path: string, file: File) {
  const form = new FormData();
  form.append("file", file);
  return api(path, { method: "POST", body: form });
}
let socket: Socket | undefined;
export function connectSocket() {
  if (!socket) {
    socket = io({
      autoConnect: false,
      auth: () => ({ token: token() }),
      reconnection: true,
    });
    socket.connect();
  }
  return socket;
}
export function disconnectSocket() {
  socket?.disconnect();
  socket = undefined;
}
export function mediaUrl(value: string | undefined): string | undefined {
  return value?.startsWith("/uploads/") || value?.startsWith("/src/images/")
    ? value
    : undefined;
}
export function messagePreview(message: Message) {
  return (
    (
      {
        image: "[图片]",
        voice: "[语音]",
        file: "[文件]",
        kunbi: "[坤币红包]",
      } as Record<string, string>
    )[message.type] ?? message.content
  );
}
export function time(value?: string) {
  if (!value) return "";
  const d = new Date(value.includes("T") ? value : value.replace(" ", "T"));
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
}
export function date(value?: string) {
  if (!value) return "";
  const d = new Date(value.includes("T") ? value : value.replace(" ", "T"));
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleString("zh-CN", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
}
export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "操作失败，请稍后重试";
}

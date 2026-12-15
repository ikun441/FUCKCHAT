"""Authenticated Socket.IO transport for the shared application services."""

import logging
import threading
from datetime import datetime

from flask import request
from flask_socketio import disconnect, emit, join_room, leave_room

from . import database as db
from .responses import ApiError
from .security import decode_token, extract_token, limiter
from .services import chat_service

logger = logging.getLogger("FUCKCHAT.socket")

# Per-socket identity is always derived from a verified token at connect time.
# Client events never select which identity this socket represents.
_sid_to_session = {}
_user_sids = {}
_lock = threading.Lock()


def _session_user():
    with _lock:
        session = _sid_to_session.get(request.sid)
    if not session:
        raise ApiError("请先登录", 401)
    if session["expires_at"] <= datetime.now().timestamp():
        raise ApiError("认证令牌已过期", 401)
    user = chat_service.assert_active_user(session["user_id"])
    if user["session_version"] != session["session_version"]:
        raise ApiError("登录状态已失效，请重新登录", 401)
    return session["user_id"]


def _guard(callback):
    """Apply consistent authentication/error handling to each client event."""
    def guarded(*args, **kwargs):
        try:
            user_id = _session_user()
            exceeded, retry_after = limiter.check_rate(
                f"socket:{user_id}", 60, 180
            )
            if exceeded:
                raise ApiError("操作过于频繁，请稍后再试", 429)
            return callback(user_id, *args, **kwargs)
        except ApiError as exc:
            emit("error", {"message": exc.message, "code": exc.code})
            if exc.status_code == 401:
                disconnect()
            return {"success": False, "message": exc.message}
        except Exception:
            logger.exception("处理实时事件失败")
            emit("error", {"message": "操作失败，请稍后重试"})
            return {"success": False, "message": "操作失败"}

    return guarded


def _positive_id(value, name):
    if isinstance(value, bool):
        raise ApiError(f"{name} 格式不正确", 400)
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        raise ApiError(f"{name} 格式不正确", 400)
    if parsed < 1 or str(parsed) != str(value).strip():
        raise ApiError(f"{name} 格式不正确", 400)
    return parsed


def _room_target(room):
    if not isinstance(room, str) or len(room) > 64:
        raise ApiError("房间格式不正确", 400)
    prefix, _, raw_id = room.partition("_")
    if prefix not in ("user", "group"):
        raise ApiError("房间格式不正确", 400)
    return prefix, _positive_id(raw_id, "room")


def _legacy_payload(message):
    """Keep the old Socket.IO field aliases while using one canonical record."""
    return {
        **message,
        "sender": message["senderId"],
        "sender_id": message["senderId"],
        "receiver": message.get("receiverId"),
        "receiver_id": message.get("receiverId"),
        "group_id": message.get("groupId"),
        "message": message["content"],
        "timestamp": message["createdAt"],
        "created_at": message["createdAt"],
    }


def _forget_sid(sid, user_id):
    with _lock:
        _sid_to_session.pop(sid, None)
        sids = _user_sids.get(user_id)
        if sids:
            sids.discard(sid)
            if not sids:
                _user_sids.pop(user_id, None)


def remove_user_from_room(user_id, room, socketio):
    """Remove every active session for a user from a private chat room."""
    with _lock:
        sids = list(_user_sids.get(user_id, set()))
    for sid in sids:
        try:
            socketio.server.manager.leave_room(sid, "/", room)
        except Exception as exc:
            logger.debug("从房间 %s 移除用户 %s 的实时连接失败: %s", room, user_id, exc)


def disconnect_user(user_id, socketio):
    """Invalidate existing realtime sessions after a ban or deletion."""
    with _lock:
        sids = list(_user_sids.get(user_id, set()))
    socketio.emit("session_expired", {"message": "账号状态已变更，请重新登录"}, room=f"user_{user_id}")
    if not sids:
        db.execute("UPDATE users SET status = 'offline' WHERE id = ? AND status != 'banned'", (user_id,))
        socketio.emit("user_offline", {"user_id": user_id, "status": "offline"})
    for sid in sids:
        socketio.server.disconnect(sid)


def register_socket_events(socketio):
    @socketio.on("connect")
    def handle_connect(auth=None):
        sid = request.sid
        user_id = None
        try:
            token = auth.get("token") if isinstance(auth, dict) else None
            if not token:
                token = extract_token()
            payload = decode_token(token)
            user_id = payload.get("user_id")
            if (
                type(user_id) is not int
                or user_id < 1
                or payload.get("type", "access") not in ("access", "admin")
            ):
                return False
            session_version = payload.get("session_version")
            if type(session_version) is not int:
                return False
            with _lock:
                first_connection = not _user_sids.get(user_id)
                _sid_to_session[sid] = {
                    "user_id": user_id,
                    "session_version": session_version,
                    "expires_at": payload["exp"],
                }
                _user_sids.setdefault(user_id, set()).add(sid)
            with db.transaction() as conn:
                row = conn.execute(
                    "SELECT status, session_version FROM users WHERE id = ?", (user_id,)
                ).fetchone()
                if (
                    not row
                    or row["status"] == "banned"
                    or row["session_version"] != session_version
                ):
                    _forget_sid(sid, user_id)
                    return False
                conn.execute(
                    "UPDATE users SET status = 'online' WHERE id = ?", (user_id,)
                )
            join_room(f"user_{user_id}")
            emit("connect_response", {"status": "connected", "sid": sid, "userId": user_id})
            if first_connection:
                socketio.emit("user_online", {"user_id": user_id, "status": "online"})
            return True
        except (ApiError, KeyError, TypeError, ValueError):
            if user_id is not None:
                _forget_sid(sid, user_id)
            return False
        except Exception:
            if user_id is not None:
                _forget_sid(sid, user_id)
            logger.exception("Socket.IO 握手认证失败")
            return False

    @socketio.on("disconnect")
    def handle_disconnect(reason=None):
        with _lock:
            session = _sid_to_session.pop(request.sid, None)
            if not session:
                return
            user_id = session["user_id"]
            sids = _user_sids.get(user_id, set())
            sids.discard(request.sid)
            if sids:
                return
            _user_sids.pop(user_id, None)
        # A disconnect must not turn a banned account back into an active one.
        db.execute(
            "UPDATE users SET status = 'offline' WHERE id = ? AND status != 'banned'",
            (user_id,),
        )
        socketio.emit("user_offline", {"user_id": user_id, "status": "offline"})

    @socketio.on("user_status")
    @_guard
    def handle_user_status(user_id, data):
        if not isinstance(data, dict):
            raise ApiError("参数格式不正确", 400)
        payload_id = data.get("user_id", user_id)
        if _positive_id(payload_id, "user_id") != user_id:
            raise ApiError("只能更新自己的状态", 403)
        status = data.get("status", "online")
        if status not in ("online", "offline", "away"):
            raise ApiError("状态不合法", 400)
        if status == "offline":
            disconnect()
            return {"success": True}
        db.execute("UPDATE users SET status = ? WHERE id = ? AND status != 'banned'", (status, user_id))
        socketio.emit("user_online" if status == "online" else "user_offline", {"user_id": user_id, "status": status})
        return {"success": True}

    @socketio.on("request_all_statuses")
    @_guard
    def handle_status_request(user_id):
        rows = db.query_all(
            """SELECT id, username, nickname, status FROM users
               WHERE status = 'online' AND NOT EXISTS (
                   SELECT 1 FROM blacklist b WHERE
                   (b.user_id = ? AND b.blocked_user_id = users.id)
                   OR (b.blocked_user_id = ? AND b.user_id = users.id))""",
            (user_id, user_id),
        )
        for row in rows:
            emit("user_online", {"user_id": row["id"], "username": row["username"], "nickname": row["nickname"], "status": "online"})

    @socketio.on("broadcast_user_update")
    @_guard
    def handle_user_update(user_id, data):
        if not isinstance(data, dict):
            raise ApiError("参数格式不正确", 400)
        if _positive_id(data.get("user_id", user_id), "user_id") != user_id:
            raise ApiError("只能更新自己的资料", 403)
        # Broadcast persisted public fields, not arbitrary client assertions.
        row = db.query_one("SELECT nickname, avatar, signature, gender, location, status FROM users WHERE id = ?", (user_id,))
        socketio.emit("user_update", {"user_id": user_id, **row})

    @socketio.on("join")
    @_guard
    def handle_join(user_id, data):
        if not isinstance(data, dict):
            raise ApiError("参数格式不正确", 400)
        room = data.get("room")
        prefix, target = _room_target(room)
        if prefix == "user":
            if target != user_id:
                raise ApiError("无法加入该房间", 403)
        else:
            chat_service.assert_group_member(target, user_id)
        join_room(room)
        return {"success": True, "room": room}

    @socketio.on("leave")
    @_guard
    def handle_leave(user_id, data):
        if not isinstance(data, dict):
            raise ApiError("参数格式不正确", 400)
        room = data.get("room")
        prefix, target = _room_target(room)
        if prefix == "user":
            # Keep the authenticated personal room for notifications and DMs.
            if target != user_id:
                raise ApiError("无法离开该房间", 403)
            return {"success": True}
        leave_room(room)
        return {"success": True}

    @socketio.on("message")
    @_guard
    def handle_message(user_id, data):
        if not isinstance(data, dict):
            raise ApiError("参数格式不正确", 400)
        prefix, target = _room_target(data.get("room"))
        content = data.get("message") or data.get("content")
        message_type = data.get("type", "text")
        if prefix == "group":
            message = chat_service.create_group_message(user_id, target, content, message_type)
            event = _legacy_payload(message)
            socketio.emit("message", event, room=f"group_{target}")
        else:
            message = chat_service.create_private_message(user_id, target, content, message_type)
            event = _legacy_payload(message)
            socketio.emit("new_message", event, room=f"user_{target}")
            socketio.emit("new_message", event, room=f"user_{user_id}")
        return {"success": True, "messageId": message["id"]}

    @socketio.on("private_message")
    @_guard
    def handle_private_message(user_id, data):
        if not isinstance(data, dict):
            raise ApiError("参数格式不正确", 400)
        receiver_id = _positive_id(
            data.get("receiver") or data.get("receiver_id") or data.get("receiverId"), "receiver_id"
        )
        message = chat_service.create_private_message(
            user_id, receiver_id, data.get("message") or data.get("content"), data.get("type", "text")
        )
        event = _legacy_payload(message)
        socketio.emit("new_message", event, room=f"user_{receiver_id}")
        socketio.emit("new_message", event, room=f"user_{user_id}")
        return {"success": True, "messageId": message["id"]}

    @socketio.on("typing")
    @_guard
    def handle_typing(user_id, data):
        if not isinstance(data, dict):
            raise ApiError("参数格式不正确", 400)
        if data.get("group_id"):
            target = _positive_id(data["group_id"], "group_id")
            chat_service.assert_group_member(target, user_id)
            socketio.emit("typing", {"user_id": user_id, "groupId": target}, room=f"group_{target}", skip_sid=request.sid)
        else:
            target = _positive_id(data.get("receiver") or data.get("receiver_id"), "receiver")
            chat_service.assert_can_message(user_id, target)
            socketio.emit("typing", {"user_id": user_id}, room=f"user_{target}")

    @socketio.on("ping_server")
    @_guard
    def handle_ping(user_id):
        emit("pong", {"timestamp": datetime.now().isoformat()})

    logger.info("Authenticated WebSocket events registered")

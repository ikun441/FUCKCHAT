"""Shared authorization and persistence for one-to-one and group chat."""

from datetime import datetime, timezone

from .. import database as db
from ..responses import ApiError

ALLOWED_MESSAGE_TYPES = {"text", "emoji", "image", "voice", "file", "kunbi"}
MAX_MESSAGE_LENGTH = 1000


class ChatService:
    """Central chat rules shared by HTTP and Socket.IO transports."""

    def assert_active_user(self, user_id):
        row = db.query_one("SELECT id, status, session_version FROM users WHERE id = ?", (user_id,))
        if not row or row["status"] == "banned":
            raise ApiError("账号不存在或已停用", 401)
        return row

    def assert_group_member(self, group_id, user_id):
        member = db.query_one(
            "SELECT id, role FROM group_members WHERE group_id = ? AND user_id = ?",
            (group_id, user_id),
        )
        if not member:
            raise ApiError("你不是该群成员", 403)
        return member

    def assert_can_message(self, sender_id, receiver_id):
        if isinstance(receiver_id, bool) or not isinstance(receiver_id, int) or receiver_id < 1:
            raise ApiError("接收者不合法", 400)
        if sender_id == receiver_id:
            raise ApiError("不能给自己发消息", 400)
        self.assert_active_user(sender_id)
        receiver = db.query_one(
            "SELECT id, status FROM users WHERE id = ?", (receiver_id,)
        )
        if not receiver or receiver["status"] == "banned":
            raise ApiError("接收者不存在或已停用", 404)
        if self.is_blocked(sender_id, receiver_id):
            raise ApiError("无法向该用户发送消息", 403)

    def clear_conversation(self, conn, user_id, chat_type, target_id):
        """Hide a conversation for one user without deleting shared history."""
        if chat_type == "group":
            member = conn.execute(
                "SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?",
                (target_id, user_id),
            ).fetchone()
            if not member:
                raise ApiError("你不是该群成员", 403)
            where = "group_id = ?"
            params = (target_id,)
        else:
            where = (
                "group_id IS NULL AND ((sender_id = ? AND receiver_id = ?) "
                "OR (sender_id = ? AND receiver_id = ?))"
            )
            params = (user_id, target_id, target_id, user_id)

        current_mark = conn.execute(
            "SELECT last_message_id FROM conversation_clears "
            "WHERE user_id = ? AND chat_type = ? AND target_id = ?",
            (user_id, chat_type, target_id),
        ).fetchone()
        previous_id = current_mark[0] if current_mark else 0
        latest_id = conn.execute(
            f"SELECT COALESCE(MAX(id), 0) FROM messages WHERE {where}", params
        ).fetchone()[0]
        hidden_count = conn.execute(
            f"SELECT COUNT(*) FROM messages WHERE {where} AND id > ?",
            (*params, previous_id),
        ).fetchone()[0]
        conn.execute(
            """INSERT INTO conversation_clears (user_id, chat_type, target_id, last_message_id)
               VALUES (?, ?, ?, ?)
               ON CONFLICT(user_id, chat_type, target_id) DO UPDATE SET
                 last_message_id = MAX(conversation_clears.last_message_id, excluded.last_message_id)""",
            (user_id, chat_type, target_id, latest_id),
        )
        return hidden_count

    @staticmethod
    def is_blocked(user_a, user_b):
        blocked = db.query_one(
            """SELECT id FROM blacklist
               WHERE (user_id = ? AND blocked_user_id = ?)
                  OR (user_id = ? AND blocked_user_id = ?) LIMIT 1""",
            (user_a, user_b, user_b, user_a),
        )
        return blocked is not None

    def create_private_message(
        self, sender_id, receiver_id, content, message_type="text", created_at=None
    ):
        content, message_type, created_at = self._validate_message(
            sender_id, content, message_type, created_at
        )
        if isinstance(receiver_id, bool) or not isinstance(receiver_id, int) or receiver_id < 1:
            raise ApiError("接收者不合法", 400)
        with db.transaction() as conn:
            # Recheck inside the write transaction to serialize against blocks
            # and account status changes.
            sender = conn.execute(
                "SELECT status FROM users WHERE id = ?", (sender_id,)
            ).fetchone()
            receiver = conn.execute(
                "SELECT status FROM users WHERE id = ?", (receiver_id,)
            ).fetchone()
            blocked = conn.execute(
                """SELECT 1 FROM blacklist
                   WHERE (user_id = ? AND blocked_user_id = ?)
                      OR (user_id = ? AND blocked_user_id = ?) LIMIT 1""",
                (sender_id, receiver_id, receiver_id, sender_id),
            ).fetchone()
            if not sender or sender["status"] == "banned":
                raise ApiError("账号不存在或已停用", 401)
            if not receiver or receiver["status"] == "banned":
                raise ApiError("接收者不存在或已停用", 404)
            if blocked:
                raise ApiError("无法向该用户发送消息", 403)
            cur = conn.execute(
                "INSERT INTO messages (sender_id, receiver_id, type, content, created_at)"
                " VALUES (?, ?, ?, ?, ?)",
                (sender_id, receiver_id, message_type, content, created_at),
            )
            message_id = cur.lastrowid
        return {
            "id": message_id,
            "senderId": sender_id,
            "receiverId": receiver_id,
            "type": message_type,
            "content": content,
            "createdAt": created_at.isoformat(),
        }

    def create_group_message(
        self, sender_id, group_id, content, message_type="text", created_at=None
    ):
        content, message_type, created_at = self._validate_message(
            sender_id, content, message_type, created_at
        )
        if not isinstance(group_id, int) or group_id < 1:
            raise ApiError("群组不合法", 400)
        self.assert_active_user(sender_id)
        with db.transaction() as conn:
            sender = conn.execute(
                "SELECT status FROM users WHERE id = ?", (sender_id,)
            ).fetchone()
            member = conn.execute(
                "SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?",
                (group_id, sender_id),
            ).fetchone()
            if not sender or sender["status"] == "banned":
                raise ApiError("账号不存在或已停用", 401)
            if not member:
                raise ApiError("你不是该群成员", 403)
            cur = conn.execute(
                "INSERT INTO messages (sender_id, group_id, type, content, created_at)"
                " VALUES (?, ?, ?, ?, ?)",
                (sender_id, group_id, message_type, content, created_at),
            )
            message_id = cur.lastrowid
        return {
            "id": message_id,
            "senderId": sender_id,
            "groupId": group_id,
            "type": message_type,
            "content": content,
            "createdAt": created_at.isoformat(),
        }

    @staticmethod
    def _validate_message(sender_id, content, message_type, created_at):
        if isinstance(sender_id, bool) or not isinstance(sender_id, int) or sender_id < 1:
            raise ApiError("发送者不合法", 401)
        if not isinstance(content, str) or not content.strip():
            raise ApiError("消息内容不能为空", 400)
        content = content.strip()
        if len(content) > MAX_MESSAGE_LENGTH:
            raise ApiError("消息过长", 400)
        if not isinstance(message_type, str) or message_type not in ALLOWED_MESSAGE_TYPES:
            raise ApiError("不支持的消息类型", 400)
        if created_at is None:
            created_at = datetime.now(timezone.utc).replace(tzinfo=None)
        elif not isinstance(created_at, datetime):
            # Client-supplied timestamps are not trusted. Persist server time.
            created_at = datetime.now(timezone.utc).replace(tzinfo=None)
        return content, message_type, created_at


chat_service = ChatService()

"""Task lifecycle and immutable audit event operations."""

import json
from datetime import datetime

from .. import database as db
from ..responses import ApiError


def _timestamp():
    return datetime.now().isoformat(sep=" ", timespec="seconds")


def _load_attachments(raw):
    try:
        value = json.loads(raw or "[]")
    except (TypeError, json.JSONDecodeError):
        return []
    return value if isinstance(value, list) else []


def _task_row(conn, task_id):
    row = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
    return dict(row) if row else None


def _assignees(conn, task_id):
    rows = conn.execute(
        """SELECT u.id, u.nickname, u.username
           FROM task_assignees ta JOIN users u ON u.id = ta.user_id
           WHERE ta.task_id = ? ORDER BY u.nickname, u.id""",
        (task_id,),
    ).fetchall()
    return [dict(row) for row in rows]


def _serialize_task(conn, row):
    task = dict(row)
    task["assignees"] = _assignees(conn, task["id"])
    return task


def _events(conn, task_id):
    rows = conn.execute(
        "SELECT * FROM task_events WHERE task_id = ? ORDER BY id", (task_id,)
    ).fetchall()
    events = []
    for row in rows:
        event = dict(row)
        event["attachments"] = _load_attachments(event.pop("attachments_json", "[]"))
        events.append(event)
    return events


def list_tasks(user_id):
    """Return the shared task board and selectable active users."""
    conn = db.get_connection()
    rows = conn.execute("SELECT * FROM tasks ORDER BY updated_at DESC, id DESC").fetchall()
    tasks = [_serialize_task(conn, row) for row in rows]
    users = [
        dict(row)
        for row in conn.execute(
            "SELECT id, nickname, username FROM users WHERE status != 'banned' ORDER BY nickname, id"
        ).fetchall()
    ]
    return {"tasks": tasks, "users": users}


def get_task(task_id):
    conn = db.get_connection()
    row = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
    if not row:
        raise ApiError("任务不存在", 404)
    task = _serialize_task(conn, row)
    return {"task": task, "events": _events(conn, task_id)}


def create_task(actor_id, title, description, assignee_ids):
    now = _timestamp()
    with db.transaction() as conn:
        actor = conn.execute(
            "SELECT nickname, status, is_admin FROM users WHERE id = ?", (actor_id,)
        ).fetchone()
        if not actor or actor["status"] == "banned":
            raise ApiError("当前用户不存在或已停用", 401)
        if not actor["is_admin"]:
            raise ApiError("没有管理员权限", 403)

        if assignee_ids:
            placeholders = ",".join("?" for _ in assignee_ids)
            found = conn.execute(
                f"SELECT id FROM users WHERE status != 'banned' AND id IN ({placeholders})",
                assignee_ids,
            ).fetchall()
            found_ids = {row[0] for row in found}
            missing = [item for item in assignee_ids if item not in found_ids]
            if missing:
                raise ApiError("指定的负责人不存在或已停用", 400)

        task_id = conn.execute(
            """INSERT INTO tasks
               (title, description, status, created_by, creator_name, created_at, updated_at)
               VALUES (?, ?, 'pending', ?, ?, ?, ?)""",
            (title, description, actor_id, actor[0], now, now),
        ).lastrowid
        conn.executemany(
            "INSERT INTO task_assignees(task_id, user_id, assigned_at) VALUES (?, ?, ?)",
            [(task_id, user_id, now) for user_id in assignee_ids],
        )
        conn.execute(
            """INSERT INTO task_events
               (task_id, actor_id, actor_name, action, description, attachments_json, created_at)
               VALUES (?, ?, ?, 'created', ?, '[]', ?)""",
            (task_id, actor_id, actor[0], description, now),
        )
        return _serialize_task(conn, _task_row(conn, task_id))


def _verified_attachments(conn, actor_id, attachments):
    if attachments is None:
        attachments = []
    if not isinstance(attachments, list):
        raise ApiError("attachments 必须是数组", 400)
    if len(attachments) > 10:
        raise ApiError("每次最多添加 10 个附件", 400)

    verified = []
    seen = set()
    for item in attachments:
        if not isinstance(item, dict):
            raise ApiError("附件格式不正确", 400)
        url = item.get("url")
        if not isinstance(url, str) or not url.startswith("/uploads/files/"):
            raise ApiError("附件必须先通过文件上传接口上传", 400)
        if url in seen:
            raise ApiError("附件不能重复", 400)
        seen.add(url)
        row = conn.execute(
            """SELECT file_path, filename, original_name FROM files
               WHERE user_id = ? AND file_path = ? LIMIT 1""",
            (actor_id, url),
        ).fetchone()
        if not row:
            raise ApiError("附件不存在或不属于当前用户", 403)
        verified.append(
            {
                "url": row["file_path"],
                "filename": row["original_name"] or row["filename"],
            }
        )
    return verified


def submit_task(task_id, actor_id, description, attachments):
    now = _timestamp()
    with db.transaction() as conn:
        task = _task_row(conn, task_id)
        if not task:
            raise ApiError("任务不存在", 404)
        if task["status"] == "completed":
            raise ApiError("已完成的任务不能继续提交", 409)
        actor = conn.execute(
            "SELECT nickname, status FROM users WHERE id = ?", (actor_id,)
        ).fetchone()
        if not actor or actor["status"] == "banned":
            raise ApiError("当前用户不存在或已停用", 401)
        verified = _verified_attachments(conn, actor_id, attachments)
        conn.execute(
            """INSERT INTO task_events
               (task_id, actor_id, actor_name, action, description, attachments_json, created_at)
               VALUES (?, ?, ?, 'submitted', ?, ?, ?)""",
            (task_id, actor_id, actor[0], description, json.dumps(verified, ensure_ascii=False), now),
        )
        conn.execute(
            "UPDATE tasks SET status = 'in_review', updated_at = ? WHERE id = ?",
            (now, task_id),
        )
        return {"task": _serialize_task(conn, _task_row(conn, task_id)), "events": _events(conn, task_id)}


def review_task(task_id, actor_id, action, reason=""):
    if action not in ("approved", "returned"):
        raise ValueError("Unsupported task review action")
    now = _timestamp()
    with db.transaction() as conn:
        task = _task_row(conn, task_id)
        if not task:
            raise ApiError("任务不存在", 404)
        if task["status"] != "in_review":
            raise ApiError("只有待审核的任务可以处理", 409)
        actor = conn.execute(
            "SELECT nickname, status, is_admin FROM users WHERE id = ?", (actor_id,)
        ).fetchone()
        if not actor or actor["status"] == "banned":
            raise ApiError("当前用户不存在或已停用", 401)
        if not actor["is_admin"]:
            raise ApiError("没有管理员权限", 403)

        status = "completed" if action == "approved" else "in_progress"
        description = reason or "任务已审核完成"
        conn.execute(
            "UPDATE tasks SET status = ?, updated_at = ? WHERE id = ?",
            (status, now, task_id),
        )
        conn.execute(
            """INSERT INTO task_events
               (task_id, actor_id, actor_name, action, description, attachments_json, created_at)
               VALUES (?, ?, ?, ?, ?, '[]', ?)""",
            (task_id, actor_id, actor[0], action, description, now),
        )
        return {"task": _serialize_task(conn, _task_row(conn, task_id)), "events": _events(conn, task_id)}


class TaskService:
    """Stable service entry point for task routes and future transports."""

    list_tasks = staticmethod(list_tasks)
    get_task = staticmethod(get_task)
    create_task = staticmethod(create_task)
    submit_task = staticmethod(submit_task)
    review_task = staticmethod(review_task)


task_service = TaskService()

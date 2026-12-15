"""Shared task board API."""

from flask import Blueprint, g, request

from ..responses import ApiError, success
from ..security import admin_required, auth_required, rate_limit
from ..services import task_service
from ..validators import clean_text, require_fields, require_json, validate_int

tasks_bp = Blueprint("tasks", __name__)


@tasks_bp.route("/tasks", methods=["GET"])
@auth_required
def list_tasks():
    return success(task_service.list_tasks(g.user_id), message="任务列表获取成功")


@tasks_bp.route("/tasks/<int:task_id>", methods=["GET"])
@auth_required
def get_task(task_id):
    return success(task_service.get_task(task_id), message="任务详情获取成功")


@tasks_bp.route("/tasks", methods=["POST"])
@admin_required
@rate_limit("create_task", max_requests=30, window=60)
def create_task():
    data = require_json(request.get_json(silent=True))
    require_fields(data, ["title"])
    title = clean_text(data.get("title"), "任务标题", 120)
    description = clean_text(
        data.get("description", ""), "任务说明", 3000, allow_empty=True
    )

    assignee_ids = data.get("assignee_ids")
    if assignee_ids is None:
        legacy_id = data.get("assignee_id")
        assignee_ids = [] if legacy_id in (None, "") else [legacy_id]
    if not isinstance(assignee_ids, list) or len(assignee_ids) > 100:
        raise ApiError("assignee_ids 必须是最多包含 100 个用户 ID 的数组", 400)
    if not assignee_ids:
        raise ApiError("至少需要分配给一位员工", 400)
    assignee_ids = list(
        dict.fromkeys(
            validate_int(value, "assignee_ids", min_value=1)
            for value in assignee_ids
        )
    )

    task = task_service.create_task(g.user_id, title, description, assignee_ids)
    return success({"task": task}, message="任务已创建", status_code=201)


@tasks_bp.route("/tasks/<int:task_id>/submit", methods=["POST"])
@auth_required
@rate_limit("submit_task", max_requests=30, window=60)
def submit_task(task_id):
    data = require_json(request.get_json(silent=True))
    require_fields(data, ["description"])
    description = clean_text(data.get("description"), "成果说明", 3000)
    result = task_service.submit_task(
        task_id, g.user_id, description, data.get("attachments", [])
    )
    return success(result, message="成果已提交，等待管理员审核", status_code=201)


@tasks_bp.route("/tasks/<int:task_id>/approve", methods=["POST"])
@admin_required
def approve_task(task_id):
    result = task_service.review_task(task_id, g.user_id, "approved")
    return success(result, message="任务已通过并完成")


@tasks_bp.route("/tasks/<int:task_id>/return", methods=["POST"])
@admin_required
def return_task(task_id):
    data = require_json(request.get_json(silent=True))
    require_fields(data, ["reason"])
    reason = clean_text(data.get("reason"), "打回原因", 1000)
    result = task_service.review_task(task_id, g.user_id, "returned", reason)
    return success(result, message="任务已打回修改")

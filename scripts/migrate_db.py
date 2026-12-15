#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Safely upgrade an existing FUCKCHAT database using the shared schema.

The database is backed up through SQLite's online backup API before any schema
changes. All schema definitions live in :mod:`app.schema`.
"""

import argparse
import logging
import sqlite3
import sys
from datetime import datetime
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from app.schema import ensure_schema  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger("FUCKCHAT.migrate")


def backup_database(db_path):
    """Create a consistent SQLite backup and return its path."""
    backup_dir = BASE_DIR / "backups"
    backup_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    backup_path = backup_dir / f"pre_migrate_{stamp}.db"
    source = sqlite3.connect(str(db_path), timeout=10)
    destination = sqlite3.connect(str(backup_path))
    try:
        source.backup(destination)
    finally:
        destination.close()
        source.close()
    return backup_path


def run_migrations(db_path):
    """Run the idempotent shared schema migration on an existing database."""
    db_path = Path(db_path)
    if not db_path.is_absolute():
        db_path = BASE_DIR / db_path
    if not db_path.is_file():
        logger.error("数据库不存在：%s。请先运行 scripts/init_db.py。", db_path)
        return False

    try:
        backup_path = backup_database(db_path)
        logger.info("迁移前备份：%s", backup_path)
    except (OSError, sqlite3.Error) as exc:
        logger.error("无法创建迁移前备份，已停止迁移：%s", exc)
        return False

    conn = sqlite3.connect(str(db_path), timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        ensure_schema(conn)
        logger.info("数据库升级完成：%s", db_path)
        return True
    except sqlite3.Error:
        conn.rollback()
        logger.exception("数据库升级失败；原数据库已保留，备份位于 %s", backup_path)
        return False
    finally:
        conn.close()


def main():
    parser = argparse.ArgumentParser(description="使用统一 schema 升级 FUCKCHAT 数据库")
    parser.add_argument("--db", default="fuckchat.db", help="数据库路径")
    args = parser.parse_args()
    sys.exit(0 if run_migrations(args.db) else 1)


if __name__ == "__main__":
    main()

#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Create or upgrade the local database without deleting existing data.

Examples:
    python scripts/init_db.py
    python scripts/init_db.py --db path/to/fuckchat.db
    python scripts/init_db.py --demo  # explicitly add development fixtures
"""

import argparse
import logging
import sqlite3
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger("FUCKCHAT.init_db")


def init_database(db_path, demo=False):
    """Idempotently create/upgrade schema and optionally seed demo data."""
    db_path = Path(db_path)
    if not db_path.is_absolute():
        db_path = BASE_DIR / db_path
    db_path.parent.mkdir(parents=True, exist_ok=True)

    # Import after BASE_DIR is available to keep this script directly runnable.
    import sys

    sys.path.insert(0, str(BASE_DIR))
    from app.schema import ensure_schema, seed_demo

    conn = sqlite3.connect(str(db_path), timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        ensure_schema(conn)
        if demo:
            seed_demo(conn)
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
    logger.info("数据库已初始化/升级：%s", db_path)
    if demo:
        logger.warning("已显式插入开发演示账号；请勿在公开服务中使用默认密码")
    return db_path


def main():
    parser = argparse.ArgumentParser(description="安全地初始化或升级 FUCKCHAT 数据库")
    parser.add_argument("--db", default="fuckchat.db", help="数据库路径")
    parser.add_argument("--demo", action="store_true", help="插入本地开发演示账号与群组")
    args = parser.parse_args()
    init_database(args.db, demo=args.demo)


if __name__ == "__main__":
    main()

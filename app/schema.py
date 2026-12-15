"""Idempotent database schema entry point used by startup and migrations."""

BASE_TABLES = (
    """
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        password_hash BLOB NOT NULL,
        nickname TEXT NOT NULL,
        avatar TEXT,
        bio TEXT,
        gender TEXT DEFAULT 'other',
        kunbi INTEGER DEFAULT 100,
        is_admin INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        last_login_at TIMESTAMP,
        status TEXT DEFAULT 'offline'
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS groups (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        avatar TEXT,
        creator_id INTEGER NOT NULL,
        description TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (creator_id) REFERENCES users(id)
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS group_members (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        group_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        role TEXT DEFAULT 'member',
        joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (group_id) REFERENCES groups(id),
        FOREIGN KEY (user_id) REFERENCES users(id),
        UNIQUE(group_id, user_id)
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sender_id INTEGER NOT NULL,
        receiver_id INTEGER,
        group_id INTEGER,
        type TEXT DEFAULT 'text',
        content TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (sender_id) REFERENCES users(id),
        FOREIGN KEY (receiver_id) REFERENCES users(id),
        FOREIGN KEY (group_id) REFERENCES groups(id),
        CHECK (
            (receiver_id IS NOT NULL AND group_id IS NULL) OR
            (receiver_id IS NULL AND group_id IS NOT NULL)
        )
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS blacklist (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        blocked_user_id INTEGER NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id),
        FOREIGN KEY (blocked_user_id) REFERENCES users(id),
        UNIQUE(user_id, blocked_user_id)
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS kunbi_transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sender_id INTEGER NOT NULL,
        receiver_id INTEGER,
        group_id INTEGER,
        parent_id INTEGER,
        amount INTEGER NOT NULL,
        message TEXT,
        status TEXT DEFAULT 'sent',
        packet_count INTEGER DEFAULT 1,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (sender_id) REFERENCES users(id),
        FOREIGN KEY (receiver_id) REFERENCES users(id),
        FOREIGN KEY (group_id) REFERENCES groups(id),
        FOREIGN KEY (parent_id) REFERENCES kunbi_transactions(id)
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS system_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        type TEXT NOT NULL,
        content TEXT NOT NULL,
        user_id INTEGER,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
    )
    """,
)

EXTRA_TABLES = {
    "notifications": """
        CREATE TABLE IF NOT EXISTS notifications (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            type TEXT NOT NULL,
            title TEXT NOT NULL,
            content TEXT NOT NULL,
            is_read INTEGER DEFAULT 0,
            reference_id INTEGER DEFAULT NULL,
            reference_type TEXT DEFAULT NULL,
            created_at TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    """,
    "friends": """
        CREATE TABLE IF NOT EXISTS friends (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            friend_id INTEGER NOT NULL,
            nickname TEXT DEFAULT '',
            group_name TEXT DEFAULT '我的好友',
            created_at TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(id),
            FOREIGN KEY (friend_id) REFERENCES users(id)
        )
    """,
    "friend_requests": """
        CREATE TABLE IF NOT EXISTS friend_requests (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            sender_id INTEGER NOT NULL,
            receiver_id INTEGER NOT NULL,
            message TEXT DEFAULT '',
            status TEXT DEFAULT 'pending',
            created_at TEXT NOT NULL,
            updated_at TEXT DEFAULT NULL,
            FOREIGN KEY (sender_id) REFERENCES users(id),
            FOREIGN KEY (receiver_id) REFERENCES users(id)
        )
    """,
    "user_logs": """
        CREATE TABLE IF NOT EXISTS user_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            action TEXT NOT NULL,
            ip_address TEXT DEFAULT '',
            device_info TEXT DEFAULT '',
            detail TEXT DEFAULT '',
            created_at TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    """,
    "emoji_favorites": """
        CREATE TABLE IF NOT EXISTS emoji_favorites (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            emoji_url TEXT NOT NULL,
            emoji_name TEXT DEFAULT '',
            created_at TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    """,
    "user_settings": """
        CREATE TABLE IF NOT EXISTS user_settings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            theme TEXT DEFAULT 'light',
            notification_sound INTEGER DEFAULT 1,
            message_preview INTEGER DEFAULT 1,
            auto_download_files INTEGER DEFAULT 1,
            language TEXT DEFAULT 'zh-CN',
            font_size TEXT DEFAULT 'medium',
            updated_at TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(id),
            UNIQUE(user_id)
        )
    """,
    "mail": """
        CREATE TABLE IF NOT EXISTS mail (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            sender_id INTEGER NOT NULL,
            receiver_id INTEGER NOT NULL,
            subject TEXT NOT NULL,
            content TEXT NOT NULL,
            is_read INTEGER DEFAULT 0,
            has_attachment INTEGER DEFAULT 0,
            is_deleted_by_sender INTEGER DEFAULT 0,
            is_deleted_by_receiver INTEGER DEFAULT 0,
            created_at TEXT NOT NULL,
            read_at TEXT DEFAULT NULL,
            FOREIGN KEY (sender_id) REFERENCES users(id),
            FOREIGN KEY (receiver_id) REFERENCES users(id)
        )
    """,
    "mail_attachments": """
        CREATE TABLE IF NOT EXISTS mail_attachments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            mail_id INTEGER NOT NULL,
            filename TEXT NOT NULL,
            filepath TEXT NOT NULL,
            filesize INTEGER NOT NULL,
            mime_type TEXT NOT NULL,
            created_at TEXT NOT NULL,
            FOREIGN KEY (mail_id) REFERENCES mail(id)
        )
    """,
    "group_announcements": """
        CREATE TABLE IF NOT EXISTS group_announcements (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            group_id INTEGER NOT NULL,
            creator_id INTEGER NOT NULL,
            title TEXT NOT NULL,
            content TEXT NOT NULL,
            is_pinned INTEGER DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT DEFAULT NULL,
            FOREIGN KEY (group_id) REFERENCES groups(id),
            FOREIGN KEY (creator_id) REFERENCES users(id)
        )
    """,
}

EXTRA_COLUMNS = (
    ("messages", "message_type", "TEXT DEFAULT 'text'"),
    ("messages", "extra_data", "TEXT DEFAULT NULL"),
    ("messages", "is_edited", "INTEGER DEFAULT 0"),
    ("messages", "edited_at", "TEXT DEFAULT NULL"),
    ("messages", "reply_to", "INTEGER DEFAULT NULL"),
    ("blacklist", "reason", "TEXT DEFAULT ''"),
)

ADDITIONAL_COLUMNS = (
    ("users", "signature", "TEXT DEFAULT ''"),
    ("users", "session_version", "INTEGER NOT NULL DEFAULT 0"),
    ("users", "birthday", "TEXT DEFAULT NULL"),
    ("users", "location", "TEXT DEFAULT ''"),
    ("users", "email", "TEXT DEFAULT ''"),
    ("users", "phone", "TEXT DEFAULT ''"),
    ("users", "background_image", "TEXT DEFAULT ''"),
    ("user_logs", "detail", "TEXT DEFAULT ''"),
    ("kunbi_transactions", "packet_count", "INTEGER DEFAULT 1"),
)

INDEXES = (
    ("messages", "sender_id"),
    ("messages", "receiver_id"),
    ("messages", "group_id"),
    ("messages", "created_at"),
    ("group_members", "user_id"),
    ("kunbi_transactions", "parent_id"),
    ("notifications", "user_id"),
    ("files", "user_id"),
)


def _deduplicate_friends(conn):
    """Merge duplicate legacy edges while keeping the oldest ID and custom data."""
    duplicate_pairs = conn.execute(
        """SELECT user_id, friend_id FROM friends
           GROUP BY user_id, friend_id HAVING COUNT(*) > 1"""
    ).fetchall()
    for user_id, friend_id in duplicate_pairs:
        rows = conn.execute(
            """SELECT id, nickname, group_name FROM friends
               WHERE user_id = ? AND friend_id = ? ORDER BY id""",
            (user_id, friend_id),
        ).fetchall()
        keep_id = rows[0][0]
        nickname = next((row[1] for row in reversed(rows) if row[1]), "")
        group_name = next((row[2] for row in reversed(rows) if row[2]), "我的好友")
        conn.execute(
            "UPDATE friends SET nickname = ?, group_name = ? WHERE id = ?",
            (nickname, group_name, keep_id),
        )
        conn.execute(
            "DELETE FROM friends WHERE user_id = ? AND friend_id = ? AND id != ?",
            (user_id, friend_id, keep_id),
        )


def ensure_schema(conn):
    """Create or upgrade schema without dropping non-duplicate user data."""
    with conn:
        for ddl in BASE_TABLES:
            conn.execute(ddl)
        for ddl in EXTRA_TABLES.values():
            conn.execute(ddl)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS files (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                filename TEXT NOT NULL,
                original_name TEXT,
                file_path TEXT NOT NULL,
                file_size INTEGER DEFAULT 0,
                file_type TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(user_id) REFERENCES users(id)
            )
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS conversation_clears (
                user_id INTEGER NOT NULL,
                chat_type TEXT NOT NULL,
                target_id INTEGER NOT NULL,
                last_message_id INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY(user_id, chat_type, target_id),
                FOREIGN KEY(user_id) REFERENCES users(id)
            )
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS tasks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'in_progress', 'in_review', 'completed')),
                created_by INTEGER NOT NULL,
                creator_name TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS task_assignees (
                task_id INTEGER NOT NULL,
                user_id INTEGER NOT NULL,
                assigned_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (task_id, user_id),
                FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS task_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                task_id INTEGER NOT NULL,
                actor_id INTEGER NOT NULL,
                actor_name TEXT NOT NULL,
                action TEXT NOT NULL CHECK (action IN ('created', 'submitted', 'approved', 'returned')),
                description TEXT NOT NULL DEFAULT '',
                attachments_json TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE RESTRICT
            )
        """)
        # Reports retain the exact message context as an audit snapshot, even
        # if the original message is later recalled or removed.
        conn.execute("""
            CREATE TABLE IF NOT EXISTS message_reports (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                message_id INTEGER NOT NULL,
                reporter_id INTEGER NOT NULL,
                sender_id INTEGER NOT NULL,
                message_type TEXT NOT NULL DEFAULT 'text',
                message_content TEXT NOT NULL,
                reason TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'resolved', 'dismissed')),
                review_note TEXT NOT NULL DEFAULT '',
                reviewed_by INTEGER,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                reviewed_at TEXT
            )
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS message_report_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                report_id INTEGER NOT NULL,
                actor_id INTEGER NOT NULL,
                actor_name TEXT NOT NULL,
                action TEXT NOT NULL CHECK (action IN ('submitted', 'resolved', 'dismissed')),
                detail TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
        """)
        conn.execute("""
            CREATE TRIGGER IF NOT EXISTS task_events_no_update
            BEFORE UPDATE ON task_events
            BEGIN
                SELECT RAISE(ABORT, 'task events are immutable');
            END
        """)
        conn.execute("""
            CREATE TRIGGER IF NOT EXISTS task_events_no_delete
            BEFORE DELETE ON task_events
            BEGIN
                SELECT RAISE(ABORT, 'task events are immutable');
            END
        """)
        conn.execute("""
            CREATE TRIGGER IF NOT EXISTS message_report_events_no_update
            BEFORE UPDATE ON message_report_events
            BEGIN
                SELECT RAISE(ABORT, 'message report events are immutable');
            END
        """)
        conn.execute("""
            CREATE TRIGGER IF NOT EXISTS message_report_events_no_delete
            BEFORE DELETE ON message_report_events
            BEGIN
                SELECT RAISE(ABORT, 'message report events are immutable');
            END
        """)
        conn.execute("""
            CREATE TRIGGER IF NOT EXISTS message_reports_no_delete
            BEFORE DELETE ON message_reports
            BEGIN
                SELECT RAISE(ABORT, 'message reports are retained');
            END
        """)
        conn.execute("CREATE INDEX IF NOT EXISTS idx_tasks_status_updated ON tasks(status, updated_at)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_task_assignees_user ON task_assignees(user_id, task_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_task_events_task_created ON task_events(task_id, created_at, id)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_message_reports_status_created ON message_reports(status, created_at, id)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_message_report_events_report_created ON message_report_events(report_id, created_at, id)")
        for table, column, definition in EXTRA_COLUMNS + ADDITIONAL_COLUMNS:
            existing = {
                row[1] for row in conn.execute(f'PRAGMA table_info("{table}")')
            }
            if column not in existing:
                conn.execute(
                    f'ALTER TABLE "{table}" ADD COLUMN "{column}" {definition}'
                )
        for table, column in INDEXES:
            conn.execute(
                f'CREATE INDEX IF NOT EXISTS idx_{table}_{column} '
                f'ON "{table}"("{column}")'
            )
        _deduplicate_friends(conn)
        conn.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_friends_unique "
            "ON friends(user_id, friend_id)"
        )
        conn.execute("PRAGMA user_version = 6")


def seed_demo(conn):
    """Insert local demo fixtures only when explicitly requested."""
    from .security import hash_password

    with conn:
        demo_users = (
            ("admin", "admin123", "系统管理员", 999, 1),
            ("user", "user123", "测试用户", 100, 0),
        )
        for username, password, nickname, balance, is_admin in demo_users:
            conn.execute(
                """INSERT OR IGNORE INTO users
                   (username, password_hash, nickname, kunbi, is_admin)
                   VALUES (?, ?, ?, ?, ?)""",
                (username, hash_password(password), nickname, balance, is_admin),
            )
        owner_id = conn.execute(
            "SELECT id FROM users WHERE username = 'admin'"
        ).fetchone()[0]
        group = conn.execute(
            "SELECT id FROM groups WHERE name = ? AND creator_id = ?",
            ("全体成员群", owner_id),
        ).fetchone()
        if group is None:
            group_id = conn.execute(
                "INSERT INTO groups(name, creator_id, description) VALUES (?, ?, ?)",
                ("全体成员群", owner_id, "从一个问候开始，让灵感在这里相遇。"),
            ).lastrowid
        else:
            group_id = group[0]
        for row in conn.execute("SELECT id FROM users").fetchall():
            role = "admin" if row[0] == owner_id else "member"
            conn.execute(
                """INSERT OR IGNORE INTO group_members(group_id, user_id, role)
                   VALUES (?, ?, ?)""",
                (group_id, row[0], role),
            )

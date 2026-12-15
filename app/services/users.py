"""User lifecycle operations shared by self-service and administration."""


def delete_user_data(conn, user_id):
    """Delete a user and dependent records in foreign-key-safe order.

    `conn` must be an open transaction. This operation is intentionally
    database-only so callers can atomically combine deletion with auditing.
    """
    group_ids = [
        row[0]
        for row in conn.execute(
            "SELECT id FROM groups WHERE creator_id = ?", (user_id,)
        ).fetchall()
    ]

    tx_ids = [
        row[0]
        for row in conn.execute(
            "SELECT id FROM kunbi_transactions WHERE sender_id = ? OR receiver_id = ?",
            (user_id, user_id),
        ).fetchall()
    ]
    if group_ids:
        marks = ",".join("?" for _ in group_ids)
        tx_ids.extend(
            row[0]
            for row in conn.execute(
                f"SELECT id FROM kunbi_transactions WHERE group_id IN ({marks})",
                group_ids,
            ).fetchall()
        )
        conn.execute(
            f"DELETE FROM messages WHERE group_id IN ({marks})", group_ids
        )
        conn.execute(
            f"DELETE FROM group_announcements WHERE group_id IN ({marks})",
            group_ids,
        )
        conn.execute(
            f"DELETE FROM group_members WHERE group_id IN ({marks})", group_ids
        )

    tx_ids = sorted(set(tx_ids))
    if tx_ids:
        marks = ",".join("?" for _ in tx_ids)
        # Red-packet claims point to their parent transaction. Remove children
        # first, including claims made by other users.
        conn.execute(
            f"DELETE FROM kunbi_transactions WHERE parent_id IN ({marks})", tx_ids
        )
        conn.execute(
            f"DELETE FROM kunbi_transactions WHERE id IN ({marks})", tx_ids
        )

    mail_ids = [
        row[0]
        for row in conn.execute(
            "SELECT id FROM mail WHERE sender_id = ? OR receiver_id = ?",
            (user_id, user_id),
        ).fetchall()
    ]
    if mail_ids:
        marks = ",".join("?" for _ in mail_ids)
        conn.execute(
            f"DELETE FROM mail_attachments WHERE mail_id IN ({marks})", mail_ids
        )
        conn.execute(f"DELETE FROM mail WHERE id IN ({marks})", mail_ids)

    # Clear other references before removing the user row.
    conn.execute(
        "DELETE FROM messages WHERE sender_id = ? OR receiver_id = ?",
        (user_id, user_id),
    )
    conn.execute(
        "DELETE FROM group_members WHERE user_id = ?", (user_id,)
    )
    conn.execute(
        "DELETE FROM group_announcements WHERE creator_id = ?", (user_id,)
    )
    conn.execute(
        "DELETE FROM friends WHERE user_id = ? OR friend_id = ?",
        (user_id, user_id),
    )
    conn.execute(
        "DELETE FROM friend_requests WHERE sender_id = ? OR receiver_id = ?",
        (user_id, user_id),
    )
    conn.execute(
        "DELETE FROM blacklist WHERE user_id = ? OR blocked_user_id = ?",
        (user_id, user_id),
    )
    conn.execute("DELETE FROM notifications WHERE user_id = ?", (user_id,))
    conn.execute("DELETE FROM files WHERE user_id = ?", (user_id,))
    conn.execute("DELETE FROM emoji_favorites WHERE user_id = ?", (user_id,))
    conn.execute("DELETE FROM user_settings WHERE user_id = ?", (user_id,))
    conn.execute("DELETE FROM user_logs WHERE user_id = ?", (user_id,))
    conn.execute("DELETE FROM conversation_clears WHERE user_id = ?", (user_id,))
    conn.execute(
        "UPDATE system_logs SET user_id = NULL WHERE user_id = ?", (user_id,)
    )
    if group_ids:
        marks = ",".join("?" for _ in group_ids)
        conn.execute(f"DELETE FROM groups WHERE id IN ({marks})", group_ids)
    conn.execute("DELETE FROM users WHERE id = ?", (user_id,))

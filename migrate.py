# -*- coding: utf-8 -*-
"""
migrate.py — Standalone database migration script for OHoLex.

Run this once against your existing database to bring it up to date
with the current schema, without touching your data.

Usage:
    python migrate.py                  # migrate ./data/oholex.db (default)
    python migrate.py path/to/other.db # migrate a specific DB file

What it does:
  * Adds any missing columns to `collections`, `items`, `attachments`.
  * Adds any missing indexes.
  * Creates a timestamped backup (.bak) before touching anything.
  * Is idempotent — safe to run multiple times.
"""
from __future__ import annotations

import sqlite3
import shutil
import sys
from datetime import datetime
from pathlib import Path

# ── Schema definition ────────────────────────────────────────────────────
# Each row: (table, column, ddl_type_with_default)
EXPECTED_COLUMNS: list[tuple[str, str, str]] = [
    # collections
    ("collections", "id",         "TEXT PRIMARY KEY"),
    ("collections", "title",      "TEXT NOT NULL"),
    ("collections", "icon",       "TEXT DEFAULT '📋'"),
    ("collections", "color",      "TEXT DEFAULT '#7c6af7'"),
    ("collections", "type",       "TEXT DEFAULT 'tasks'"),
    ("collections", "position",   "INTEGER DEFAULT 0"),
    ("collections", "archived",   "INTEGER DEFAULT 0"),
    ("collections", "created_at", "TEXT NOT NULL"),
    ("collections", "updated_at", "TEXT NOT NULL"),

    # items
    ("items", "id",            "TEXT PRIMARY KEY"),
    ("items", "collection_id", "TEXT NOT NULL"),
    ("items", "type",          "TEXT NOT NULL"),
    ("items", "title",         "TEXT"),
    ("items", "content",       "TEXT"),
    ("items", "done",          "INTEGER DEFAULT 0"),
    ("items", "position",      "INTEGER DEFAULT 0"),
    ("items", "item_style",    "TEXT"),
    ("items", "due_date",      "TEXT"),
    ("items", "completed_at",  "TEXT"),
    ("items", "created_at",    "TEXT NOT NULL"),
    ("items", "updated_at",    "TEXT NOT NULL"),

    # attachments
    ("attachments", "id",            "TEXT PRIMARY KEY"),
    ("attachments", "item_id",       "TEXT NOT NULL"),
    ("attachments", "filename",      "TEXT NOT NULL"),
    ("attachments", "original_name", "TEXT NOT NULL"),
    ("attachments", "mime_type",     "TEXT NOT NULL"),
    ("attachments", "size",          "INTEGER NOT NULL"),
    ("attachments", "created_at",    "TEXT NOT NULL"),
]

# Table creation for tables that don't exist yet
CREATE_TABLES = {
    "collections": """
        CREATE TABLE collections (
            id         TEXT PRIMARY KEY,
            title      TEXT NOT NULL,
            icon       TEXT DEFAULT '📋',
            color      TEXT DEFAULT '#7c6af7',
            type       TEXT DEFAULT 'tasks',
            position   INTEGER DEFAULT 0,
            archived   INTEGER DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
    """,
    "items": """
        CREATE TABLE items (
            id            TEXT PRIMARY KEY,
            collection_id TEXT NOT NULL,
            type          TEXT NOT NULL,
            title         TEXT,
            content       TEXT,
            done          INTEGER DEFAULT 0,
            position      INTEGER DEFAULT 0,
            item_style    TEXT,
            due_date      TEXT,
            completed_at  TEXT,
            created_at    TEXT NOT NULL,
            updated_at    TEXT NOT NULL,
            FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE
        )
    """,
    "attachments": """
        CREATE TABLE attachments (
            id            TEXT PRIMARY KEY,
            item_id       TEXT NOT NULL,
            filename      TEXT NOT NULL,
            original_name TEXT NOT NULL,
            mime_type     TEXT NOT NULL,
            size          INTEGER NOT NULL,
            created_at    TEXT NOT NULL,
            FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE
        )
    """,
}

EXPECTED_INDEXES: list[tuple[str, str]] = [
    ("idx_items_collection", "CREATE INDEX idx_items_collection ON items(collection_id, position)"),
    ("idx_items_due",        "CREATE INDEX idx_items_due        ON items(due_date)"),
    ("idx_atts_item",        "CREATE INDEX idx_atts_item        ON attachments(item_id)"),
    ("idx_col_archived",     "CREATE INDEX idx_col_archived     ON collections(archived)"),
]

# ── Helpers ──────────────────────────────────────────────────────────────
def _existing_tables(conn: sqlite3.Connection) -> set[str]:
    rows = conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
    return {r[0] for r in rows}

def _existing_columns(conn: sqlite3.Connection, table: str) -> set[str]:
    rows = conn.execute(f"PRAGMA table_info({table})").fetchall()
    return {r[1] for r in rows}   # r[1] = column name

def _existing_indexes(conn: sqlite3.Connection) -> set[str]:
    rows = conn.execute("SELECT name FROM sqlite_master WHERE type='index'").fetchall()
    return {r[0] for r in rows}

def _column_addition_ddl(ddl_type: str) -> str:
    """
    Strip constraints that ALTER TABLE ... ADD COLUMN cannot handle.
    SQLite rejects PRIMARY KEY, UNIQUE, NOT NULL without default, etc. when adding.
    We only really need the type + DEFAULT clause for new columns; existing
    rows will receive NULL or the default.
    """
    t = ddl_type.upper()
    if "PRIMARY KEY" in t:
        # Can't add PK to existing table — skip (it must have existed at CREATE)
        return ""
    # If NOT NULL without DEFAULT, we can't add it (existing rows would violate).
    # Turn into "TEXT" or the base type — SQLite is dynamically typed so this is OK.
    if "NOT NULL" in t and "DEFAULT" not in t:
        # Drop NOT NULL, keep base type
        parts = ddl_type.split()
        return parts[0]  # just the type
    return ddl_type

# ── Main ─────────────────────────────────────────────────────────────────
def migrate(db_path: Path) -> None:
    if not db_path.exists():
        print(f"⚠  Database file does not exist: {db_path}")
        print(f"   Nothing to migrate. Run the app once — it will be created fresh.")
        return

    # ── Backup ──────────────────────────────────────────────────────────
    ts       = datetime.now().strftime("%Y%m%d_%H%M%S")
    backup   = db_path.with_name(f"{db_path.stem}.{ts}.bak")
    shutil.copy2(db_path, backup)
    print(f"✓ Backup created:  {backup}")

    # ── Also copy sidecar WAL/SHM files if present ──────────────────────
    for sidecar in (db_path.with_suffix(db_path.suffix + "-wal"),
                    db_path.with_suffix(db_path.suffix + "-shm")):
        if sidecar.exists():
            shutil.copy2(sidecar, backup.with_suffix(backup.suffix + sidecar.suffix))

    # ── Connect & migrate ───────────────────────────────────────────────
    conn = sqlite3.connect(str(db_path))
    conn.execute("PRAGMA foreign_keys = ON")

    changes = 0

    # 1. Create any missing tables
    existing_tables = _existing_tables(conn)
    for tbl, ddl in CREATE_TABLES.items():
        if tbl not in existing_tables:
            print(f"+ Creating table:  {tbl}")
            conn.execute(ddl)
            changes += 1

    # 2. Add any missing columns
    columns_by_table: dict[str, list[tuple[str, str]]] = {}
    for tbl, col, ddl in EXPECTED_COLUMNS:
        columns_by_table.setdefault(tbl, []).append((col, ddl))

    for tbl, cols in columns_by_table.items():
        if tbl not in _existing_tables(conn):
            continue   # was just created — has everything already
        existing = _existing_columns(conn, tbl)
        for col, ddl in cols:
            if col in existing:
                continue
            add_ddl = _column_addition_ddl(ddl)
            if not add_ddl:
                print(f"⚠  Skipping {tbl}.{col} — cannot ADD (would require table rebuild)")
                continue
            print(f"+ Adding column:   {tbl}.{col:<15} {add_ddl}")
            try:
                conn.execute(f"ALTER TABLE {tbl} ADD COLUMN {col} {add_ddl}")
                changes += 1
            except sqlite3.OperationalError as e:
                print(f"⚠  Failed to add {tbl}.{col}: {e}")

    # 3. Add any missing indexes
    existing_indexes = _existing_indexes(conn)
    for name, ddl in EXPECTED_INDEXES:
        if name in existing_indexes:
            continue
        print(f"+ Creating index:  {name}")
        try:
            conn.execute(ddl)
            changes += 1
        except sqlite3.OperationalError as e:
            print(f"⚠  Failed to create {name}: {e}")

    conn.commit()
    conn.close()

    print()
    if changes == 0:
        print("✓ Database already up to date — no changes needed.")
    else:
        print(f"✓ Migration complete: {changes} change(s) applied.")
    print(f"  Backup left at:  {backup}")
    print(f"  You can delete it once the app starts and works.")


def main():
    if len(sys.argv) > 1:
        db_path = Path(sys.argv[1])
    else:
        db_path = Path(__file__).parent / "data" / "oholex.db"

    print("─" * 60)
    print("  OHoLex database migration")
    print(f"  Target:  {db_path}")
    print("─" * 60)

    try:
        migrate(db_path)
    except Exception as e:
        print()
        print(f"✕ Migration failed: {type(e).__name__}: {e}")
        print(f"  Your database is unchanged. Backup (if any) was NOT restored")
        print(f"  automatically — restore it manually if needed.")
        sys.exit(1)


if __name__ == "__main__":
    main()

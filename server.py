#!/usr/bin/env python3
import json
import os
import sqlite3
from datetime import datetime
from http.server import HTTPServer, BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlparse, parse_qs

ROOT = Path(__file__).resolve().parent
DB_PATH = ROOT / "calendar.db"

BASE_COLUMNS = [
    {"name": "Project Name", "kind": "project_name"},
    {"name": "Calendar Name", "kind": "calendar_name"},
    {"name": "Event Name", "kind": "event_name"},
    {"name": "Start Date", "kind": "start_date"},
    {"name": "End Date", "kind": "end_date"},
    {"name": "All Day", "kind": "all_day"},
]

BASE_KINDS = [column["kind"] for column in BASE_COLUMNS]


def dict_factory(cursor, row):
    fields = [col[0] for col in cursor.description]
    return {fields[i]: row[i] for i in range(len(fields))}


def get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = dict_factory
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db():
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS sheet_columns (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              name TEXT NOT NULL,
              position INTEGER NOT NULL,
              kind TEXT NOT NULL DEFAULT 'text',
              created_at TEXT NOT NULL,
              updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sheet_rows (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              position INTEGER NOT NULL,
              created_at TEXT NOT NULL,
              updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sheet_cells (
              row_id INTEGER NOT NULL,
              column_id INTEGER NOT NULL,
              value TEXT NOT NULL DEFAULT '',
              updated_at TEXT NOT NULL,
              PRIMARY KEY (row_id, column_id),
              FOREIGN KEY (row_id) REFERENCES sheet_rows(id) ON DELETE CASCADE,
              FOREIGN KEY (column_id) REFERENCES sheet_columns(id) ON DELETE CASCADE
            );
            """
        )

        existing = conn.execute("SELECT COUNT(*) AS count FROM sheet_columns").fetchone()["count"]
        if existing == 0:
            now = datetime.utcnow().isoformat()
            for idx, column in enumerate(BASE_COLUMNS):
                conn.execute(
                    "INSERT INTO sheet_columns(name, position, kind, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
                    (column["name"], idx, column["kind"], now, now),
                )
        else:
            for idx, column in enumerate(BASE_COLUMNS):
                conn.execute(
                    "UPDATE sheet_columns SET kind=? WHERE position=? AND (kind='text' OR kind='')",
                    (column["kind"], idx),
                )
        ensure_base_columns(conn)


def ensure_base_columns(conn):
    now = datetime.utcnow().isoformat()
    current = conn.execute(
        "SELECT id, name, position, kind FROM sheet_columns ORDER BY position ASC, id ASC"
    ).fetchall()
    by_kind = {row["kind"]: row for row in current}
    max_pos = max([row["position"] for row in current], default=-1)

    for column in BASE_COLUMNS:
        if column["kind"] in by_kind:
            continue
        max_pos += 1
        conn.execute(
            "INSERT INTO sheet_columns(name, position, kind, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
            (column["name"], max_pos, column["kind"], now, now),
        )

    all_cols = conn.execute("SELECT id, name, kind FROM sheet_columns ORDER BY position ASC, id ASC").fetchall()
    kind_rank = {kind: idx for idx, kind in enumerate(BASE_KINDS)}
    all_cols.sort(key=lambda col: (0, kind_rank[col["kind"]]) if col["kind"] in kind_rank else (1, col["id"]))

    for idx, col in enumerate(all_cols):
        if col["kind"] in kind_rank:
            base_label = BASE_COLUMNS[kind_rank[col["kind"]]]["name"]
            conn.execute(
                "UPDATE sheet_columns SET name=?, position=?, updated_at=? WHERE id=?",
                (base_label, idx, now, col["id"]),
            )
        else:
            conn.execute(
                "UPDATE sheet_columns SET position=?, updated_at=? WHERE id=?",
                (idx, now, col["id"]),
            )


def read_json(req):
    length = int(req.headers.get("Content-Length", "0") or 0)
    if length == 0:
        return {}
    raw = req.rfile.read(length)
    return json.loads(raw.decode("utf-8"))


def send_json(req, status, payload):
    body = json.dumps(payload).encode("utf-8")
    req.send_response(status)
    req.send_header("Content-Type", "application/json; charset=utf-8")
    req.send_header("Content-Length", str(len(body)))
    req.end_headers()
    req.wfile.write(body)


def now_iso():
    return datetime.utcnow().isoformat()


def get_sheet_state(conn):
    columns = conn.execute(
        "SELECT id, name, position, kind FROM sheet_columns ORDER BY position ASC, id ASC"
    ).fetchall()
    rows = conn.execute(
        "SELECT id, position FROM sheet_rows ORDER BY position ASC, id ASC"
    ).fetchall()

    row_ids = [row["id"] for row in rows]
    cells_map = {}
    if row_ids:
        placeholders = ",".join(["?"] * len(row_ids))
        cells = conn.execute(
            f"SELECT row_id, column_id, value FROM sheet_cells WHERE row_id IN ({placeholders})",
            row_ids,
        ).fetchall()
        for cell in cells:
            cells_map.setdefault(str(cell["row_id"]), {})[str(cell["column_id"])] = cell["value"]

    return {
        "columns": columns,
        "rows": rows,
        "cells": cells_map,
    }


class Handler(BaseHTTPRequestHandler):
    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/sheet":
            with get_conn() as conn:
                return send_json(self, 200, get_sheet_state(conn))

        return self.serve_static(parsed.path)

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/rows":
            query = parse_qs(parsed.query or "")
            raw_position = query.get("position", [None])[0]
            with get_conn() as conn:
                max_pos_row = conn.execute("SELECT COALESCE(MAX(position), -1) AS p FROM sheet_rows").fetchone()
                max_pos = int(max_pos_row["p"])
                pos = max_pos + 1
                if raw_position is not None:
                    try:
                        requested = int(raw_position)
                    except ValueError:
                        requested = 0
                    pos = max(0, min(max_pos + 1, requested))
                    conn.execute(
                        "UPDATE sheet_rows SET position = position + 1, updated_at = ? WHERE position >= ?",
                        (now_iso(), pos),
                    )
                ts = now_iso()
                cur = conn.execute(
                    "INSERT INTO sheet_rows(position, created_at, updated_at) VALUES (?, ?, ?)",
                    (pos, ts, ts),
                )
                row_id = cur.lastrowid
                return send_json(self, 201, {"id": row_id, "position": pos})

        if parsed.path == "/api/columns":
            payload = read_json(self)
            name = str(payload.get("name", "")).strip() or "New Column"
            with get_conn() as conn:
                max_pos_row = conn.execute("SELECT COALESCE(MAX(position), -1) AS p FROM sheet_columns").fetchone()
                pos = int(max_pos_row["p"]) + 1
                ts = now_iso()
                cur = conn.execute(
                    "INSERT INTO sheet_columns(name, position, kind, created_at, updated_at) VALUES (?, ?, 'custom', ?, ?)",
                    (name, pos, ts, ts),
                )
                return send_json(self, 201, {"id": cur.lastrowid, "name": name, "position": pos, "kind": "custom"})

        if parsed.path == "/api/cells/batch":
            payload = read_json(self)
            updates = payload.get("updates", [])
            if not isinstance(updates, list):
                return send_json(self, 400, {"error": "updates must be an array"})

            ts = now_iso()
            with get_conn() as conn:
                for item in updates:
                    row_id = int(item.get("rowId"))
                    col_id = int(item.get("columnId"))
                    value = str(item.get("value", ""))
                    conn.execute(
                        """
                        INSERT INTO sheet_cells(row_id, column_id, value, updated_at)
                        VALUES (?, ?, ?, ?)
                        ON CONFLICT(row_id, column_id)
                        DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at
                        """,
                        (row_id, col_id, value, ts),
                    )
            return send_json(self, 200, {"ok": True, "updated": len(updates)})

        if parsed.path == "/api/sheet/replace":
            payload = read_json(self)
            next_state = payload.get("state", {})
            columns = next_state.get("columns", [])
            rows = next_state.get("rows", [])
            cells = next_state.get("cells", {})
            if not isinstance(columns, list) or not isinstance(rows, list) or not isinstance(cells, dict):
                return send_json(self, 400, {"error": "Invalid state payload"})

            with get_conn() as conn:
                conn.execute("DELETE FROM sheet_cells")
                conn.execute("DELETE FROM sheet_rows")
                conn.execute("DELETE FROM sheet_columns")

                for idx, column in enumerate(columns):
                    name = str(column.get("name", "")).strip() or f"Column {idx + 1}"
                    kind = str(column.get("kind", "")).strip() or "custom"
                    conn.execute(
                        "INSERT INTO sheet_columns(id, name, position, kind, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
                        (int(column["id"]), name, idx, kind, now_iso(), now_iso()),
                    )

                for idx, row in enumerate(rows):
                    conn.execute(
                        "INSERT INTO sheet_rows(id, position, created_at, updated_at) VALUES (?, ?, ?, ?)",
                        (int(row["id"]), idx, now_iso(), now_iso()),
                    )

                for row_id, row_cells in cells.items():
                    for col_id, value in (row_cells or {}).items():
                        conn.execute(
                            "INSERT INTO sheet_cells(row_id, column_id, value, updated_at) VALUES (?, ?, ?, ?)",
                            (int(row_id), int(col_id), str(value or ""), now_iso()),
                        )

                ensure_base_columns(conn)
            return send_json(self, 200, {"ok": True})

        send_json(self, 404, {"error": "Not found"})

    def do_PATCH(self):
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/columns/"):
            raw_id = parsed.path.rsplit("/", 1)[-1]
            if raw_id == "reorder":
                payload = read_json(self)
                order = payload.get("order", [])
                if not isinstance(order, list):
                    return send_json(self, 400, {"error": "order must be array"})
                with get_conn() as conn:
                    for idx, col_id in enumerate(order):
                        conn.execute(
                            "UPDATE sheet_columns SET position=?, updated_at=? WHERE id=?",
                            (idx, now_iso(), int(col_id)),
                        )
                return send_json(self, 200, {"ok": True})

            payload = read_json(self)
            name = str(payload.get("name", "")).strip()
            if not name:
                return send_json(self, 400, {"error": "name is required"})
            with get_conn() as conn:
                conn.execute(
                    "UPDATE sheet_columns SET name=?, updated_at=? WHERE id=?",
                    (name, now_iso(), int(raw_id)),
                )
            return send_json(self, 200, {"ok": True})

        send_json(self, 404, {"error": "Not found"})

    def do_DELETE(self):
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/rows/"):
            row_id = int(parsed.path.rsplit("/", 1)[-1])
            with get_conn() as conn:
                conn.execute("DELETE FROM sheet_rows WHERE id=?", (row_id,))
            return send_json(self, 200, {"ok": True})

        if parsed.path.startswith("/api/columns/"):
            col_id = int(parsed.path.rsplit("/", 1)[-1])
            with get_conn() as conn:
                total = conn.execute("SELECT COUNT(*) AS c FROM sheet_columns").fetchone()["c"]
                if total <= 1:
                    return send_json(self, 400, {"error": "At least one column must remain"})
                conn.execute("DELETE FROM sheet_columns WHERE id=?", (col_id,))
            return send_json(self, 200, {"ok": True})

        send_json(self, 404, {"error": "Not found"})

    def serve_static(self, path):
        path = "/index.html" if path in ("/", "") else path
        candidate = (ROOT / path.lstrip("/")).resolve()

        if ROOT not in candidate.parents and candidate != ROOT:
            self.send_error(403)
            return

        if not candidate.exists() or not candidate.is_file():
            self.send_error(404)
            return

        content_type = "text/plain; charset=utf-8"
        if candidate.suffix == ".html":
            content_type = "text/html; charset=utf-8"
        elif candidate.suffix == ".css":
            content_type = "text/css; charset=utf-8"
        elif candidate.suffix == ".js":
            content_type = "application/javascript; charset=utf-8"
        elif candidate.suffix == ".json":
            content_type = "application/json; charset=utf-8"

        data = candidate.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def main():
    init_db()
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "8000"))
    server = HTTPServer((host, port), Handler)
    print(f"Serving on http://{host}:{port}")
    server.serve_forever()


if __name__ == "__main__":
    main()

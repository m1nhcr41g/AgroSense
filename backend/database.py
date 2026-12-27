"""
SQLite persistence layer for Smart Irrigation IoT.
Stores config, telemetry logs, watering sessions with 5-minute feedback, and alerts.
"""

from __future__ import annotations

import math
import random
import sqlite3
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional

DB_PATH = Path(__file__).parent / "irrigation.db"


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    conn = get_conn()
    cur = conn.cursor()

    cur.executescript(
        """
        CREATE TABLE IF NOT EXISTS config (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            mode TEXT NOT NULL DEFAULT 'AUTO',
            moisture_threshold REAL NOT NULL DEFAULT 40.0,
            target_moisture REAL NOT NULL DEFAULT 65.0,
            max_watering_seconds INTEGER NOT NULL DEFAULT 60,
            tank_capacity_liters REAL NOT NULL DEFAULT 10.0,
            tank_remaining_liters REAL NOT NULL DEFAULT 7.4,
            pump_rate_lpm REAL NOT NULL DEFAULT 1.5,
            cooldown_minutes INTEGER NOT NULL DEFAULT 15,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS telemetry_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp TEXT NOT NULL,
            soil_moisture REAL NOT NULL,
            soil_raw INTEGER NOT NULL,
            temperature REAL NOT NULL,
            air_humidity REAL NOT NULL,
            light_lux REAL NOT NULL,
            pump_on INTEGER NOT NULL DEFAULT 0,
            valve_on INTEGER NOT NULL DEFAULT 0,
            wifi_rssi INTEGER NOT NULL DEFAULT -58
        );

        CREATE TABLE IF NOT EXISTS watering_sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            started_at TEXT NOT NULL,
            ended_at TEXT,
            trigger_source TEXT NOT NULL,
            before_soil REAL NOT NULL,
            before_temp REAL NOT NULL,
            before_humidity REAL NOT NULL,
            before_light REAL NOT NULL,
            target_moisture REAL NOT NULL DEFAULT 65.0,
            ai_predicted_seconds INTEGER NOT NULL DEFAULT 0,
            duration_seconds INTEGER NOT NULL,
            after_soil_5m REAL,
            feedback_status TEXT NOT NULL DEFAULT 'pending',
            feedback_note TEXT DEFAULT '',
            feedback_at TEXT,
            used_for_training INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS alerts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            created_at TEXT NOT NULL,
            severity TEXT NOT NULL,
            category TEXT NOT NULL,
            title TEXT NOT NULL,
            message TEXT NOT NULL,
            is_read INTEGER NOT NULL DEFAULT 0
        );
        """
    )

    # Seed default config if empty
    cur.execute("SELECT COUNT(*) FROM config")
    if cur.fetchone()[0] == 0:
        cur.execute(
            """
            INSERT INTO config (
                id, mode, moisture_threshold, target_moisture,
                max_watering_seconds, tank_capacity_liters, tank_remaining_liters,
                pump_rate_lpm, cooldown_minutes, updated_at
            ) VALUES (1, 'AUTO', 40.0, 65.0, 60, 10.0, 7.6, 1.5, 15, ?)
            """,
            (datetime.now().isoformat(timespec="seconds"),),
        )

    # Seed realistic 7-day historical telemetry & watering sessions if empty
    cur.execute("SELECT COUNT(*) FROM telemetry_logs")
    if cur.fetchone()[0] == 0:
        _seed_initial_data(cur)

    conn.commit()
    conn.close()


def _seed_initial_data(cur: sqlite3.Cursor) -> None:
    now = datetime.now().replace(minute=0, second=0, microsecond=0)
    rng = random.Random(42)

    # 7 days of hourly telemetry (168 points) with realistic diurnal cycle
    # Soil drops fastest during 11:00 - 15:00 when sun & heat peak
    soil = 62.0
    for hours_ago in range(167, -1, -1):
        ts = now - timedelta(hours=hours_ago)
        h = ts.hour

        # Diurnal temperature & light curve
        day_wave = math.sin(math.pi * max(0, min(14, h - 6)) / 14.0) if 6 <= h <= 20 else 0.0
        temp = round(23.5 + 9.5 * day_wave + rng.uniform(-0.8, 0.8), 1)
        hum = round(max(38.0, min(88.0, 78.0 - 24.0 * day_wave + rng.uniform(-2.5, 2.5))), 1)
        lux = round(max(120.0, 34000.0 * (day_wave ** 1.4) + rng.uniform(-500, 800)) if 6 <= h <= 19 else rng.uniform(15, 65), 0)

        # Evaporation rate peaks at noon (11h-15h)
        evap = 0.6 + 3.1 * (day_wave ** 1.3) + (0.6 if 11 <= h <= 15 else 0.0)
        soil = max(18.0, soil - evap + rng.uniform(-0.3, 0.3))
        pump_on = 0

        if soil < 37.0 and hours_ago > 1:
            soil_before = round(soil, 1)
            dur = int(round(max(18, min(48, (65 - soil_before) * 0.95 + (temp - 24) * 0.8))))
            soil = min(72.0, soil + dur * 0.78 + rng.uniform(-2.0, 2.5))
            pump_on = 1

            # Log some realistic past watering sessions (most with feedback, latest pending)
            if hours_ago <= 96:
                if hours_ago <= 5:
                    fb_status = "pending"
                    after_5m = None
                    fb_at = None
                    fb_note = ""
                    used = 0
                else:
                    after_5m = round(soil, 1)
                    if after_5m < 57:
                        fb_status = "too_dry"
                        fb_note = "Đất vẫn hơi khô sau 5 phút, cần tăng thêm vài giây."
                    elif after_5m > 73:
                        fb_status = "too_wet"
                        fb_note = "Độ ẩm hơi cao, giảm nhẹ thời gian tưới."
                    else:
                        fb_status = "ideal"
                        fb_note = "Độ ẩm đạt mức lý tưởng sau 5 phút."
                    fb_at = (ts + timedelta(minutes=6)).isoformat(timespec="seconds")
                    used = 1

                cur.execute(
                    """
                    INSERT INTO watering_sessions (
                        started_at, ended_at, trigger_source,
                        before_soil, before_temp, before_humidity, before_light,
                        target_moisture, ai_predicted_seconds, duration_seconds,
                        after_soil_5m, feedback_status, feedback_note, feedback_at, used_for_training
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, 65.0, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        ts.isoformat(timespec="seconds"),
                        (ts + timedelta(seconds=dur)).isoformat(timespec="seconds"),
                        "AUTO",
                        soil_before,
                        temp,
                        hum,
                        lux,
                        dur,
                        dur,
                        after_5m,
                        fb_status,
                        fb_note,
                        fb_at,
                        used,
                    ),
                )

        # Convert moisture % to realistic ESP32 ADC raw (dry ~3100, wet ~1100)
        soil_raw = int(round(3200 - (soil / 100.0) * 2100))
        cur.execute(
            """
            INSERT INTO telemetry_logs (
                timestamp, soil_moisture, soil_raw, temperature,
                air_humidity, light_lux, pump_on, valve_on, wifi_rssi
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                ts.isoformat(timespec="seconds"),
                round(soil, 1),
                soil_raw,
                temp,
                hum,
                lux,
                pump_on,
                pump_on,
                rng.randint(-68, -48),
            ),
        )

    # Seed initial informative alerts
    cur.execute(
        """
        INSERT INTO alerts (created_at, severity, category, title, message, is_read)
        VALUES
            (?, 'info', 'watering_done', 'Hoàn tất đợt tưới tự động', 'Hệ thống đã tưới 32 giây theo dự đoán AI. Hãy đối chiếu độ ẩm sau 5 phút.', 0),
            (?, 'warning', 'tank_low', 'Kiểm tra mực nước định kỳ', 'Bình chứa ước tính còn 76% dung tích sau các đợt tưới tuần này.', 1)
        """,
        (
            (datetime.now() - timedelta(minutes=18)).isoformat(timespec="seconds"),
            (datetime.now() - timedelta(hours=4)).isoformat(timespec="seconds"),
        ),
    )


def get_config() -> Dict[str, Any]:
    conn = get_conn()
    row = conn.execute("SELECT * FROM config WHERE id = 1").fetchone()
    conn.close()
    return dict(row)


def update_config(fields: Dict[str, Any]) -> Dict[str, Any]:
    allowed = {
        "mode",
        "moisture_threshold",
        "target_moisture",
        "max_watering_seconds",
        "tank_capacity_liters",
        "tank_remaining_liters",
        "pump_rate_lpm",
        "cooldown_minutes",
    }
    updates = {k: v for k, v in fields.items() if k in allowed and v is not None}
    if not updates:
        return get_config()

    updates["updated_at"] = datetime.now().isoformat(timespec="seconds")
    cols = ", ".join(f"{k} = ?" for k in updates.keys())
    vals = list(updates.values())

    conn = get_conn()
    conn.execute(f"UPDATE config SET {cols} WHERE id = 1", vals)
    conn.commit()
    row = conn.execute("SELECT * FROM config WHERE id = 1").fetchone()
    conn.close()
    return dict(row)


def log_telemetry(data: Dict[str, Any]) -> None:
    conn = get_conn()
    conn.execute(
        """
        INSERT INTO telemetry_logs (
            timestamp, soil_moisture, soil_raw, temperature,
            air_humidity, light_lux, pump_on, valve_on, wifi_rssi
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            datetime.now().isoformat(timespec="seconds"),
            float(data["soil_moisture"]),
            int(data["soil_raw"]),
            float(data["temperature"]),
            float(data["air_humidity"]),
            float(data["light_lux"]),
            1 if data.get("pump_on") else 0,
            1 if data.get("valve_on") else 0,
            int(data.get("wifi_rssi", -58)),
        ),
    )
    conn.commit()
    conn.close()


def create_watering_session(session: Dict[str, Any]) -> int:
    conn = get_conn()
    cur = conn.cursor()
    cur.execute(
        """
        INSERT INTO watering_sessions (
            started_at, ended_at, trigger_source,
            before_soil, before_temp, before_humidity, before_light,
            target_moisture, ai_predicted_seconds, duration_seconds,
            feedback_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
        """,
        (
            session["started_at"],
            session.get("ended_at"),
            session["trigger_source"],
            float(session["before_soil"]),
            float(session["before_temp"]),
            float(session["before_humidity"]),
            float(session["before_light"]),
            float(session.get("target_moisture", 65.0)),
            int(session.get("ai_predicted_seconds", 0)),
            int(session["duration_seconds"]),
        ),
    )
    session_id = cur.lastrowid
    conn.commit()
    conn.close()
    return int(session_id)


def finish_watering_session(session_id: int, actual_duration: int) -> None:
    conn = get_conn()
    conn.execute(
        "UPDATE watering_sessions SET ended_at = ?, duration_seconds = ? WHERE id = ?",
        (datetime.now().isoformat(timespec="seconds"), int(actual_duration), session_id),
    )
    conn.commit()
    conn.close()


def list_watering_sessions(limit: int = 30) -> List[Dict[str, Any]]:
    conn = get_conn()
    rows = conn.execute(
        "SELECT * FROM watering_sessions ORDER BY id DESC LIMIT ?", (limit,)
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def save_session_feedback(
    session_id: int,
    feedback_status: str,
    after_soil_5m: Optional[float],
    feedback_note: str = "",
) -> Optional[Dict[str, Any]]:
    conn = get_conn()
    conn.execute(
        """
        UPDATE watering_sessions
        SET feedback_status = ?, after_soil_5m = ?, feedback_note = ?,
            feedback_at = ?, used_for_training = 1
        WHERE id = ?
        """,
        (
            feedback_status,
            after_soil_5m,
            feedback_note,
            datetime.now().isoformat(timespec="seconds"),
            session_id,
        ),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM watering_sessions WHERE id = ?", (session_id,)).fetchone()
    conn.close()
    return dict(row) if row else None


def get_training_sessions() -> List[Dict[str, Any]]:
    conn = get_conn()
    rows = conn.execute(
        """
        SELECT * FROM watering_sessions
        WHERE feedback_status IN ('ideal', 'too_dry', 'too_wet')
        ORDER BY id DESC
        """
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def add_alert(severity: str, category: str, title: str, message: str) -> Dict[str, Any]:
    conn = get_conn()
    cur = conn.cursor()
    now_iso = datetime.now().isoformat(timespec="seconds")
    cur.execute(
        """
        INSERT INTO alerts (created_at, severity, category, title, message, is_read)
        VALUES (?, ?, ?, ?, ?, 0)
        """,
        (now_iso, severity, category, title, message),
    )
    alert_id = cur.lastrowid
    conn.commit()
    conn.close()
    return {
        "id": alert_id,
        "created_at": now_iso,
        "severity": severity,
        "category": category,
        "title": title,
        "message": message,
        "is_read": 0,
    }


def list_alerts(limit: int = 40) -> List[Dict[str, Any]]:
    conn = get_conn()
    rows = conn.execute(
        "SELECT * FROM alerts ORDER BY id DESC LIMIT ?", (limit,)
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def mark_all_alerts_read() -> None:
    conn = get_conn()
    conn.execute("UPDATE alerts SET is_read = 1")
    conn.commit()
    conn.close()


def get_history_analytics(range_mode: str = "day") -> Dict[str, Any]:
    conn = get_conn()
    now = datetime.now()
    if range_mode == "week":
        since = (now - timedelta(days=7)).isoformat(timespec="seconds")
    else:
        since = (now - timedelta(hours=24)).isoformat(timespec="seconds")

    logs = [
        dict(r)
        for r in conn.execute(
            "SELECT * FROM telemetry_logs WHERE timestamp >= ? ORDER BY timestamp ASC",
            (since,),
        ).fetchall()
    ]
    sessions = [
        dict(r)
        for r in conn.execute(
            "SELECT * FROM watering_sessions WHERE started_at >= ? ORDER BY started_at ASC",
            (since,),
        ).fetchall()
    ]
    conn.close()

    # Aggregate chart series
    series: List[Dict[str, Any]] = []
    if range_mode == "week":
        by_day: Dict[str, Dict[str, Any]] = {}
        for row in logs:
            day_key = row["timestamp"][:10]
            bucket = by_day.setdefault(
                day_key,
                {"label": day_key[5:], "soils": [], "temps": [], "hums": [], "luxs": [], "pump_sec": 0},
            )
            bucket["soils"].append(row["soil_moisture"])
            bucket["temps"].append(row["temperature"])
            bucket["hums"].append(row["air_humidity"])
            bucket["luxs"].append(row["light_lux"])

        for s in sessions:
            day_key = s["started_at"][:10]
            if day_key in by_day:
                by_day[day_key]["pump_sec"] += int(s["duration_seconds"])

        for k in sorted(by_day.keys()):
            b = by_day[k]
            series.append(
                {
                    "label": b["label"],
                    "soil_moisture": round(sum(b["soils"]) / len(b["soils"]), 1),
                    "temperature": round(sum(b["temps"]) / len(b["temps"]), 1),
                    "air_humidity": round(sum(b["hums"]) / len(b["hums"]), 1),
                    "light_lux": round(sum(b["luxs"]) / len(b["luxs"]), 0),
                    "pump_seconds": b["pump_sec"],
                }
            )
    else:
        by_hour: Dict[str, Dict[str, Any]] = {}
        for row in logs:
            hour_key = row["timestamp"][:13]
            label = f"{row['timestamp'][11:13]}h"
            bucket = by_hour.setdefault(
                hour_key,
                {"label": label, "soils": [], "temps": [], "hums": [], "luxs": [], "pump_sec": 0},
            )
            bucket["soils"].append(row["soil_moisture"])
            bucket["temps"].append(row["temperature"])
            bucket["hums"].append(row["air_humidity"])
            bucket["luxs"].append(row["light_lux"])

        for s in sessions:
            hour_key = s["started_at"][:13]
            if hour_key in by_hour:
                by_hour[hour_key]["pump_sec"] += int(s["duration_seconds"])

        for k in sorted(by_hour.keys()):
            b = by_hour[k]
            series.append(
                {
                    "label": b["label"],
                    "soil_moisture": round(sum(b["soils"]) / len(b["soils"]), 1),
                    "temperature": round(sum(b["temps"]) / len(b["temps"]), 1),
                    "air_humidity": round(sum(b["hums"]) / len(b["hums"]), 1),
                    "light_lux": round(sum(b["luxs"]) / len(b["luxs"]), 0),
                    "pump_seconds": b["pump_sec"],
                }
            )

    # Calculate fastest moisture-drop time window (hourly drops where pump was OFF)
    hourly_drops: Dict[int, List[float]] = {h: [] for h in range(24)}
    for i in range(1, len(logs)):
        prev, curr = logs[i - 1], logs[i]
        if curr["pump_on"] == 0 and prev["pump_on"] == 0:
            drop = prev["soil_moisture"] - curr["soil_moisture"]
            if drop > 0:
                hour_num = int(curr["timestamp"][11:13])
                hourly_drops[hour_num].append(drop)

    best_hour = 12
    best_drop = 0.0
    for h, drops in hourly_drops.items():
        if drops:
            avg_drop = sum(drops) / len(drops)
            if avg_drop > best_drop:
                best_drop = avg_drop
                best_hour = h

    fastest_window = f"{best_hour:02d}:00 - {(best_hour + 2) % 24:02d}:00"
    total_pump_seconds = sum(int(s["duration_seconds"]) for s in sessions)
    total_sessions = len(sessions)

    return {
        "range": range_mode,
        "series": series,
        "total_pump_seconds": total_pump_seconds,
        "total_sessions": total_sessions,
        "fastest_drop_window": fastest_window,
        "fastest_drop_rate": round(best_drop, 1),
    }

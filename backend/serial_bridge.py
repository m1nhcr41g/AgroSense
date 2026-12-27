"""
USB Serial Bridge 2 CHIEU cho ESP32 <-> FastAPI Backend (Cloud Render hoac Local)
  - Chieu len  (ESP32 -> App): Doc JSON (hoac text goc cam_bien_tuoi_cay.ino) -> POST /api/telemetry
  - Chieu xuong (App -> ESP32): Nhan lenh mode / threshold / pump_on tu Backend -> ghi JSON xuong COM

Chay:
  python serial_bridge.py COM3
  python serial_bridge.py COM3 https://agrosense-nhom11.onrender.com/api/telemetry
"""

from __future__ import annotations

import json
import re
import sys
import time
import urllib.request
from typing import Any, Dict, Optional

try:
    import serial
except ImportError:
    print("Thieu thu vien pyserial. Cai bang lenh: python -m pip install pyserial")
    sys.exit(1)

DEFAULT_BACKEND_URL = "http://127.0.0.1:8000/api/telemetry"
SYNC_INTERVAL_SEC = 1.5


def _derive_sync_url(telemetry_url: str) -> str:
    base = telemetry_url.rstrip("/")
    if base.endswith("/api/telemetry"):
        return base[: -len("/api/telemetry")] + "/api/esp32/sync"
    return base + "/api/esp32/sync"


def _send_cmd_to_esp32(
    ser: serial.Serial,
    cmd: Dict[str, Any],
    last_cmd_state: Dict[str, Any],
) -> None:
    if not cmd:
        return

    normalized = {
        "cmd": True,
        "pump_on": bool(cmd.get("pump_on", False)),
        "mode": str(cmd.get("mode", "AUTO")),
        "moisture_threshold": float(cmd.get("moisture_threshold", 40.0)),
    }

    line = json.dumps(normalized, separators=(",", ":")) + "\n"
    ser.write(line.encode("utf-8"))
    ser.flush()

    if normalized != last_cmd_state.get("last"):
        last_cmd_state["last"] = normalized
        print(
            f"[CMD -> ESP32] Bom={'BAT' if normalized['pump_on'] else 'TAT'} | "
            f"Mode={normalized['mode']} | Nguong={normalized['moisture_threshold']}%"
        )


def _post(url: str, data: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    req = urllib.request.Request(
        url,
        data=json.dumps(data).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=6) as resp:
        body = resp.read().decode("utf-8", errors="ignore")
        print(
            f"[OK {resp.status}] Dat={data.get('soil_moisture')}% "
            f"(Raw={data.get('soil_raw')}) | T={data.get('temperature')}C | "
            f"H={data.get('air_humidity')}% | Lux={data.get('light_lux')}"
        )
        try:
            resp_json = json.loads(body)
            return resp_json.get("command")
        except Exception:
            return None


def _sync_command(sync_url: str) -> Optional[Dict[str, Any]]:
    req = urllib.request.Request(sync_url, method="GET")
    with urllib.request.urlopen(req, timeout=5) as resp:
        body = resp.read().decode("utf-8", errors="ignore")
        return json.loads(body)


def main() -> None:
    if len(sys.argv) < 2:
        print("Cach dung: python serial_bridge.py COM3 [BACKEND_URL]")
        sys.exit(1)

    port = sys.argv[1]
    url = sys.argv[2] if len(sys.argv) > 2 else DEFAULT_BACKEND_URL
    sync_url = _derive_sync_url(url)

    print(f"[Serial Bridge 2-CHIEU] {port} @ 115200 <-> {url}")
    print(f"[Sync lenh tu App] {sync_url} (moi {SYNC_INTERVAL_SEC}s)")

    # Buffer cho dinh dang text goc cua cam_bien_tuoi_cay.ino
    block: Dict[str, Any] = {
        "soil_raw": 1600,
        "soil_moisture": 50.0,
        "temperature": 28.0,
        "air_humidity": 60.0,
        "light_lux": 1000.0,
        "pump_on": False,
        "valve_on": False,
        "wifi_rssi": -50,
        "device_id": "esp32-nhom11-usb",
    }

    last_cmd_state: Dict[str, Any] = {"last": None}
    last_sync_at = 0.0

    with serial.Serial(port, 115200, timeout=0.5) as ser:
        while True:
            now = time.monotonic()

            # Chieu xuong dinh ky: dong bo lenh tu App ngay ca giua cac goi telemetry
            if now - last_sync_at >= SYNC_INTERVAL_SEC:
                last_sync_at = now
                try:
                    cmd = _sync_command(sync_url)
                    if cmd:
                        _send_cmd_to_esp32(ser, cmd, last_cmd_state)
                except Exception as exc:
                    print(f"[ERR SYNC] {exc}")

            raw_line = ser.readline().decode("utf-8", errors="ignore").strip()
            if not raw_line:
                continue

            # 1) Dinh dang JSON (tu esp32_smart_irrigation.ino)
            if raw_line.startswith("{"):
                try:
                    data = json.loads(raw_line)
                    if data.get("cmd"):
                        continue
                    cmd = _post(url, data)
                    if cmd:
                        _send_cmd_to_esp32(ser, cmd, last_cmd_state)
                        last_sync_at = time.monotonic()
                except Exception as exc:
                    print(f"[ERR JSON] {exc}")
                continue

            # 2) Dinh dang text goc (tu cam_bien_tuoi_cay.ino)
            if raw_line.startswith("Nhiet do:"):
                m = re.search(r"([-+]?\d+\.?\d*)", raw_line)
                if m:
                    block["temperature"] = float(m.group(1))
            elif raw_line.startswith("Do am KK:"):
                m = re.search(r"([-+]?\d+\.?\d*)", raw_line)
                if m:
                    block["air_humidity"] = float(m.group(1))
            elif raw_line.startswith("Anh sang:"):
                m = re.search(r"([-+]?\d+\.?\d*)", raw_line)
                if m:
                    block["light_lux"] = float(m.group(1))
            elif "LOI CAM BIEN" in raw_line:
                block["soil_raw"] = 0
                block["soil_moisture"] = 0.0
            elif raw_line.startswith("Do am Dat:"):
                m_pct = re.search(r"Do am Dat:\s*(\d+)", raw_line)
                m_raw = re.search(r"Raw:\s*(\d+)", raw_line)
                if m_pct:
                    block["soil_moisture"] = float(m_pct.group(1))
                if m_raw:
                    block["soil_raw"] = int(m_raw.group(1))
            elif raw_line.startswith("Trang thai Bom:"):
                pump_on = "BAT" in raw_line.upper()
                block["pump_on"] = pump_on
                block["valve_on"] = pump_on
                try:
                    cmd = _post(url, block)
                    if cmd:
                        _send_cmd_to_esp32(ser, cmd, last_cmd_state)
                        last_sync_at = time.monotonic()
                except Exception as exc:
                    print(f"[ERR TEXT] {exc}")


if __name__ == "__main__":
    main()

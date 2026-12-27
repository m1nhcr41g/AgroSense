"""
FastAPI Backend for Smart Irrigation IoT System (Nhóm 11 - D18CNPM3).
Handles real-time ESP32 telemetry (4 sensors, no water flow sensor), AI watering
duration prediction (/predict), AUTO/MANUAL pump & solenoid valve control,
5-minute feedback loop & AI model retraining, history analytics, and alerts.
"""

from __future__ import annotations

import asyncio
import math
import random
from contextlib import asynccontextmanager
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import database as db
from ai_model import IrrigationAIModel


# ===== PYDANTIC SCHEMAS =====

class TelemetryPayload(BaseModel):
    soil_raw: int = Field(..., ge=0, le=4095)
    soil_moisture: Optional[float] = Field(None, ge=0, le=100)
    temperature: float = Field(..., ge=-20, le=80)
    air_humidity: float = Field(..., ge=0, le=100)
    light_lux: float = Field(..., ge=0, le=120000)
    pump_on: Optional[bool] = None
    valve_on: Optional[bool] = None
    wifi_rssi: int = Field(-55, ge=-120, le=0)
    device_id: str = "esp32-nhom11"


class PredictRequest(BaseModel):
    soil_moisture: Optional[float] = Field(None, ge=0, le=100)
    temperature: Optional[float] = Field(None, ge=-20, le=80)
    air_humidity: Optional[float] = Field(None, ge=0, le=100)
    light_lux: Optional[float] = Field(None, ge=0, le=120000)
    target_moisture: Optional[float] = Field(None, ge=30, le=95)


class ModeRequest(BaseModel):
    mode: str = Field(..., pattern="^(AUTO|MANUAL)$")


class WaterControlRequest(BaseModel):
    action: str = Field(..., pattern="^(START|STOP)$")
    duration_seconds: int = Field(25, ge=5, le=120)


class ConfigUpdateRequest(BaseModel):
    mode: Optional[str] = Field(None, pattern="^(AUTO|MANUAL)$")
    moisture_threshold: Optional[float] = Field(None, ge=10, le=80)
    target_moisture: Optional[float] = Field(None, ge=30, le=95)
    max_watering_seconds: Optional[int] = Field(None, ge=10, le=120)
    tank_capacity_liters: Optional[float] = Field(None, ge=1, le=200)
    pump_rate_lpm: Optional[float] = Field(None, ge=0.2, le=20)
    cooldown_minutes: Optional[int] = Field(None, ge=1, le=120)


class FeedbackRequest(BaseModel):
    feedback_status: str = Field(..., pattern="^(ideal|too_dry|too_wet)$")
    after_soil_5m: Optional[float] = Field(None, ge=0, le=100)
    feedback_note: str = ""


class SimulatorInjectRequest(BaseModel):
    scenario: str = Field(
        ...,
        pattern="^(normal|dry_soil|sensor_fault|clear_fault|low_tank|wifi_drop)$",
    )


# ===== RUNTIME STATE =====

ai_model = IrrigationAIModel()

state: Dict[str, Any] = {
    "device_id": "esp32-nhom11",
    "source": "simulator",  # 'esp32' when real hardware sends telemetry
    "simulator_enabled": True,
    "wifi_connected": True,
    "wifi_rssi": -54,
    "last_seen": datetime.now().isoformat(timespec="seconds"),
    "last_esp32_seen": None,
    # 4 core environmental sensors (NO water flow sensor)
    "soil_moisture": 28.0,
    "soil_raw": 2612,
    "temperature": 30.0,
    "air_humidity": 55.0,
    "light_lux": 18200.0,
    # Sensor health
    "sensor_error": False,
    "sensor_error_code": None,
    # Actuators
    "pump_on": False,
    "valve_on": False,
    # Active watering session countdown
    "watering_active": False,
    "watering_source": None,
    "watering_total_seconds": 0,
    "watering_remaining_seconds": 0,
    "active_session_id": None,
    "watering_started_at": None,
    "last_watering_ended_at": None,
    # Pending 5-minute verification tracker
    "pending_check_session_id": None,
    "pending_check_due_at": None,
    # Alert rate limit flags
    "_last_sensor_alert_at": None,
    "_last_tank_alert_at": None,
    "_tick_counter": 0,
}


def _raw_to_moisture(raw: int) -> float:
    # Khop 100% hieu chuan mach that (cam_bien_tuoi_cay.ino): map(raw, 2200, 1000, 0, 100)
    pct = (2200.0 - float(raw)) / (2200.0 - 1000.0) * 100.0
    return round(max(0.0, min(100.0, pct)), 1)


def _moisture_to_raw(pct: float) -> int:
    return int(round(2200.0 - (max(0.0, min(100.0, pct)) / 100.0) * 1200.0))


def _start_watering(duration_seconds: int, source: str, ai_pred_sec: int = 0) -> Dict[str, Any]:
    cfg = db.get_config()
    if state["sensor_error"]:
        raise HTTPException(
            status_code=400,
            detail="Cảm biến độ ẩm đất đang báo lỗi (LOI CAM BIEN). Kiểm tra dây nối trước khi bật bơm.",
        )

    duration = max(5, min(int(cfg["max_watering_seconds"]), int(duration_seconds)))
    now_iso = datetime.now().isoformat(timespec="seconds")

    session_id = db.create_watering_session(
        {
            "started_at": now_iso,
            "trigger_source": source,
            "before_soil": state["soil_moisture"],
            "before_temp": state["temperature"],
            "before_humidity": state["air_humidity"],
            "before_light": state["light_lux"],
            "target_moisture": cfg["target_moisture"],
            "ai_predicted_seconds": ai_pred_sec or duration,
            "duration_seconds": duration,
        }
    )

    state["pump_on"] = True
    state["valve_on"] = True
    state["watering_active"] = True
    state["watering_source"] = source
    state["watering_total_seconds"] = duration
    state["watering_remaining_seconds"] = duration
    state["active_session_id"] = session_id
    state["watering_started_at"] = now_iso

    return {
        "session_id": session_id,
        "duration_seconds": duration,
        "source": source,
    }


def _stop_watering(reason: str = "completed") -> None:
    if not state["watering_active"] and not state["pump_on"]:
        return

    elapsed = max(1, state["watering_total_seconds"] - state["watering_remaining_seconds"])
    session_id = state["active_session_id"]

    state["pump_on"] = False
    state["valve_on"] = False
    state["watering_active"] = False
    state["watering_remaining_seconds"] = 0

    now = datetime.now()
    state["last_watering_ended_at"] = now.isoformat(timespec="seconds")

    if session_id is not None:
        db.finish_watering_session(session_id, elapsed)
        state["pending_check_session_id"] = session_id
        state["pending_check_due_at"] = (now + timedelta(minutes=5)).isoformat(timespec="seconds")

    # Estimate water consumption without a flow sensor: elapsed * pump_rate_lpm / 60
    cfg = db.get_config()
    used_liters = (elapsed / 60.0) * float(cfg["pump_rate_lpm"])
    new_remaining = max(0.0, round(float(cfg["tank_remaining_liters"]) - used_liters, 2))
    db.update_config({"tank_remaining_liters": new_remaining})

    tank_pct = round((new_remaining / max(0.1, float(cfg["tank_capacity_liters"]))) * 100.0, 1)

    if reason == "completed":
        db.add_alert(
            "info",
            "watering_done",
            "Hệ thống vừa tưới xong",
            f"Đã hoàn tất đợt tưới {elapsed} giây. Sau 5 phút hãy đối chiếu độ ẩm đất để huấn luyện AI.",
        )
    elif reason == "manual_stop":
        db.add_alert(
            "warning",
            "watering_stopped",
            "Đã tắt bơm khẩn cấp",
            f"Bơm và van điện từ đã dừng sau {elapsed} giây theo lệnh người dùng.",
        )
    elif reason == "sensor_fault":
        db.add_alert(
            "critical",
            "sensor_error",
            "Ngắt bơm do LOI CAM BIEN",
            "Phát hiện giá trị cảm biến đất bất thường (Raw <= 100), hệ thống đã ngắt bơm an toàn.",
        )

    if tank_pct <= 20.0:
        last_alert = state.get("_last_tank_alert_at")
        if not last_alert or (now - last_alert).total_seconds() > 300:
            state["_last_tank_alert_at"] = now
            db.add_alert(
                "warning",
                "tank_low",
                "Bình nước sắp cạn",
                f"Mực nước ước tính chỉ còn {tank_pct}% ({new_remaining} L). Hãy châm thêm nước cho bể chứa.",
            )

    state["active_session_id"] = None


def _check_sensor_fault(soil_raw: int) -> None:
    is_fault = soil_raw <= 100
    state["sensor_error"] = is_fault
    state["sensor_error_code"] = "LOI CAM BIEN" if is_fault else None

    if is_fault:
        if state["watering_active"] or state["pump_on"]:
            _stop_watering(reason="sensor_fault")
        now = datetime.now()
        last_alert = state.get("_last_sensor_alert_at")
        if not last_alert or (now - last_alert).total_seconds() > 120:
            state["_last_sensor_alert_at"] = now
            db.add_alert(
                "critical",
                "sensor_error",
                "Cảnh báo LOI CAM BIEN",
                f"Cảm biến độ ẩm đất đọc Raw = {soil_raw} (ngưỡng <= 100). Có thể dây bị tuột hoặc chập mạch.",
            )


def _current_prediction() -> Dict[str, Any]:
    cfg = db.get_config()
    return ai_model.predict(
        soil_moisture=state["soil_moisture"],
        temperature=state["temperature"],
        air_humidity=state["air_humidity"],
        light_lux=state["light_lux"],
        moisture_threshold=cfg["moisture_threshold"],
        target_moisture=cfg["target_moisture"],
        max_seconds=cfg["max_watering_seconds"],
        sensor_error=state["sensor_error"],
    )


async def _background_loop() -> None:
    while True:
        await asyncio.sleep(1.0)
        state["_tick_counter"] += 1
        now = datetime.now()

        # 1. Countdown active watering
        if state["watering_active"]:
            if state["watering_remaining_seconds"] > 1:
                state["watering_remaining_seconds"] -= 1
                # In simulator mode, soil moisture gradually rises while watering
                if state["source"] == "simulator" and not state["sensor_error"]:
                    state["soil_moisture"] = round(min(92.0, state["soil_moisture"] + 1.05), 1)
                    state["soil_raw"] = _moisture_to_raw(state["soil_moisture"])
            else:
                _stop_watering(reason="completed")

        # 2. Check ESP32 connection timeout if in live esp32 mode
        if state["last_esp32_seen"] is not None:
            dt = (now - state["last_esp32_seen"]).total_seconds()
            if dt > 20:
                if state["source"] == "esp32" and state["wifi_connected"]:
                    state["wifi_connected"] = False
                    db.add_alert(
                        "warning",
                        "wifi_offline",
                        "Mất kết nối ESP32",
                        "Không nhận được tín hiệu Wi-Fi từ bo mạch ESP32 trong hơn 20 giây.",
                    )

        # 3. Gentle realistic drift when simulator is active
        if state["source"] == "simulator" and state["simulator_enabled"] and state["wifi_connected"]:
            state["last_seen"] = now.isoformat(timespec="seconds")
            if state["_tick_counter"] % 4 == 0 and not state["sensor_error"]:
                # Subtle realistic micro-variations
                if not state["watering_active"]:
                    state["soil_moisture"] = round(
                        max(12.0, state["soil_moisture"] - random.uniform(0.02, 0.08)), 1
                    )
                    state["soil_raw"] = _moisture_to_raw(state["soil_moisture"])
                state["temperature"] = round(
                    max(18.0, min(42.0, state["temperature"] + random.uniform(-0.15, 0.15))), 1
                )
                state["air_humidity"] = round(
                    max(30.0, min(92.0, state["air_humidity"] + random.uniform(-0.3, 0.3))), 1
                )
                state["light_lux"] = round(
                    max(50.0, min(55000.0, state["light_lux"] + random.uniform(-220, 220))), 0
                )
                state["wifi_rssi"] = max(-78, min(-42, state["wifi_rssi"] + random.randint(-1, 1)))

        # 4. Log telemetry periodically (every 60s)
        if state["_tick_counter"] % 60 == 0 and state["wifi_connected"]:
            db.log_telemetry(state)


@asynccontextmanager
async def lifespan(app: FastAPI):
    db.init_db()
    ai_model.retrain(db.get_training_sessions())
    task = asyncio.create_task(_background_loop())
    yield
    task.cancel()


app = FastAPI(
    title="Smart Irrigation IoT AI API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ===== API ROUTES =====

@app.get("/api/state")
def get_state() -> Dict[str, Any]:
    cfg = db.get_config()
    tank_pct = round(
        (float(cfg["tank_remaining_liters"]) / max(0.1, float(cfg["tank_capacity_liters"]))) * 100.0,
        1,
    )
    alerts = db.list_alerts(20)
    unread_alerts = sum(1 for a in alerts if a["is_read"] == 0)

    return {
        "device_id": state["device_id"],
        "source": state["source"],
        "simulator_enabled": state["simulator_enabled"],
        "wifi_connected": state["wifi_connected"],
        "wifi_rssi": state["wifi_rssi"],
        "last_seen": state["last_seen"],
        "sensors": {
            "soil_moisture": state["soil_moisture"],
            "soil_raw": state["soil_raw"],
            "temperature": state["temperature"],
            "air_humidity": state["air_humidity"],
            "light_lux": state["light_lux"],
        },
        "sensor_health": {
            "has_error": state["sensor_error"],
            "error_code": state["sensor_error_code"],
            "raw_threshold": 100,
        },
        "hardware": {
            "pump_on": state["pump_on"],
            "valve_on": state["valve_on"],
        },
        "watering": {
            "active": state["watering_active"],
            "source": state["watering_source"],
            "total_seconds": state["watering_total_seconds"],
            "remaining_seconds": state["watering_remaining_seconds"],
            "active_session_id": state["active_session_id"],
            "last_ended_at": state["last_watering_ended_at"],
            "pending_check_session_id": state["pending_check_session_id"],
            "pending_check_due_at": state["pending_check_due_at"],
        },
        "tank": {
            "capacity_liters": cfg["tank_capacity_liters"],
            "remaining_liters": cfg["tank_remaining_liters"],
            "percent": tank_pct,
            "is_low": tank_pct <= 20.0,
        },
        "config": cfg,
        "prediction": _current_prediction(),
        "ai_meta": ai_model.get_metadata(),
        "unread_alerts": unread_alerts,
    }


@app.post("/predict")
@app.post("/api/predict")
def predict_watering(req: Optional[PredictRequest] = None) -> Dict[str, Any]:
    cfg = db.get_config()
    if req is None:
        return _current_prediction()

    soil = req.soil_moisture if req.soil_moisture is not None else state["soil_moisture"]
    temp = req.temperature if req.temperature is not None else state["temperature"]
    hum = req.air_humidity if req.air_humidity is not None else state["air_humidity"]
    lux = req.light_lux if req.light_lux is not None else state["light_lux"]
    target = req.target_moisture if req.target_moisture is not None else cfg["target_moisture"]

    return ai_model.predict(
        soil_moisture=soil,
        temperature=temp,
        air_humidity=hum,
        light_lux=lux,
        moisture_threshold=cfg["moisture_threshold"],
        target_moisture=target,
        max_seconds=cfg["max_watering_seconds"],
        sensor_error=state["sensor_error"],
    )


@app.post("/api/telemetry")
def ingest_telemetry(payload: TelemetryPayload) -> Dict[str, Any]:
    now = datetime.now()
    state["source"] = "esp32"
    state["device_id"] = payload.device_id
    state["wifi_connected"] = True
    state["wifi_rssi"] = payload.wifi_rssi
    state["last_seen"] = now.isoformat(timespec="seconds")
    state["last_esp32_seen"] = now

    state["soil_raw"] = payload.soil_raw
    state["soil_moisture"] = (
        round(payload.soil_moisture, 1)
        if payload.soil_moisture is not None
        else _raw_to_moisture(payload.soil_raw)
    )
    state["temperature"] = round(payload.temperature, 1)
    state["air_humidity"] = round(payload.air_humidity, 1)
    state["light_lux"] = round(payload.light_lux, 0)

    _check_sensor_fault(payload.soil_raw)
    db.log_telemetry(state)

    # Auto watering decision if in AUTO mode and cooldown passed
    cfg = db.get_config()
    pred = _current_prediction()
    if (
        cfg["mode"] == "AUTO"
        and not state["sensor_error"]
        and not state["watering_active"]
        and pred["should_water"]
    ):
        can_water = True
        if state["last_watering_ended_at"]:
            ended = datetime.fromisoformat(state["last_watering_ended_at"])
            if (now - ended).total_seconds() < int(cfg["cooldown_minutes"]) * 60:
                can_water = False
        if can_water:
            _start_watering(pred["predicted_seconds"], "AUTO", pred["predicted_seconds"])

    return {
        "ok": True,
        "command": {
            "pump_on": state["pump_on"],
            "valve_on": state["valve_on"],
            "remaining_seconds": state["watering_remaining_seconds"],
            "mode": cfg["mode"],
            "moisture_threshold": cfg["moisture_threshold"],
            "target_moisture": cfg["target_moisture"],
        },
        "prediction": pred,
    }


@app.get("/api/esp32/sync")
def esp32_sync() -> Dict[str, Any]:
    cfg = db.get_config()
    return {
        "mode": cfg["mode"],
        "moisture_threshold": cfg["moisture_threshold"],
        "target_moisture": cfg["target_moisture"],
        "max_watering_seconds": cfg["max_watering_seconds"],
        "pump_on": state["pump_on"],
        "valve_on": state["valve_on"],
        "remaining_seconds": state["watering_remaining_seconds"],
    }


@app.post("/api/control/mode")
def set_mode(req: ModeRequest) -> Dict[str, Any]:
    cfg = db.update_config({"mode": req.mode})
    return {"ok": True, "config": cfg}


@app.post("/api/control/water")
def control_water(req: WaterControlRequest) -> Dict[str, Any]:
    if req.action == "STOP":
        _stop_watering(reason="manual_stop")
        return {"ok": True, "watering_active": False}

    if state["watering_active"]:
        raise HTTPException(status_code=409, detail="Hệ thống đang tưới.")

    pred = _current_prediction()
    result = _start_watering(req.duration_seconds, "MANUAL", pred["predicted_seconds"])
    return {"ok": True, **result}


@app.post("/api/control/auto-trigger")
def trigger_ai_watering() -> Dict[str, Any]:
    if state["watering_active"]:
        raise HTTPException(status_code=409, detail="Hệ thống đang tưới.")
    pred = _current_prediction()
    if pred["predicted_seconds"] < 5:
        raise HTTPException(status_code=400, detail="Độ ẩm đất hiện tại đã đạt ngưỡng, AI không đề xuất tưới.")
    result = _start_watering(pred["predicted_seconds"], "AUTO", pred["predicted_seconds"])
    return {"ok": True, **result, "prediction": pred}


@app.post("/api/control/refill-tank")
def refill_tank() -> Dict[str, Any]:
    cfg = db.get_config()
    updated = db.update_config({"tank_remaining_liters": cfg["tank_capacity_liters"]})
    db.add_alert(
        "info",
        "tank_refilled",
        "Đã cập nhật đầy bình nước",
        f"Mực nước bể chứa đã được đặt lại {updated['tank_capacity_liters']} L.",
    )
    return {"ok": True, "config": updated}


@app.get("/api/config")
def get_config() -> Dict[str, Any]:
    return db.get_config()


@app.put("/api/config")
def put_config(req: ConfigUpdateRequest) -> Dict[str, Any]:
    updated = db.update_config(req.model_dump(exclude_none=True))
    return {"ok": True, "config": updated}


@app.get("/api/watering-sessions")
def get_watering_sessions(limit: int = Query(30, ge=1, le=100)) -> Dict[str, Any]:
    sessions = db.list_watering_sessions(limit)
    return {
        "sessions": sessions,
        "ai_meta": ai_model.get_metadata(),
    }


@app.post("/api/watering-sessions/{session_id}/feedback")
def submit_feedback(session_id: int, req: FeedbackRequest) -> Dict[str, Any]:
    after_soil = req.after_soil_5m if req.after_soil_5m is not None else state["soil_moisture"]
    updated = db.save_session_feedback(
        session_id=session_id,
        feedback_status=req.feedback_status,
        after_soil_5m=round(after_soil, 1),
        feedback_note=req.feedback_note,
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Không tìm thấy phiên tưới.")

    if state["pending_check_session_id"] == session_id:
        state["pending_check_session_id"] = None
        state["pending_check_due_at"] = None

    meta = ai_model.retrain(db.get_training_sessions())
    return {"ok": True, "session": updated, "ai_meta": meta}


@app.post("/api/ai/retrain")
def retrain_ai() -> Dict[str, Any]:
    sessions = db.get_training_sessions()
    meta = ai_model.retrain(sessions)
    db.add_alert(
        "info",
        "ai_retrained",
        f"Đã huấn luyện lại AI {meta['model_version']}",
        f"Mô hình đã cập nhật với {meta['real_samples']} mẫu thực tế, sai số trung bình {meta['mae_seconds']} giây.",
    )
    return {"ok": True, "ai_meta": meta, "prediction": _current_prediction()}


@app.get("/api/history")
def get_history(range: str = Query("day", pattern="^(day|week)$")) -> Dict[str, Any]:
    return db.get_history_analytics(range)


@app.get("/api/alerts")
def get_alerts(limit: int = Query(40, ge=1, le=100)) -> Dict[str, Any]:
    alerts = db.list_alerts(limit)
    unread = sum(1 for a in alerts if a["is_read"] == 0)
    return {"alerts": alerts, "unread_count": unread}


@app.post("/api/alerts/read-all")
def read_all_alerts() -> Dict[str, Any]:
    db.mark_all_alerts_read()
    return {"ok": True}


@app.post("/api/simulator/inject")
def simulator_inject(req: SimulatorInjectRequest) -> Dict[str, Any]:
    """
    Allows testing sensor states & edge cases when ESP32 is powered only by USB
    without a 12V pump supply.
    """
    state["source"] = "simulator"
    state["simulator_enabled"] = True

    if req.scenario == "normal":
        state["wifi_connected"] = True
        state["soil_moisture"] = 56.0
        state["soil_raw"] = _moisture_to_raw(56.0)
        state["temperature"] = 27.5
        state["air_humidity"] = 64.0
        state["light_lux"] = 12500.0
        _check_sensor_fault(state["soil_raw"])
    elif req.scenario == "dry_soil":
        state["wifi_connected"] = True
        state["soil_moisture"] = 28.0
        state["soil_raw"] = _moisture_to_raw(28.0)
        state["temperature"] = 30.0
        state["air_humidity"] = 52.0
        state["light_lux"] = 22400.0
        _check_sensor_fault(state["soil_raw"])
    elif req.scenario == "sensor_fault":
        state["wifi_connected"] = True
        state["soil_raw"] = 42
        state["soil_moisture"] = 0.0
        _check_sensor_fault(42)
    elif req.scenario == "clear_fault":
        state["wifi_connected"] = True
        state["soil_moisture"] = 34.0
        state["soil_raw"] = _moisture_to_raw(34.0)
        _check_sensor_fault(state["soil_raw"])
    elif req.scenario == "low_tank":
        cfg = db.get_config()
        low_val = round(float(cfg["tank_capacity_liters"]) * 0.14, 2)
        db.update_config({"tank_remaining_liters": low_val})
        db.add_alert(
            "warning",
            "tank_low",
            "Bình nước sắp cạn",
            f"Mực nước ước tính còn 14% ({low_val} L). Vui lòng bổ sung nước trước đợt tưới tiếp theo.",
        )
    elif req.scenario == "wifi_drop":
        state["wifi_connected"] = False
        db.add_alert(
            "warning",
            "wifi_offline",
            "Mất kết nối ESP32",
            "Thiết bị ESP32 tạm ngắt kết nối Wi-Fi.",
        )

    return {"ok": True, "state": get_state()}


# ===== SERVE BUILT MOBILE PWA (FOR SINGLE-SERVICE CLOUD DEPLOY) =====

FRONTEND_DIST = Path(__file__).resolve().parent.parent / "mobile-app" / "dist"

if FRONTEND_DIST.exists():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str):
        candidate = FRONTEND_DIST / full_path
        if full_path and candidate.is_file():
            return FileResponse(str(candidate))
        return FileResponse(str(FRONTEND_DIST / "index.html"))


if __name__ == "__main__":
    import os
    import uvicorn

    port = int(os.environ.get("PORT", "8000"))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=False)

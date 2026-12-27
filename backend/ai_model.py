"""
AI Forecasting & Feedback Retraining Engine for Smart Irrigation IoT.
Uses weighted Ridge Regression with domain-engineered features from 4 sensors
(Soil Moisture %, Temperature C, Air Humidity %, Light Lux) — no water flow sensor.
"""

from __future__ import annotations

import math
from datetime import datetime
from typing import Any, Dict, List, Tuple


def _extract_features(
    soil_moisture: float,
    temperature: float,
    air_humidity: float,
    light_lux: float,
    target_moisture: float = 65.0,
) -> List[float]:
    deficit = max(0.0, target_moisture - soil_moisture)
    temp_excess = max(0.0, temperature - 20.0)
    dryness = max(0.0, 85.0 - air_humidity) / 10.0
    light_scaled = min(max(0.0, light_lux), 60000.0) / 10000.0
    heat_deficit = (deficit * temp_excess) / 100.0
    return [1.0, deficit, temp_excess, dryness, light_scaled, heat_deficit]


def _solve_linear_system(a: List[List[float]], b: List[float]) -> List[float]:
    n = len(b)
    mat = [row[:] + [b[i]] for i, row in enumerate(a)]

    for col in range(n):
        pivot = max(range(col, n), key=lambda r: abs(mat[r][col]))
        mat[col], mat[pivot] = mat[pivot], mat[col]
        diag = mat[col][col]
        if abs(diag) < 1e-10:
            continue
        for j in range(col, n + 1):
            mat[col][j] /= diag
        for r in range(n):
            if r == col:
                continue
            factor = mat[r][col]
            for j in range(col, n + 1):
                mat[r][j] -= factor * mat[col][j]

    return [mat[i][n] for i in range(n)]


def _generate_baseline_dataset() -> List[Tuple[List[float], float, float]]:
    """
    Baseline agronomic dataset representing typical potted plant watering behavior.
    Each tuple: (features, target_seconds, sample_weight)
    Calibrated so soil=28%, temp=30C, hum=55%, lux=15000, target=65% -> ~35s.
    """
    rows: List[Tuple[List[float], float, float]] = []
    scenarios = [
        (15, 34, 42, 32000, 65, 50),
        (18, 32, 48, 26000, 65, 46),
        (20, 30, 52, 20000, 65, 42),
        (22, 28, 58, 16000, 65, 39),
        (25, 31, 50, 22000, 65, 38),
        (28, 30, 55, 18000, 65, 35),
        (28, 33, 45, 28000, 65, 38),
        (30, 29, 60, 14000, 65, 32),
        (32, 27, 65, 10000, 65, 29),
        (35, 30, 55, 18000, 65, 28),
        (35, 25, 70, 8000, 65, 25),
        (38, 32, 48, 24000, 65, 26),
        (40, 28, 62, 12000, 65, 22),
        (42, 26, 68, 9000, 65, 19),
        (45, 30, 55, 16000, 65, 18),
        (48, 27, 64, 11000, 65, 15),
        (52, 29, 60, 15000, 65, 12),
        (55, 26, 70, 6000, 65, 9),
        (60, 28, 65, 10000, 65, 5),
        (65, 28, 65, 10000, 65, 0),
        (72, 26, 72, 5000, 65, 0),
        (24, 35, 40, 35000, 70, 48),
        (30, 33, 48, 25000, 70, 39),
        (34, 24, 75, 4000, 60, 20),
        (26, 22, 78, 3000, 60, 26),
        (19, 36, 38, 40000, 68, 52),
        (36, 31, 52, 20000, 68, 30),
        (44, 34, 46, 30000, 68, 24),
        (50, 25, 74, 5000, 65, 12),
        (29, 29, 58, 15000, 65, 33),
    ]
    for soil, temp, hum, lux, target, sec in scenarios:
        rows.append((_extract_features(soil, temp, hum, lux, target), float(sec), 1.0))
    return rows


class IrrigationAIModel:
    def __init__(self) -> None:
        self.weights: List[float] = [0.0] * 6
        self.model_version: str = "v1.0"
        self.train_count: int = 0
        self.baseline_samples: int = 0
        self.real_samples: int = 0
        self.mae_seconds: float = 1.8
        self.r2_score: float = 0.94
        self.last_trained_at: str = datetime.now().isoformat(timespec="seconds")
        self.retrain([])

    def _fit_ridge(
        self, dataset: List[Tuple[List[float], float, float]], lam: float = 0.35
    ) -> Tuple[List[float], float, float]:
        d = len(dataset[0][0])
        xtx = [[0.0] * d for _ in range(d)]
        xty = [0.0] * d

        for x, y, w in dataset:
            for i in range(d):
                xty[i] += w * x[i] * y
                for j in range(d):
                    xtx[i][j] += w * x[i] * x[j]

        for i in range(1, d):
            xtx[i][i] += lam

        weights = _solve_linear_system(xtx, xty)

        # Compute weighted MAE and R2
        total_w = sum(w for _, _, w in dataset) or 1.0
        mean_y = sum(w * y for _, y, w in dataset) / total_w
        abs_err = 0.0
        ss_res = 0.0
        ss_tot = 0.0
        for x, y, w in dataset:
            pred = max(0.0, sum(wi * xi for wi, xi in zip(weights, x)))
            abs_err += w * abs(y - pred)
            ss_res += w * (y - pred) ** 2
            ss_tot += w * (y - mean_y) ** 2

        mae = round(abs_err / total_w, 2)
        r2 = round(max(0.0, min(0.99, 1.0 - (ss_res / ss_tot if ss_tot > 1e-6 else 0.0))), 3)
        return weights, mae, r2

    def retrain(self, feedback_sessions: List[Dict[str, Any]]) -> Dict[str, Any]:
        baseline = _generate_baseline_dataset()
        real_rows: List[Tuple[List[float], float, float]] = []

        for s in feedback_sessions:
            status = s.get("feedback_status")
            if status not in ("ideal", "too_dry", "too_wet"):
                continue

            soil = float(s.get("before_soil", 35.0))
            temp = float(s.get("before_temp", 28.0))
            hum = float(s.get("before_humidity", 60.0))
            lux = float(s.get("before_light", 12000.0))
            target = float(s.get("target_moisture", 65.0))
            actual_sec = float(s.get("duration_seconds", 25.0))
            after_soil = s.get("after_soil_5m")

            if status == "ideal":
                corrected_sec = actual_sec
                weight = 4.0
            elif status == "too_dry":
                if after_soil is not None and after_soil > soil:
                    gain = max(3.0, float(after_soil) - soil)
                    needed = max(0.0, target - soil)
                    ratio = min(1.6, max(1.15, needed / gain))
                    corrected_sec = actual_sec * ratio
                else:
                    corrected_sec = actual_sec * 1.28
                weight = 4.5
            else:  # too_wet
                if after_soil is not None and after_soil > soil:
                    gain = max(5.0, float(after_soil) - soil)
                    needed = max(2.0, target - soil)
                    ratio = max(0.55, min(0.88, needed / gain))
                    corrected_sec = actual_sec * ratio
                else:
                    corrected_sec = actual_sec * 0.74
                weight = 4.5

            corrected_sec = max(5.0, min(90.0, corrected_sec))
            real_rows.append(
                (_extract_features(soil, temp, hum, lux, target), corrected_sec, weight)
            )

        # Gradually reduce synthetic baseline weight as real data grows
        baseline_decay = max(0.25, 1.0 - len(real_rows) * 0.05)
        combined = [(x, y, w * baseline_decay) for x, y, w in baseline] + real_rows

        self.weights, self.mae_seconds, self.r2_score = self._fit_ridge(combined)
        self.baseline_samples = len(baseline)
        self.real_samples = len(real_rows)
        self.train_count += 1
        minor = max(0, self.train_count - 1)
        self.model_version = f"v1.{minor}"
        self.last_trained_at = datetime.now().isoformat(timespec="seconds")

        return self.get_metadata()

    def predict(
        self,
        soil_moisture: float,
        temperature: float,
        air_humidity: float,
        light_lux: float,
        moisture_threshold: float = 40.0,
        target_moisture: float = 65.0,
        max_seconds: int = 90,
        sensor_error: bool = False,
    ) -> Dict[str, Any]:
        if sensor_error:
            return {
                "predicted_seconds": 0,
                "should_water": False,
                "confidence": 0.0,
                "summary_text": "Cảm biến độ ẩm đất đang báo lỗi, tạm khóa dự đoán tưới tự động.",
                "recommendation": "Kiểm tra dây nối cảm biến độ ẩm đất trước khi vận hành.",
                "model_version": self.model_version,
                "real_samples_count": self.real_samples,
                "factors": [],
            }

        x = _extract_features(soil_moisture, temperature, air_humidity, light_lux, target_moisture)
        raw_pred = sum(wi * xi for wi, xi in zip(self.weights, x))

        if soil_moisture >= target_moisture - 2:
            predicted_seconds = 0
        else:
            predicted_seconds = int(round(max(0.0, min(float(max_seconds), raw_pred))))

        should_water = soil_moisture < moisture_threshold and predicted_seconds >= 5

        # Confidence scales slightly up as real feedback samples accumulate
        base_conf = 0.84 + min(0.12, self.real_samples * 0.015)
        if soil_moisture < 10 or soil_moisture > 95:
            base_conf -= 0.04
        confidence = round(max(0.70, min(0.97, base_conf)), 2)

        factors: List[str] = []
        if soil_moisture < moisture_threshold:
            factors.append(f"Độ ẩm đất thấp hơn ngưỡng {int(moisture_threshold)}%")
        if temperature >= 30:
            factors.append("Nhiệt độ cao làm tăng tốc độ bay hơi")
        if air_humidity < 55:
            factors.append("Không khí khô đẩy nhanh thoát hơi nước")
        if light_lux >= 18000:
            factors.append("Cường độ nắng mạnh")
        if not factors:
            factors.append("Điều kiện môi trường ổn định")

        if should_water:
            summary_text = (
                f"Độ ẩm đất hiện tại {round(soil_moisture)}%, nhiệt độ {round(temperature, 1)}°C "
                f"→ AI dự đoán cần tưới {predicted_seconds} giây"
            )
            recommendation = f"Đề xuất tưới ngay để đưa độ ẩm đất về mục tiêu {int(target_moisture)}%."
        elif predicted_seconds > 0:
            summary_text = (
                f"Độ ẩm đất hiện tại {round(soil_moisture)}%, nhiệt độ {round(temperature, 1)}°C "
                f"→ Chưa cần tưới, dự phòng {predicted_seconds} giây khi xuống dưới {int(moisture_threshold)}%"
            )
            recommendation = "Đất vẫn đủ ẩm theo ngưỡng cài đặt hiện tại."
        else:
            summary_text = (
                f"Độ ẩm đất hiện tại {round(soil_moisture)}%, nhiệt độ {round(temperature, 1)}°C "
                f"→ Độ ẩm đã đạt mức lý tưởng, không cần tưới"
            )
            recommendation = "Hệ thống duy trì trạng thái theo dõi."

        return {
            "predicted_seconds": predicted_seconds,
            "should_water": should_water,
            "confidence": confidence,
            "summary_text": summary_text,
            "recommendation": recommendation,
            "model_version": self.model_version,
            "real_samples_count": self.real_samples,
            "factors": factors,
        }

    def get_metadata(self) -> Dict[str, Any]:
        total = self.baseline_samples + self.real_samples
        real_ratio = round((self.real_samples / max(1, total)) * 100, 1)
        return {
            "model_version": self.model_version,
            "baseline_samples": self.baseline_samples,
            "real_samples": self.real_samples,
            "real_data_ratio": real_ratio,
            "mae_seconds": self.mae_seconds,
            "r2_score": self.r2_score,
            "last_trained_at": self.last_trained_at,
        }

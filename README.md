# AgroSense Complete — Hệ thống Tưới cây Thông minh IoT + AI (Nhóm 11)

Thư mục này đã **gộp gọn đầy đủ cả 3 phần** thành 1 hệ thống duy nhất:
- **Backend FastAPI + AI + SQLite** (`backend/`)
- **Mobile Web App PWA** (`mobile-app/`, đã build sẵn trong `mobile-app/dist/`)
- **Firmware ESP32 hợp nhất** (`firmware/esp32_smart_irrigation/esp32_smart_irrigation.ino`)
- **Firmware gốc offline dự phòng** (`firmware/legacy_offline/cam_bien_tuoi_cay.ino`)

---

## 1. Cấu trúc thư mục

```text
AgroSense_Complete/
├── backend/
│   ├── main.py              # API FastAPI + phục vụ luôn App Web PWA từ mobile-app/dist
│   ├── ai_model.py          # Mô hình AI dự đoán thời gian tưới
│   ├── database.py          # SQLite lưu lịch sử, cấu hình, cảnh báo, phản hồi
│   ├── serial_bridge.py     # Cầu nối USB COM -> Backend (đọc được cả JSON & text gốc)
│   └── requirements.txt
├── mobile-app/              # Mã nguồn React/Vite + thư mục dist/ đã build sẵn
├── firmware/
│   ├── esp32_smart_irrigation/
│   │   └── esp32_smart_irrigation.ino   # Firmware chính (đúng chuẩn thư mục Arduino IDE)
│   └── legacy_offline/
│       └── cam_bien_tuoi_cay.ino        # Code test mạch offline gốc
├── start_system.bat         # Chạy 1-click Backend + App Web trên Windows
├── start_usb_bridge.bat     # Chạy 1-click cầu nối USB COM3 -> Backend
├── render.yaml              # Cấu hình deploy Cloud 24/7 trên Render
└── DEPLOY_RENDER.md         # Hướng dẫn deploy miễn phí lên Render
```

---

## 2. Sơ đồ chân phần cứng ESP32

| Thiết bị | Chân ESP32 | Ghi chú |
|---|---|---|
| **DHT22** (nhiệt độ, độ ẩm KK) | `GPIO 15` | `DHTTYPE DHT22` |
| **Cảm biến độ ẩm đất** | `GPIO 34` | Lọc 10 mẫu; `Raw <= 100` → lỗi cảm biến; `2200..1000` → `0..100%` |
| **BH1750** (ánh sáng) | `SDA 21`, `SCL 22` | Giao tiếp I2C |
| **LCD 16x2 I2C** | `SDA 21`, `SCL 22` | Địa chỉ `0x27`, hiển thị 2 trang luân phiên 2.5 giây |
| **Relay máy bơm** | `GPIO 26` | **Active-HIGH** (`HIGH` = BẬT, `LOW` = TẮT) |

---

## 3. Cách chạy hệ thống trên máy tính (Nhanh nhất)

### Bước 1: Chạy Backend + Mobile App
Nhấp đúp vào file **`start_system.bat`**.
- Lần đầu script sẽ tự tạo `.venv` và cài các thư viện trong `backend/requirements.txt`.
- Trình duyệt tự mở: `http://localhost:8000`
- Mở trên điện thoại cùng mạng Wi-Fi: xem IPv4 máy tính bằng lệnh `ipconfig` rồi mở `http://<IP-máy-tính>:8000`

*(Hệ thống có sẵn chế độ simulator để test ngay giao diện và AI kể cả khi chưa cắm ESP32.)*

### Bước 2: Nạp code cho ESP32
1. Mở **Arduino IDE** → mở file:
   `firmware/esp32_smart_irrigation/esp32_smart_irrigation.ino`
2. Cài đủ các thư viện trong Library Manager:
   - `LiquidCrystal I2C` (Frank de Brabander)
   - `DHT sensor library` (Adafruit) + `Adafruit Unified Sensor`
   - `BH1750` (Christopher Laws)
   - `ArduinoJson` (Benoit Blanchon — bản 6.x)
3. Sửa cấu hình ở đầu file `.ino`:
   ```cpp
   const char* WIFI_SSID     = "TEN_WIFI_CUA_BAN";
   const char* WIFI_PASSWORD = "MAT_KHAU_WIFI";
   // Chay Local cung Wi-Fi:
   const char* SERVER_BASE   = "http://<IP-may-tinh>:8000";
   // Hoac Cloud Render 24/7:
   // const char* SERVER_BASE = "https://agrosense-nhom11.onrender.com";
   ```
4. Chọn board **ESP32 Dev Module**, chọn đúng cổng **COM**, bấm **Upload**.

---

## 4. Kết nối ESP32 bằng cáp USB (nếu không dùng Wi-Fi)

Nếu muốn cắm thẳng ESP32 vào máy tính qua USB (kể cả khi đang nạp `cam_bien_tuoi_cay.ino` cũ):
1. Đảm bảo `start_system.bat` đang chạy.
2. Đóng Serial Monitor của Arduino IDE (để nhả cổng COM).
3. Nhấp đúp **`start_usb_bridge.bat`**, nhập cổng COM (vd `COM3`) và bấm Enter.

---

## 5. Chạy Cloud 24/7 miễn phí (tắt máy tính vẫn hoạt động)

Xem chi tiết trong file `DEPLOY_RENDER.md`. Sau khi deploy lên Render, đổi `SERVER_BASE` trong ESP32 sang link `https://<ten-app>.onrender.com` rồi nạp lại.

---

## 6. Sửa giao diện Mobile App (tùy chọn, cần Node.js)

Chỉ cần nếu bạn muốn chỉnh sửa code React trong `mobile-app/src/`:
```powershell
cd mobile-app
npm install
npm run build
```
Sau khi `npm run build` xong, thư mục `mobile-app/dist/` sẽ được cập nhật và `start_system.bat` tự động dùng giao diện mới.

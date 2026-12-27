# Hướng Dẫn Sử Dụng Toàn Bộ Hệ Thống AgroSense (Nhóm 11 - D18CNPM3)

Tài liệu này hướng dẫn từ **A → Z** cách lắp đặt, nạp firmware ESP32, chạy Backend AI + App Web, kết nối qua Wi-Fi/USB, deploy Cloud 24/7 lên Render và xuất file **`.apk`** cài lên điện thoại Android thật.

---

## 1. Tổng quan hệ thống & cấu trúc thư mục

```text
AgroSense_Complete/
├── backend/
│   ├── main.py              # API FastAPI, tự phục vụ giao diện web từ mobile-app/dist
│   ├── ai_model.py          # Mô hình AI dự đoán thời gian tưới
│   ├── database.py          # SQLite lưu lịch sử đo, phiên tưới, cấu hình, cảnh báo
│   ├── serial_bridge.py     # Cầu nối USB (COM) -> Backend (hỗ trợ cả JSON & text gốc)
│   └── requirements.txt     # Thư viện Python
├── mobile-app/
│   ├── src/                 # Mã nguồn giao diện React + Vite + Tailwind
│   ├── public/              # manifest.json, sw.js, icon.svg, icon-192.png, icon-512.png
│   └── dist/                # Bản build sẵn (dùng trực tiếp khi chạy start_system.bat)
├── firmware/
│   ├── esp32_smart_irrigation/
│   │   └── esp32_smart_irrigation.ino   # Firmware ESP32 hợp nhất (kết nối App + Fallback)
│   └── legacy_offline/
│       └── cam_bien_tuoi_cay.ino        # Code test mạch offline gốc (dự phòng)
├── start_system.bat         # Chạy 1-click Backend + App Web trên máy tính
├── start_usb_bridge.bat     # Chạy 1-click cầu nối USB COM -> Backend
├── render.yaml              # Cấu hình deploy Cloud 24/7 trên Render.com
├── DEPLOY_RENDER.md         # Hướng dẫn ngắn gọn deploy Render
├── README.md                # Tóm tắt nhanh
└── HUONG_DAN_SU_DUNG.md     # Tài liệu hướng dẫn đầy đủ (file này)
```

### Luồng hoạt động
```text
ESP32 (DHT22 + Cảm biến đất + BH1750 + LCD 16x2 + Relay bơm)
   ├── Cách 1 (Wi-Fi / Cloud):  POST /api/telemetry  &  GET /api/esp32/sync
   └── Cách 2 (Cáp USB):        serial_bridge.py đọc cổng COM -> POST /api/telemetry
                ↓
      Backend FastAPI + Mô hình AI + SQLite (backend/)
                ↓
      App Mobile / Web PWA (mobile-app/dist) — hoặc file .apk qua PWABuilder
```

---

## 2. Sơ đồ chân phần cứng ESP32

| Linh kiện | Chân ESP32 | Thông số / Hiệu chuẩn |
|---|---|---|
| **DHT22** (nhiệt độ & độ ẩm KK) | `GPIO 15` | `DHTTYPE DHT22` |
| **Cảm biến độ ẩm đất** (Analog) | `GPIO 34` | Lọc 10 mẫu hợp lệ; `Raw <= 100` → báo lỗi cảm biến & tự tắt bơm; `map(raw, 2200, 1000, 0, 100)` |
| **BH1750** (cường độ ánh sáng) | `SDA 21`, `SCL 22` | Giao tiếp I2C |
| **LCD 16×2 I2C** | `SDA 21`, `SCL 22` | Địa chỉ `0x27`, hiển thị 2 trang luân phiên mỗi `2.5 giây` |
| **Relay điều khiển máy bơm** | `GPIO 26` | **Active-HIGH** (`HIGH` = BẬT bơm, `LOW` = TẮT bơm) |

> **An toàn phần cứng:** Khi mất kết nối Wi-Fi/Backend, ESP32 tự động **fallback về chế độ tự tưới cục bộ** theo ngưỡng `dryThreshold` (mặc định `40%`). Nếu cảm biến đất bị tuột dây/lỗi (`Raw <= 100`), bơm **bắt buộc TẮT** để tránh ngập úng.

---

## 3. Chạy thử toàn bộ hệ thống trên máy tính (Local)

### Bước 1: Khởi động Backend + App Web
1. Đảm bảo máy đã cài **Python 3.10+** (có tích chọn *Add Python to PATH*).
2. Nhấp đúp file **`start_system.bat`**.
3. Lần đầu chạy, script sẽ tự tạo môi trường ảo `.venv` và cài các gói trong `backend/requirements.txt`.
4. Trình duyệt tự mở: **`http://localhost:8000`**.
   - Nếu mở trên **điện thoại cùng mạng Wi-Fi**: mở PowerShell/CMD trên máy tính, gõ `ipconfig`, lấy địa chỉ **IPv4** (ví dụ `192.168.1.100`), rồi truy cập `http://192.168.1.100:8000`.
   - *(Mặc định Backend có sẵn chế độ simulator để bạn thử giao diện & AI ngay cả khi chưa cắm mạch thật.)*

### Bước 2: Dùng giao diện App
Hệ thống gồm các mục chính:
- **Tổng quan (Overview)**: Xem 4 thông số cảm biến theo thời gian thực (độ ẩm đất, nhiệt độ, độ ẩm không khí, ánh sáng), tình trạng bơm/bình nước và dự đoán từ AI.
- **Điều khiển (Control)**:
  - Chuyển chế độ **AUTO** (tự tưới theo ngưỡng + AI) hoặc **MANUAL** (bật/tắt bơm chủ động).
  - Bấm tưới ngay / dừng khẩn cấp.
  - Cài ngưỡng độ ẩm tối thiểu, độ ẩm mục tiêu, thời gian tưới tối đa, dung tích bình nước, lưu lượng bơm và thời gian nghỉ (cooldown).
- **Lịch sử (History)**: Xem biểu đồ các chỉ số cảm biến theo khoảng thời gian.
- **Phản hồi & Huấn luyện AI (Feedback)**: Sau mỗi đợt tưới ~5 phút, đánh giá kết quả (*vừa đủ / còn khô / quá ướt*) để hệ thống cập nhật dữ liệu và **Retrain AI** chính xác hơn với loại đất & cây trồng của bạn.
- **Cảnh báo (Alerts)**: Theo dõi cảnh báo lỗi cảm biến, bình nước sắp cạn, mất kết nối Wi-Fi ESP32.

---

## 4. Nạp firmware cho ESP32

### Bước 1: Cài thư viện trong Arduino IDE
Mở **Arduino IDE** → *Sketch → Include Library → Manage Libraries...* → cài đủ 6 thư viện:
1. `LiquidCrystal I2C` (Frank de Brabander)
2. `DHT sensor library` (Adafruit)
3. `Adafruit Unified Sensor` (Adafruit)
4. `BH1750` (Christopher Laws)
5. `ArduinoJson` (Benoit Blanchon — **bản 6.x**)
6. `WiFiManager` (tzapu)

### Bước 2: Upload code 1 lần duy nhất (KHÔNG cần điền Wi-Fi trong code!)
1. Mở file: `firmware/esp32_smart_irrigation/esp32_smart_irrigation.ino`
2. *Tools → Board* → chọn **ESP32 Dev Module**.
3. *Tools → Port* → chọn cổng **COM** của ESP32.
4. Bấm **Upload**.

### Bước 3: Bắt Wi-Fi bất kỳ & chọn Cloud hoặc Local bằng điện thoại
1. Sau khi nạp xong (hoặc khi đến nơi có Wi-Fi mới), ESP32 không thấy Wi-Fi cũ sẽ tự phát ra mạng tạm tên **`AgroSense-Setup`** (màn hình LCD cũng sẽ hiển thị dòng này).
2. Lấy điện thoại kết nối vào **`AgroSense-Setup`** → trình duyệt tự mở trang cấu hình (nếu không tự mở, truy cập **`192.168.4.1`**).
3. Bấm **Configure WiFi**:
   - Chọn tên **Wi-Fi 2.4GHz** (nhà, trường học, quán café hoặc **Hotspot 4G điện thoại**) và nhập mật khẩu.
   - Ở ô **Server URL**:
     - **Dùng Cloud 24/7 (tắt máy tính vẫn chạy)**: giữ nguyên `https://agrosense-nhom11.onrender.com`
     - **Dùng Local cùng mạng Wi-Fi**: nhập `http://<IPv4-máy-tính>:8000` (sau khi đã bật `start_system.bat`)
   - Bấm **Save** → ESP32 lưu vĩnh viễn vào bộ nhớ Flash (NVS) và tự kết nối lại mỗi lần bật nguồn.
4. **Muốn đổi sang Wi-Fi khác hoặc chuyển Cloud ↔ Local sau này**: chỉ cần **nhấn giữ nút `BOOT` (`GPIO 0`) trên mạch ESP32 khoảng 3 giây**, mạch sẽ mở lại **`AgroSense-Setup`**.
5. Nếu sau 2 phút chưa ai cấu hình, ESP32 tự chuyển về **OFFLINE MODE** (tự tưới cục bộ theo ngưỡng an toàn).

---

## 5. Kết nối ESP32 bằng cáp USB (không cần Wi-Fi)

Dùng cách này khi demo ở nơi không có Wi-Fi hoặc khi muốn dùng luôn bản firmware gốc `firmware/legacy_offline/cam_bien_tuoi_cay.ino`:
1. Chạy **`start_system.bat`** trước.
2. **Đóng Serial Monitor** của Arduino IDE (để nhả cổng COM).
3. Nhấp đúp **`start_usb_bridge.bat`**.
4. Nhập cổng COM của ESP32 (mặc định `COM3`), bấm Enter (mặc định gửi về `http://127.0.0.1:8000/api/telemetry`).

---

## 6. Deploy Cloud 24/7 miễn phí lên Render (tắt máy tính vẫn chạy)

1. Đẩy toàn bộ thư mục **`AgroSense_Complete`** lên 1 repository **GitHub**:
   ```powershell
   cd "e:\AgroSense"
   git init
   git add .
   git commit -m "AgroSense IoT Nhom 11"
   git branch -M main
   git remote add origin https://github.com/<TEN_GITHUB>/agrosense-nhom11.git
   git push -u origin main
   ```
2. Đăng nhập **https://render.com** bằng GitHub → **New + → Blueprint** (hoặc Web Service) → chọn repo vừa tạo.
3. Render tự đọc file `render.yaml` và build trong khoảng 1–2 phút, cấp link cố định dạng:
   `https://<ten-app>.onrender.com`
4. Cập nhật `SERVER_BASE` trong `esp32_smart_irrigation.ino` thành link Render mới và nạp lại ESP32. Từ đây ESP32 chỉ cần cấp nguồn 5V là chạy 24/7 qua Wi-Fi.

---

## 7. Cài app lên điện thoại thật & xuất file `.apk`

Project đã được tích hợp sẵn icon chuẩn (`icon-192.png`, `icon-512.png`), `manifest.json` và `sw.js`.

### Cách A: Cài trực tiếp PWA (nhanh nhất, cả Android & iPhone)
- **Android (Chrome)**: mở link Render (`https://...onrender.com`) → bấm menu `⋮` → **Thêm vào màn hình chính / Cài đặt ứng dụng**.
- **iPhone (Safari)**: mở link Render → bấm nút **Chia sẻ** → **Thêm vào MH chính**.

### Cách B: Xuất file `.apk` thật bằng PWABuilder (không cần Android Studio)
1. Truy cập **https://www.pwabuilder.com**.
2. Dán link HTTPS Render của bạn → bấm **Start**.
3. Chờ kiểm tra xong → bấm **Package for stores** → chọn **Android** → **Generate Package**.
4. Tải file `.zip` về, giải nén lấy file **`.apk`** rồi chép sang điện thoại Android để cài (cho phép cài ứng dụng từ nguồn này nếu Android hỏi).

*(Nếu sau này muốn đóng gói `.apk` chạy offline/LAN hoàn toàn không qua Render, hãy cài Android Studio + JDK và dùng Capacitor bọc thư mục `mobile-app/dist/`.)*

---

## 8. Chỉnh sửa giao diện React (tùy chọn)

Chỉ cần **Node.js** khi bạn muốn sửa code giao diện trong `mobile-app/src/`:
```powershell
cd "e:\AgroSense\mobile-app"
npm install
npm run build
```
Sau khi `npm run build` hoàn tất, `mobile-app/dist/` được cập nhật tự động. Khởi động lại `start_system.bat` (hoặc push lên GitHub để Render tự deploy lại) để thấy giao diện mới.

---

## 9. Khắc phục sự cố thường gặp

| Triệu chứng | Nguyên nhân & Cách xử lý |
|---|---|
| `start_system.bat` báo không tìm thấy Python | Cài Python 3.10+ và tích chọn **Add Python to PATH** khi cài đặt. |
| LCD sáng đèn nền nhưng không hiện chữ | Kiểm tra dây `SDA=21`, `SCL=22`, chỉnh biến trở tương phản sau lưng module I2C, hoặc kiểm tra lại địa chỉ I2C (`0x27` / `0x3F`). |
| LCD báo `Dat:LOI Bom:OFF` | Giá trị analog chân `GPIO 34` đọc được `<= 100` (tuột dây tín hiệu, chưa cấp nguồn cảm biến đất, hoặc cảm biến hỏng). |
| ESP32 không gửi được dữ liệu về máy tính (Local) | Kiểm tra ESP32 và máy tính có chung Wi-Fi không, kiểm tra đúng `IPv4` trong `SERVER_BASE`, và cho phép port `8000` qua Windows Firewall. |
| `start_usb_bridge.bat` báo lỗi mở cổng COM | Tắt **Serial Monitor** trong Arduino IDE (mỗi cổng COM chỉ 1 chương trình được mở cùng lúc), kiểm tra đúng số COM trong Device Manager. |
| App trên Render tải chậm lần đầu | Gói miễn phí của Render tự "ngủ" sau thời gian không truy cập; đợi ~30–60 giây để server thức dậy. |
| Đã nạp code ESP32 nhưng bơm chạy ngược (ON thành OFF) | Code hiện cấu hình **Active-HIGH** (`HIGH` = BẬT). Nếu thay sang module relay Active-LOW, đổi dòng `digitalWrite(RELAY_PIN, on ? HIGH : LOW);` thành `on ? LOW : HIGH`. |

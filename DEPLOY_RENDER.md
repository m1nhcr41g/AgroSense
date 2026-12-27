# Hướng dẫn Deploy 24/7 miễn phí lên Render.com (Tắt máy tính vẫn chạy)

Hệ thống đã được cấu hình gộp chung **App Mobile PWA + Backend AI FastAPI** vào 1 dịch vụ miễn phí duy nhất trên Render.

## Bước 1: Đẩy thư mục `smart-irrigation-iot` lên GitHub
Mở PowerShell tại thư mục `smart-irrigation-iot` và chạy:
```powershell
cd "d:\kì 1 năm 4\HỆ THỐNG IOT\smart-irrigation-iot"
git init
git add .
git commit -m "AgroSense IoT Nhom 11"
git branch -M main
git remote add origin https://github.com/<TEN_GITHUB_CUA_BAN>/agrosense-nhom11.git
git push -u origin main
```

## Bước 2: Deploy 1-click trên Render.com (0đ, không cần thẻ)
1. Truy cập https://render.com và đăng nhập bằng tài khoản **GitHub**.
2. Chọn **New +** → **Blueprint** (hoặc **Web Service**).
3. Chọn repo `agrosense-nhom11` vừa đẩy lên → Render sẽ tự đọc file `render.yaml` và bấm **Apply / Create Web Service**.
4. Chờ khoảng 1–2 phút, bạn sẽ nhận được link cố định, ví dụ:
   `https://agrosense-nhom11.onrender.com`

## Bước 3: Mở trên mọi điện thoại & kết nối ESP32
- **Điện thoại / Máy tính bất kỳ (4G/5G/Wi-Fi)**: Mở thẳng `https://agrosense-nhom11.onrender.com` (có thể chọn *Thêm vào màn hình chính* để cài như app thật).
- **ESP32**: Mở `firmware/esp32_smart_irrigation.ino`, đổi dòng:
  ```cpp
  const char* SERVER_BASE = "https://agrosense-nhom11.onrender.com";
  ```
  rồi nạp lại. Từ giờ ESP32 chỉ cần cắm cục sạc điện thoại 5V là tự kết nối Cloud 24/7 mà không cần bật máy tính!

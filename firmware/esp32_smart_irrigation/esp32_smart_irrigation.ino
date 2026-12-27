/*
 * HE THONG TUOI CAY THONG MINH IOT + AI (NHOM 11 - D18CNPM3)
 * ============================================================
 * Tinh nang hoan chinh (1 ban nap dung moi luc moi noi):
 *   - Tu dong cau hinh Wi-Fi qua cong Web (WiFiManager) — KHONG CAN dien ten/pass trong code!
 *   - Chuyen linh hoat giua Cloud Render 24/7 va Local LAN ngay tren trang cau hinh (192.168.4.1)
 *   - Nhan giu nut BOOT (GPIO 0) 3 giay de doi Wi-Fi / doi Server moi luc
 *   - Mat Wi-Fi tu dong fallback ve che do tu tuoi cuc bo (bao ve cay)
 *   - In JSON moi 2 giay ra Serial de dung voi serial_bridge.py qua USB neu can
 *
 * Thu vien can cai trong Arduino IDE:
 *   - LiquidCrystal I2C (Frank de Brabander)
 *   - DHT sensor library + Adafruit Unified Sensor (Adafruit)
 *   - BH1750 (Christopher Laws)
 *   - ArduinoJson (Benoit Blanchon - ban 6.x)
 *   - WiFiManager (tzapu)
 *
 * So do chan (giu nguyen 100% mach that):
 *   - DHT22          : GPIO 15
 *   - Soil Moisture  : GPIO 34 (Loc 10 mau, Raw <= 100 => LOI CAM BIEN, map 2200..1000 => 0..100%)
 *   - BH1750 + LCD   : I2C SDA GPIO 21, SCL GPIO 22 (LCD dia chi 0x27)
 *   - Relay Bom      : GPIO 26 (Active-HIGH: HIGH = BAT, LOW = TAT)
 *   - Nut BOOT       : GPIO 0  (co san tren board ESP32, giu 3 giay de doi Wi-Fi / Server)
 */

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <WiFiManager.h>
#include <Preferences.h>
#include <esp_wifi.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <DHT.h>
#include <BH1750.h>
#include <ArduinoJson.h>

// ===== MAC DINH =====
const char* DEFAULT_SERVER_BASE = "https://agrosense-nhom11.onrender.com";
const char* AP_NAME             = "AgroSense-Setup";
const int   PORTAL_TIMEOUT_SEC  = 120; // Cho 2 phut, neu khong cau hinh thi chay tuoi cuc bo

// ===== CHAN KET NOI & HIEU CHUAN =====
#define DHTPIN         15
#define DHTTYPE        DHT22
#define SOIL_PIN       34
#define RELAY_PIN      26
#define BOOT_BTN_PIN   0
#define SOIL_DRY_RAW   2200
#define SOIL_WET_RAW   1000
#define SOIL_ERR_RAW   100

// Chu ky cap nhat (ms)
const unsigned long TELEMETRY_INTERVAL_MS   = 5000;  // 5s on dinh nhat cho Hotspot + Render TLS
const unsigned long WIFI_RECONNECT_INTERVAL = 20000; // Cho autoReconnect tu chay truoc
const unsigned long LCD_TOGGLE_INTERVAL_MS  = 2500;
const unsigned long BOOT_HOLD_RESET_MS      = 3000;
const int           HTTP_TIMEOUT_MS         = 8000;  // Render HTTPS doi khi mat 3-6s
const int           MAX_CONSECUTIVE_FAILS   = 3;     // Chong bao mat ket noi gia khi mang lag 1 nhip

LiquidCrystal_I2C lcd(0x27, 16, 2);
DHT dht(DHTPIN, DHTTYPE);
BH1750 lightMeter;
Preferences prefs;
WiFiClientSecure sharedSecureClient;

// Cau hinh luu trong bo nho Flash (NVS)
char serverBase[128] = "";

// Trang thai dong bo tu App (qua Wi-Fi hoac cap USB 2 chieu)
String currentMode       = "AUTO";
float  dryThreshold      = 40.0;
bool   isPumpOn          = false;
bool   backendConnected  = false;
int    httpFailCount     = 0;

unsigned long lastTelemetryMs   = 0;
unsigned long lastUsbCmdMs      = 0;
unsigned long lastWifiAttemptMs = 0;
unsigned long lastLcdToggleMs   = 0;
unsigned long bootBtnDownMs     = 0;
int           lcdPage           = 0;
const unsigned long USB_CMD_TIMEOUT_MS = 15000;

bool usbBridgeActive() {
  return lastUsbCmdMs > 0 && (millis() - lastUsbCmdMs < USB_CMD_TIMEOUT_MS);
}

void readSerialCommand(bool sensorError) {
  while (Serial.available() > 0) {
    String line = Serial.readStringUntil('\n');
    line.trim();
    if (!line.startsWith("{")) {
      continue;
    }

    StaticJsonDocument<256> doc;
    if (deserializeJson(doc, line)) {
      continue;
    }
    if (!doc["cmd"]) {
      continue;
    }

    lastUsbCmdMs = millis();
    currentMode  = doc["mode"] | currentMode;
    dryThreshold = doc["moisture_threshold"] | dryThreshold;
    bool cmdPump = doc["pump_on"] | false;
    setPump(sensorError ? false : cmdPump);
  }
}

void loadServerConfig() {
  prefs.begin("agrosense", true);
  String saved = prefs.getString("server", DEFAULT_SERVER_BASE);
  prefs.end();

  saved.trim();
  if (saved.length() == 0) {
    saved = DEFAULT_SERVER_BASE;
  }
  while (saved.endsWith("/")) {
    saved.remove(saved.length() - 1);
  }
  saved.toCharArray(serverBase, sizeof(serverBase));
}

void saveServerConfig(const String& url) {
  String clean = url;
  clean.trim();
  if (clean.length() == 0) {
    clean = DEFAULT_SERVER_BASE;
  }
  while (clean.endsWith("/")) {
    clean.remove(clean.length() - 1);
  }

  prefs.begin("agrosense", false);
  prefs.putString("server", clean);
  prefs.end();

  clean.toCharArray(serverBase, sizeof(serverBase));
  Serial.printf("Da luu Server URL: %s\n", serverBase);
}

void showPortalOnLcd() {
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Ket noi WiFi:");
  lcd.setCursor(0, 1);
  lcd.print(AP_NAME);
}

bool startWiFiPortal(bool forcePortal) {
  WiFi.mode(WIFI_STA);

  WiFiManager wm;
  wm.setConfigPortalTimeout(PORTAL_TIMEOUT_SEC);
  wm.setConnectTimeout(15);

  WiFiManagerParameter paramServer(
    "server",
    "Server URL (Render hoac http://IP:8000)",
    serverBase,
    sizeof(serverBase) - 1
  );
  wm.addParameter(&paramServer);

  bool connected = false;
  if (forcePortal) {
    Serial.printf("Mo cong cau hinh %s (192.168.4.1)...\n", AP_NAME);
    showPortalOnLcd();
    connected = wm.startConfigPortal(AP_NAME);
  } else {
    lcd.clear();
    lcd.setCursor(0, 0);
    lcd.print("Dang bat WiFi...");
    lcd.setCursor(0, 1);
    lcd.print("hoac mo Setup AP");

    wm.setAPCallback([](WiFiManager*) {
      Serial.printf("Khong thay WiFi cu -> mo AP: %s (192.168.4.1)\n", AP_NAME);
      showPortalOnLcd();
    });

    connected = wm.autoConnect(AP_NAME);
  }

  // Luu Server URL nguoi dung vua nhap (neu co thay doi)
  String newServer = String(paramServer.getValue());
  newServer.trim();
  if (newServer.length() > 0 && newServer != String(serverBase)) {
    saveServerConfig(newServer);
  }

  return connected;
}

void setPump(bool on) {
  isPumpOn = on;
  digitalWrite(RELAY_PIN, on ? HIGH : LOW); // Active-HIGH
}

int readSoilRawFiltered() {
  long sum = 0;
  int validCount = 0;

  for (int i = 0; i < 10; i++) {
    int val = analogRead(SOIL_PIN);
    if (val > SOIL_ERR_RAW) {
      sum += val;
      validCount++;
    }
    delay(20);
  }

  if (validCount == 0) {
    return -1;
  }
  return (int)(sum / validCount);
}

void ensureWifiConnected() {
  if (WiFi.status() == WL_CONNECTED) {
    lastWifiAttemptMs = millis();
    return;
  }
  backendConnected = false;

  // Khong spam WiFi.reconnect() lien tuc vi ESP32 dang tu ket noi lai ("sta is connecting")
  unsigned long now = millis();
  if (now - lastWifiAttemptMs >= WIFI_RECONNECT_INTERVAL) {
    lastWifiAttemptMs = now;
    Serial.printf("[WiFi] Mat ket noi lau (status=%d) -> khoi dong lai WiFi STA...\n", (int)WiFi.status());
    WiFi.disconnect(false, false);
    delay(100);
    WiFi.reconnect();
  }
}

void checkBootButtonForReset() {
  if (digitalRead(BOOT_BTN_PIN) == LOW) {
    if (bootBtnDownMs == 0) {
      bootBtnDownMs = millis();
    } else if (millis() - bootBtnDownMs >= BOOT_HOLD_RESET_MS) {
      bootBtnDownMs = 0;
      setPump(false);
      Serial.println("Phat hien giu nut BOOT -> mo cong doi WiFi / Server!");
      startWiFiPortal(true);
      lcd.clear();
    }
  } else {
    bootBtnDownMs = 0;
  }
}

void recordHttpFailure(const char* tag, int code) {
  httpFailCount++;
  Serial.printf("[%s] LOI HTTP %d (%s) | fail=%d | RSSI=%d | Heap=%u\n",
                tag,
                code,
                code < 0 ? HTTPClient::errorToString(code).c_str() : "server",
                httpFailCount,
                WiFi.RSSI(),
                ESP.getFreeHeap());
  if (httpFailCount >= MAX_CONSECUTIVE_FAILS) {
    backendConnected = false;
  }
}

void sendTelemetryToApp(int soilRaw, int soilPercent, float temp, float hum, float lux, bool sensorError) {
  int reportedRaw = sensorError ? 0 : soilRaw;

  // In JSON ra Serial de serial_bridge.py co the doc qua USB
  StaticJsonDocument<256> doc;
  doc["soil_raw"]      = reportedRaw;
  doc["soil_moisture"] = soilPercent;
  doc["temperature"]   = round(temp * 10.0) / 10.0;
  doc["air_humidity"]  = round(hum * 10.0) / 10.0;
  doc["light_lux"]     = round(lux * 10.0) / 10.0;
  doc["pump_on"]       = isPumpOn;
  doc["valve_on"]      = isPumpOn;
  doc["wifi_rssi"]     = (WiFi.status() == WL_CONNECTED) ? WiFi.RSSI() : -99;
  doc["device_id"]     = "esp32-nhom11";

  String payload;
  serializeJson(doc, payload);
  Serial.println(payload);

  if (WiFi.status() != WL_CONNECTED) {
    backendConnected = false;
    return;
  }

  HTTPClient http;
  String url = String(serverBase) + "/api/telemetry";
  http.setReuse(false);
  http.setTimeout(HTTP_TIMEOUT_MS);

  bool began = false;
  if (url.startsWith("https://")) {
    sharedSecureClient.stop();
    sharedSecureClient.setInsecure();
    sharedSecureClient.setHandshakeTimeout(10);
    sharedSecureClient.setTimeout(HTTP_TIMEOUT_MS / 1000);
    began = http.begin(sharedSecureClient, url);
  } else {
    began = http.begin(url);
  }

  if (!began) {
    recordHttpFailure("TELEMETRY", -1);
    return;
  }

  http.addHeader("Content-Type", "application/json");
  http.addHeader("Connection", "close");

  int code = http.POST(payload);
  if (code == 200) {
    httpFailCount    = 0;
    backendConnected = true;
    Serial.printf("[TELEMETRY] OK 200 | RSSI=%d | Heap=%u\n", WiFi.RSSI(), ESP.getFreeHeap());
    StaticJsonDocument<512> respDoc;
    if (!deserializeJson(respDoc, http.getString())) {
      JsonVariant cmd = respDoc["command"];
      if (!cmd.isNull()) {
        currentMode  = cmd["mode"] | currentMode;
        dryThreshold = cmd["moisture_threshold"] | dryThreshold;
        bool cmdPump = cmd["pump_on"] | false;
        setPump(sensorError ? false : cmdPump);
      }
    }
  } else {
    recordHttpFailure("TELEMETRY", code);
  }
  http.end();
  if (url.startsWith("https://")) {
    sharedSecureClient.stop();
  }
}

void setup() {
  Serial.begin(115200);
  Serial.println("\n=== AGROSENSE ESP32 - NHOM 11 (WiFiManager + Cloud/Local) ===");

  pinMode(RELAY_PIN, OUTPUT);
  pinMode(BOOT_BTN_PIN, INPUT_PULLUP);
  setPump(false);

  Wire.begin(21, 22);

  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("KHOI TAO HE THONG");
  lcd.setCursor(0, 1);
  lcd.print("AGROSENSE IOT...");

  dht.begin();
  lightMeter.begin();

  // Giam rot Wi-Fi & tranh phan manh RAM khi chay HTTPS dai han
  WiFi.onEvent([](WiFiEvent_t event, WiFiEventInfo_t info) {
    if (event == ARDUINO_EVENT_WIFI_STA_GOT_IP) {
      Serial.printf("[WiFi EVENT] Da co IP: %s | RSSI=%d\n",
                    WiFi.localIP().toString().c_str(), WiFi.RSSI());
    } else if (event == ARDUINO_EVENT_WIFI_STA_DISCONNECTED) {
      Serial.printf("[WiFi EVENT] DISCONNECTED! reason=%u\n",
                    info.wifi_sta_disconnected.reason);
    }
  });

  WiFi.setSleep(false);
  WiFi.setAutoReconnect(true);
  WiFi.persistent(true);
  sharedSecureClient.setInsecure();

  loadServerConfig();
  Serial.printf("Server mac dinh/da luu: %s\n", serverBase);

  // Giu nut BOOT khi vua cap nguon -> mo ngay cong cau hinh de doi Wi-Fi/Server
  bool forcePortal = (digitalRead(BOOT_BTN_PIN) == LOW);
  bool wifiOk = startWiFiPortal(forcePortal);

  // Tat triet de power-save o tang ESP-IDF sau khi WiFiManager thoat
  WiFi.setSleep(false);
  esp_wifi_set_ps(WIFI_PS_NONE);
  WiFi.setAutoReconnect(true);
  WiFi.setTxPower(WIFI_POWER_15dBm); // Giam sut ap & tranh bao hoa song khi de sat Hotspot/router

  if (wifiOk && WiFi.status() == WL_CONNECTED) {
    Serial.print("WiFi OK - IP: ");
    Serial.println(WiFi.localIP());
    lcd.clear();
    lcd.setCursor(0, 0);
    lcd.print("WiFi Connected!");
    lcd.setCursor(0, 1);
    lcd.print(WiFi.localIP());
    delay(1200);
  } else {
    Serial.println("Chua co WiFi -> tam chay che do tu tuoi cuc bo.");
    lcd.clear();
    lcd.setCursor(0, 0);
    lcd.print("OFFLINE MODE");
    lcd.setCursor(0, 1);
    lcd.print("Tu tuoi cuc bo");
    delay(1200);
  }

  lcd.clear();
}

void loop() {
  checkBootButtonForReset();
  ensureWifiConnected();

  float temp = dht.readTemperature();
  float hum  = dht.readHumidity();
  float lux  = lightMeter.readLightLevel();

  if (isnan(temp)) temp = 28.0;
  if (isnan(hum))  hum  = 60.0;
  if (lux < 0.0)   lux  = 0.0;

  int soilRaw     = readSoilRawFiltered();
  int soilPercent = 0;
  bool sensorError = (soilRaw == -1);

  if (sensorError) {
    setPump(false);
  } else {
    soilPercent = map(soilRaw, SOIL_DRY_RAW, SOIL_WET_RAW, 0, 100);
    soilPercent = constrain(soilPercent, 0, 100);
  }

  // Nhan lenh dieu khien truc tiep tu App qua cap USB (serial_bridge.py)
  readSerialCommand(sensorError);

  unsigned long now = millis();

  // Gui telemetry moi 5 giay (dong thoi nhan command moi tu Backend)
  if (now - lastTelemetryMs >= TELEMETRY_INTERVAL_MS) {
    lastTelemetryMs = now;
    sendTelemetryToApp(soilRaw, soilPercent, temp, hum, lux, sensorError);
  }

  // Fallback cuc bo neu mat ca Wi-Fi/Backend lan USB bridge de cay van duoc bao ve
  if (!backendConnected && !usbBridgeActive() && !sensorError) {
    setPump(soilPercent < dryThreshold);
  }

  // Hien thi LCD 2 trang luan phien moi 2.5 giay
  if (now - lastLcdToggleMs >= LCD_TOGGLE_INTERVAL_MS) {
    lastLcdToggleMs = now;
    lcdPage = (lcdPage + 1) % 2;
    lcd.clear();
  }

  if (lcdPage == 0) {
    lcd.setCursor(0, 0);
    lcd.printf("Nhiet do: %.1f C ", temp);
    lcd.setCursor(0, 1);
    lcd.printf("Do am KK: %.1f %% ", hum);
  } else {
    lcd.setCursor(0, 0);
    lcd.printf("Anh sang:%.0f Lx  ", lux);
    lcd.setCursor(0, 1);
    if (sensorError) {
      lcd.print("Dat:LOI  Bom:OFF");
    } else {
      lcd.printf("Dat:%d%% Bom:%s   ", soilPercent, isPumpOn ? "ON" : "OFF");
    }
  }

  delay(150);
}

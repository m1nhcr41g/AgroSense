#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <DHT.h>
#include <BH1750.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);

#define DHTPIN 15
#define DHTTYPE DHT22
DHT dht(DHTPIN, DHTTYPE);

BH1750 lightMeter;

#define SOIL_PIN 34
#define RELAY_PIN 26
#define DRY_THRESHOLD 40

int readSoilRawFiltered() {
  long sum = 0;
  int validCount = 0;

  for (int i = 0; i < 10; i++) {
    int val = analogRead(SOIL_PIN);
    if (val > 100) {
      sum += val;
      validCount++;
    }
    delay(20);
  }

  if (validCount == 0) {
    return -1;
  }
  return sum / validCount;
}

void setup() {
  Serial.begin(115200);

  pinMode(RELAY_PIN, OUTPUT);
  digitalWrite(RELAY_PIN, LOW);

  Wire.begin(21, 22);

  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("KHOI TAO HE THONG");
  lcd.setCursor(0, 1);
  lcd.print("CHAY TUOI TU DONG");

  dht.begin();
  lightMeter.begin();

  delay(2000);
  lcd.clear();
}

void loop() {
  float temp = dht.readTemperature();
  float hum = dht.readHumidity();
  float lux = lightMeter.readLightLevel();

  int soilRaw = readSoilRawFiltered();
  int soilPercent = 0;
  bool isPumpOn = false;
  bool sensorError = (soilRaw == -1);

  if (sensorError) {
    digitalWrite(RELAY_PIN, LOW);
    isPumpOn = false;
  } else {
    soilPercent = map(soilRaw, 2200, 1000, 0, 100);
    soilPercent = constrain(soilPercent, 0, 100);

    if (soilPercent < DRY_THRESHOLD) {
      digitalWrite(RELAY_PIN, HIGH);
      isPumpOn = true;
    } else {
      digitalWrite(RELAY_PIN, LOW);
      isPumpOn = false;
    }
  }

  Serial.println("---------------------------------");
  Serial.printf("Nhiet do: %.1f C\n", temp);
  Serial.printf("Do am KK: %.1f %%\n", hum);
  Serial.printf("Anh sang: %.1f Lux\n", lux);
  if (sensorError) {
    Serial.println("Do am Dat: LOI CAM BIEN (Raw <= 100)");
  } else {
    Serial.printf("Do am Dat: %d %% (Raw: %d)\n", soilPercent, soilRaw);
  }
  Serial.printf("Trang thai Bom: %s\n", isPumpOn ? "BAT" : "TAT");

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.printf("Nhiet do: %.1f C", temp);
  lcd.setCursor(0, 1);
  lcd.printf("Do am KK: %.1f %%", hum);
  delay(2500);

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.printf("Anh sang:%.0f Lx", lux);
  lcd.setCursor(0, 1);
  if (sensorError) {
    lcd.print("Dat:LOI  Bom:OFF");
  } else {
    lcd.printf("Dat:%d%% Bom:%s", soilPercent, isPumpOn ? "ON" : "OFF");
  }
  delay(2500);
}
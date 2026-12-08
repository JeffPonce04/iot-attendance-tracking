/*
 * IoT-Based Student Attendance Monitoring System
 * ESP32 + MFRC522 RC522 + I2C LCD + 4 LEDs + buzzer + optional servo
 *
 * Backend: PHP Laravel REST API + MySQL
 * Device authentication: X-DEVICE-KEY header
 *
 * Required Arduino libraries:
 * - MFRC522
 * - LiquidCrystal_I2C
 * - ESP32Servo
 * - ArduinoJson 7.x
 *
 * Board: ESP32 Dev Module
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <SPI.h>
#include <MFRC522.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <ESP32Servo.h>

// ------------------------- USER CONFIGURATION -------------------------

const char* WIFI_SSID = "Techno Spark 20pro 5g";
const char* WIFI_PASSWORD = "12042004";

// Use your computer's LAN IPv4 address, not 127.0.0.1.
// Example: http://192.168.1.10:8000/api
const char* API_BASE_URL = "http://10.121.221.155:8000/api";

// Copy the one-time key printed by `php artisan db:seed`.
// Do not share this key publicly.
const char* DEVICE_API_KEY = "lXLF8NWiSSfTVykOB53R6I7dtp66WT2f120icIO5bY3Xd69TpdB54tiP";

const char* FIRMWARE_VERSION = "1.0.0";

// Set true only when a physical gate/lock is installed and wired.
const bool USE_SERVO_GATE = false;

// LCD address is commonly 0x27. Change to 0x3F if your module uses that address.
#define LCD_ADDRESS 0x27

// ------------------------- PIN CONFIGURATION -------------------------

// RC522 uses VSPI pins.
#define RFID_SS_PIN   5
#define RFID_RST_PIN  4
#define RFID_SCK_PIN  18
#define RFID_MISO_PIN 19
#define RFID_MOSI_PIN 23

// Status indicators.
#define POWER_LED_PIN   32  // Red LED 1: power indicator, always ON
#define ERROR_LED_PIN   33  // Red LED 2: rejected scan / read / communication error
#define READY_LED_PIN   26  // Green LED: scanner ready / registration mode
#define SUCCESS_LED_PIN 25  // Orange LED: accepted scan / successful registration

#define BUZZER_PIN 27
#define SERVO_PIN  15

#define SERVO_CLOSED 0
#define SERVO_OPEN   90

// ------------------------- OBJECTS / STATE -------------------------

MFRC522 rfid(RFID_SS_PIN, RFID_RST_PIN);
LiquidCrystal_I2C lcd(LCD_ADDRESS, 16, 2);
Servo gateServo;
WiFiClient wifiClient;

unsigned long lastCommandPoll = 0;
unsigned long lastHeartbeat = 0;
unsigned long lastWifiAttempt = 0;
unsigned long lastApiErrorNotice = 0;

const unsigned long COMMAND_POLL_INTERVAL_MS = 2200;
const unsigned long HEARTBEAT_INTERVAL_MS = 5000;
const unsigned long WIFI_RETRY_INTERVAL_MS = 8000;

int activeSessionId = 0;
int registrationCommandId = 0;
String currentAttendanceType = "";
String currentSubject = "";
String currentSection = "";
bool scannerReady = false;
bool wifiWasConnected = false;

// ------------------------- LCD / LED HELPERS -------------------------

void lcdMessage(const String& line1, const String& line2) {
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print(line1.substring(0, 16));
  lcd.setCursor(0, 1);
  lcd.print(line2.substring(0, 16));
}

void setReadyState(bool ready) {
  scannerReady = ready;
  digitalWrite(READY_LED_PIN, ready ? HIGH : LOW);
  digitalWrite(ERROR_LED_PIN, LOW);
  digitalWrite(SUCCESS_LED_PIN, LOW);
}

void blinkError(int count = 2) {
  const bool wasReady = scannerReady;
  digitalWrite(READY_LED_PIN, LOW);
  for (int i = 0; i < count; i++) {
    digitalWrite(ERROR_LED_PIN, HIGH);
    tone(BUZZER_PIN, 900, 160);
    delay(190);
    digitalWrite(ERROR_LED_PIN, LOW);
    noTone(BUZZER_PIN);
    delay(120);
  }
  digitalWrite(READY_LED_PIN, wasReady ? HIGH : LOW);
}

void successSignal(const String& line1, const String& line2) {
  digitalWrite(SUCCESS_LED_PIN, HIGH);
  tone(BUZZER_PIN, 1900, 120);
  if (USE_SERVO_GATE) {
    gateServo.write(SERVO_OPEN);
  }
  lcdMessage(line1, line2);
  delay(350);
  digitalWrite(SUCCESS_LED_PIN, LOW);
  noTone(BUZZER_PIN);

  if (USE_SERVO_GATE) {
    delay(1200);
    gateServo.write(SERVO_CLOSED);
  }
}

void showScannerState() {
  if (registrationCommandId > 0) {
    setReadyState(true);
    lcdMessage("REGISTER RFID", "TAP CARD NOW");
    return;
  }

  if (activeSessionId > 0) {
    setReadyState(true);
    String line2 = currentAttendanceType == "TIME_OUT" ? "TAP FOR TIME OUT" : "TAP FOR TIME IN";
    lcdMessage("READY - TAP RFID", line2);
    return;
  }

  setReadyState(false);
  lcdMessage("SCANNER INACTIVE", "NO ACTIVE SESSION");
}

// ------------------------- HTTP HELPERS -------------------------

bool postJson(const String& path, const String& jsonBody, String& responseBody, int& httpCode) {
  if (WiFi.status() != WL_CONNECTED) {
    httpCode = -1;
    responseBody = "Wi-Fi is disconnected.";
    return false;
  }

  HTTPClient http;
  const String url = String(API_BASE_URL) + path;
  http.setTimeout(5000);

  if (!http.begin(wifiClient, url)) {
    httpCode = -2;
    responseBody = "Could not initialize HTTP connection.";
    return false;
  }

  http.addHeader("Content-Type", "application/json");
  http.addHeader("Accept", "application/json");
  http.addHeader("X-DEVICE-KEY", DEVICE_API_KEY);

  httpCode = http.POST(jsonBody);
  responseBody = http.getString();
  http.end();

  return httpCode >= 200 && httpCode < 300;
}

bool getJson(const String& path, String& responseBody, int& httpCode) {
  if (WiFi.status() != WL_CONNECTED) {
    httpCode = -1;
    responseBody = "Wi-Fi is disconnected.";
    return false;
  }

  HTTPClient http;
  const String url = String(API_BASE_URL) + path;
  http.setTimeout(5000);

  if (!http.begin(wifiClient, url)) {
    httpCode = -2;
    responseBody = "Could not initialize HTTP connection.";
    return false;
  }

  http.addHeader("Accept", "application/json");
  http.addHeader("X-DEVICE-KEY", DEVICE_API_KEY);

  httpCode = http.GET();
  responseBody = http.getString();
  http.end();

  return httpCode >= 200 && httpCode < 300;
}

void reportDeviceEvent(const String& eventType, const String& severity, const String& message) {
  if (WiFi.status() != WL_CONNECTED) return;

  JsonDocument doc;
  doc["event_type"] = eventType;
  doc["severity"] = severity;
  doc["message"] = message;
  doc["metadata"]["firmware_version"] = FIRMWARE_VERSION;
  doc["metadata"]["wifi_rssi"] = WiFi.RSSI();

  String body;
  serializeJson(doc, body);

  String response;
  int code = 0;
  postJson("/device/events", body, response, code);
}

// ------------------------- WI-FI / BACKEND -------------------------

void connectWifiNonBlocking() {
  if (WiFi.status() == WL_CONNECTED) return;
  if (millis() - lastWifiAttempt < WIFI_RETRY_INTERVAL_MS) return;

  lastWifiAttempt = millis();
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  lcdMessage("CONNECTING WIFI", "PLEASE WAIT...");
}

void sendHeartbeat() {
  if (WiFi.status() != WL_CONNECTED) return;

  JsonDocument doc;
  doc["firmware_version"] = FIRMWARE_VERSION;
  doc["ip_address"] = WiFi.localIP().toString();

  String body;
  serializeJson(doc, body);

  String response;
  int code = 0;
  if (!postJson("/device/heartbeat", body, response, code)) {
    if (millis() - lastApiErrorNotice > 10000) {
      lastApiErrorNotice = millis();
      reportDeviceEvent("HEARTBEAT_FAILED", "WARNING", "Heartbeat request failed. HTTP code: " + String(code));
    }
  }
}

void pollBackend() {
  if (WiFi.status() != WL_CONNECTED) return;

  String response;
  int code = 0;
  if (!getJson("/device/commands", response, code)) {
    if (millis() - lastApiErrorNotice > 10000) {
      lastApiErrorNotice = millis();
      lcdMessage("API CONNECTION", "CHECK SERVER");
      reportDeviceEvent("API_POLL_FAILED", "ERROR", "Could not poll device commands. HTTP code: " + String(code));
    }
    return;
  }

  JsonDocument doc;
  DeserializationError error = deserializeJson(doc, response);
  if (error) {
    reportDeviceEvent("INVALID_API_JSON", "ERROR", "The Laravel API returned unreadable JSON.");
    return;
  }

  activeSessionId = 0;
  currentAttendanceType = "";
  currentSubject = "";
  currentSection = "";
  registrationCommandId = 0;

  JsonVariantConst session = doc["active_session"];
  if (!session.isNull()) {
    activeSessionId = session["id"] | 0;
    currentAttendanceType = String((const char*)(session["attendance_type"] | ""));
    currentSubject = String((const char*)(session["subject"] | ""));
    currentSection = String((const char*)(session["section"] | ""));
  }

  JsonVariantConst command = doc["command"];
  if (!command.isNull()) {
    const char* commandType = command["type"] | "";
    if (String(commandType) == "REGISTER_RFID") {
      registrationCommandId = command["id"] | 0;
    }
  }

  showScannerState();
}

// ------------------------- RFID SCAN PROCESSING -------------------------

String readCardUid() {
  String uid = "";
  for (byte i = 0; i < rfid.uid.size; i++) {
    if (rfid.uid.uidByte[i] < 0x10) uid += "0";
    uid += String(rfid.uid.uidByte[i], HEX);
  }
  uid.toUpperCase();
  return uid;
}

String makeScanReference() {
  String mac = WiFi.macAddress();
  mac.replace(":", "");
  return mac + "-" + String(millis()) + "-" + String(random(1000, 9999));
}

void processRegistrationTap(const String& uid) {
  JsonDocument doc;
  doc["command_id"] = registrationCommandId;
  doc["uid"] = uid;

  String body;
  serializeJson(doc, body);

  String response;
  int code = 0;
  bool ok = postJson("/device/rfid-registration", body, response, code);

  JsonDocument result;
  deserializeJson(result, response);
  bool accepted = result["accepted"] | false;
  String message = String((const char*)(result["message"] | (ok ? "RFID registered." : "Registration rejected.")));

  if (ok && accepted) {
    String studentName = String((const char*)(result["student_name"] | "STUDENT"));
    successSignal("RFID REGISTERED", studentName);
    registrationCommandId = 0;
    reportDeviceEvent("RFID_REGISTERED", "INFO", "A physical RFID card was registered.");
  } else {
    lcdMessage("RFID REJECTED", message);
    blinkError(2);
    registrationCommandId = 0;
    reportDeviceEvent("RFID_REGISTRATION_FAILED", "WARNING", message);
  }

  delay(700);
  showScannerState();
}

void processAttendanceTap(const String& uid) {
  JsonDocument doc;
  doc["uid"] = uid;
  doc["scan_reference"] = makeScanReference();

  String body;
  serializeJson(doc, body);

  String response;
  int code = 0;
  bool ok = postJson("/device/scans", body, response, code);

  JsonDocument result;
  DeserializationError parseError = deserializeJson(result, response);

  if (parseError) {
    lcdMessage("SERVER ERROR", "SCAN NOT SAVED");
    blinkError(2);
    reportDeviceEvent("SCAN_API_ERROR", "ERROR", "Attendance scan API failed or returned invalid JSON. HTTP code: " + String(code));
    showScannerState();
    return;
  }

  bool accepted = result["accepted"] | false;
  bool duplicate = result["duplicate"] | false;
  String message = String((const char*)(result["message"] | (ok ? "Scan processed." : "Scan rejected.")));
  String status = String((const char*)(result["status"] | ""));

  if (accepted && !duplicate) {
    String studentName = String((const char*)(result["student_name"] | "ATTENDANCE SAVED"));
    successSignal(status == "LATE" ? "LATE - SAVED" : "ATTENDANCE SAVED", studentName);
  } else if (duplicate) {
    lcdMessage("DUPLICATE SCAN", message);
    tone(BUZZER_PIN, 700, 180);
    delay(250);
    noTone(BUZZER_PIN);
  } else {
    lcdMessage("SCAN REJECTED", message);
    blinkError(2);
  }

  delay(700);
  showScannerState();
}

void handleRfidReader() {
  if (!rfid.PICC_IsNewCardPresent()) return;

  if (!rfid.PICC_ReadCardSerial()) {
    lcdMessage("RFID READ ERROR", "TRY AGAIN");
    blinkError(2);
    reportDeviceEvent("RFID_READ_FAILED", "WARNING", "RC522 detected a card but could not read its UID.");
    rfid.PICC_HaltA();
    rfid.PCD_StopCrypto1();
    delay(500);
    showScannerState();
    return;
  }

  const String uid = readCardUid();
  Serial.print("RFID UID: ");
  Serial.println(uid);
  lcdMessage("CARD DETECTED", uid);
  delay(250);

  if (WiFi.status() != WL_CONNECTED) {
    lcdMessage("NO WIFI", "SCAN NOT SAVED");
    blinkError(2);
  } else if (registrationCommandId > 0) {
    processRegistrationTap(uid);
  } else {
    // Send the UID even if there is no active session. The backend records
    // the rejected attempt and returns the reason to display on the LCD.
    processAttendanceTap(uid);
  }

  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
  delay(500);
}

// ------------------------- SETUP / LOOP -------------------------

void setup() {
  Serial.begin(115200);
  randomSeed(esp_random());

  pinMode(POWER_LED_PIN, OUTPUT);
  pinMode(ERROR_LED_PIN, OUTPUT);
  pinMode(READY_LED_PIN, OUTPUT);
  pinMode(SUCCESS_LED_PIN, OUTPUT);
  pinMode(BUZZER_PIN, OUTPUT);

  digitalWrite(POWER_LED_PIN, HIGH);   // Red LED 1: power indicator
  digitalWrite(ERROR_LED_PIN, LOW);
  digitalWrite(READY_LED_PIN, LOW);
  digitalWrite(SUCCESS_LED_PIN, LOW);
  noTone(BUZZER_PIN);

  if (USE_SERVO_GATE) {
    gateServo.setPeriodHertz(50);
    gateServo.attach(SERVO_PIN, 500, 2400);
    gateServo.write(SERVO_CLOSED);
  }

  Wire.begin(21, 22);
  lcd.init();
  lcd.backlight();
  lcdMessage("RFID ATTENDANCE", "BOOTING DEVICE...");

  SPI.begin(RFID_SCK_PIN, RFID_MISO_PIN, RFID_MOSI_PIN, RFID_SS_PIN);
  rfid.PCD_Init();
  delay(100);

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  lcdMessage("CONNECTING WIFI", "PLEASE WAIT...");

  Serial.println();
  Serial.println("RFID Attendance ESP32 starting...");
  Serial.println("RC522 initialized.");
}

void loop() {
  connectWifiNonBlocking();

  const bool connected = WiFi.status() == WL_CONNECTED;
  if (connected && !wifiWasConnected) {
    wifiWasConnected = true;
    Serial.print("Wi-Fi connected. IP: ");
    Serial.println(WiFi.localIP());
    reportDeviceEvent("WIFI_CONNECTED", "INFO", "ESP32 connected to Wi-Fi.");
    lastCommandPoll = 0;
    lastHeartbeat = 0;
  } else if (!connected && wifiWasConnected) {
    wifiWasConnected = false;
    activeSessionId = 0;
    registrationCommandId = 0;
    setReadyState(false);
    lcdMessage("WIFI DISCONNECTED", "RECONNECTING...");
  }

  if (connected) {
    if (millis() - lastHeartbeat >= HEARTBEAT_INTERVAL_MS) {
      lastHeartbeat = millis();
      sendHeartbeat();
    }

    if (millis() - lastCommandPoll >= COMMAND_POLL_INTERVAL_MS) {
      lastCommandPoll = millis();
      pollBackend();
    }

    handleRfidReader();
  } else {
    setReadyState(false);
    if (millis() - lastApiErrorNotice > 5000) {
      lastApiErrorNotice = millis();
      lcdMessage("WIFI OFFLINE", "CHECK NETWORK");
    }
  }

  delay(10);
}

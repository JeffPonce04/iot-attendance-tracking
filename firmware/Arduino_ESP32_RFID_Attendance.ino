// #include <SPI.h>
// #include <MFRC522.h>
// #include <Wire.h>
// #include <LiquidCrystal_I2C.h>

// #include <WiFi.h>
// #include <HTTPClient.h>
// #include <ArduinoJson.h>   // Install ArduinoJson v7.x from Library Manager

// // LED behavior:
// // GPIO 13 red power: always ON while the ESP32 is running this sketch.
// // GPIO 32 red error: blinks for invalid, unreadable, duplicate, or rejected scans.
// // GPIO 26 green ready: ON while Wi-Fi is connected and an attendance session is active.
// // GPIO 27 orange success: brief blink after an accepted scan.

// // ------------------------- EDIT THESE -------------------------
// const char* WIFI_SSID     = "Techno Spark 20pro 5g";
// const char* WIFI_PASSWORD = "12042004";

// // Your PC's current IPv4 (run ipconfig). Must end with /api, no trailing slash.
// const char* API_BASE_URL  = "http://10.121.221.155:8000/api";

// // The key from the Devices page (Add device / New key).
// const char* DEVICE_API_KEY = "Z8kodNLkGezKo0rNDywqm4A31mmDnzO4mMIySASDq1dJp0AwxiggemNz";

// // Must match the "Device code" you entered on the Devices page.
// const char* DEVICE_CODE      = "ESP32-ROOM101";
// const char* FIRMWARE_VERSION = "1.0.0";

// const unsigned long HEARTBEAT_MS = 10000;  // dashboard marks offline after 30 s
// const unsigned long POLL_MS      = 1000;   // session/command polling
// // --------------------------------------------------------------

// // RFID pins
// #define SS_PIN 5
// #define RST_PIN 4

// // Speaker control pin
// #define SPEAKER_PIN 25

// // LEDs (GPIO 34/35 are input-only on the ESP32, so green/orange use 26/27)
// #define LED_POWER   13   // Red LED 1: stays ON while ESP32 is powered
// #define LED_ERROR   32   // Red LED 2: blinks for invalid/rejected/error scans
// #define LED_READY   26   // Green LED: ON during an active, ready attendance session
// #define LED_SUCCESS 27   // Orange LED: brief blink after an accepted scan

// // LCD
// LiquidCrystal_I2C lcd(0x27, 16, 2);

// // RFID object
// MFRC522 rfid(SS_PIN, RST_PIN);

// // ------------------------- STATE -------------------------
// // "volatile" values are shared by the card loop (core 1) and the network task (core 0).
// String   bootId;
// uint32_t scanCounter = 0;
// volatile bool hasSession = false;
// String   sessionLabel = "";            // guarded by stateLock
// volatile bool registerMode = false;
// volatile long registerCommandId = 0;
// String   registerStudent = "";         // guarded by stateLock
// String   lastScreenKey = "";
// volatile unsigned long sessionStartMs = 0;
// volatile long graceEndMs = 0;          // millis() value when the grace period ends
// volatile bool isTimeOut = false;
// unsigned long lastClockSec = 0xFFFFFFFF;
// unsigned long lastWifiTry = 0;
// volatile bool errorLatched = false;    // red LED stays on until "Try Again" on the website
// bool readerOk = true;
// SemaphoreHandle_t stateLock;
// volatile bool pollNow = false;             // ask the network task to poll right away
// volatile bool registerBeepPending = false; // network task asks loop() to double-beep
// // ------------------------- LCD / SOUND / LED -------------------------
// void lcdShow(const String& a, const String& b) {
//   lcd.clear();
//   lcd.setCursor(0, 0); lcd.print(a.substring(0, 16));
//   lcd.setCursor(0, 1); lcd.print(b.substring(0, 16));
// }

// // Shows a name on line 1 and scrolls a long message on line 2.
// void scrollLine2(const String& line1, const String& msg) {
//   if (msg.length() <= 16) {
//     lcdShow(line1, msg);
//     delay(1800);
//     return;
//   }
//   for (unsigned int i = 0; i + 16 <= msg.length(); i++) {
//     lcdShow(line1, msg.substring(i, i + 16));
//     delay(i == 0 ? 900 : 280);
//   }
//   delay(900);
// }

// // Shows the scanned student's name. Long names scroll across LCD line 1.
// void showStudentResult(const String& studentName, const String& result) {
//   String name = studentName.length() ? studentName : String("Unknown student");
//   String line2 = result.length() ? result : String("Scan complete");

//   if (name.length() <= 16) {
//     lcdShow(name, line2);
//     delay(2000);
//     return;
//   }

//   for (unsigned int i = 0; i + 16 <= name.length(); i++) {
//     lcd.setCursor(0, 0);
//     lcd.print(name.substring(i, i + 16));
//     lcd.setCursor(0, 1);
//     lcd.print(line2.substring(0, 16));
//     delay(i == 0 ? 700 : 250);
//   }
//   delay(700);
// }

// void shortBeep() { tone(SPEAKER_PIN, 2000); delay(120); noTone(SPEAKER_PIN); }

// void successBeep() {
//   digitalWrite(LED_SUCCESS, HIGH);
//   tone(SPEAKER_PIN, 2500); delay(250); noTone(SPEAKER_PIN);
//   digitalWrite(LED_SUCCESS, LOW);
// }

// void errorBeep() {
//   for (int i = 0; i < 3; i++) {
//     digitalWrite(LED_ERROR, HIGH);
//     tone(SPEAKER_PIN, 800); delay(120); noTone(SPEAKER_PIN);
//     digitalWrite(LED_ERROR, LOW);
//     delay(80);
//   }
//   digitalWrite(LED_ERROR, errorLatched ? HIGH : LOW);
// }

// // LCD line 1 during a session:
// //   TIME IN : "GRACE 00:14:59" counting down, then "LATE +00:02:10" counting up
// //   TIME OUT: "TIME  00:05:12" running time
// String sessionLine() {
//   char buf[17];
//   if (isTimeOut) {
//     unsigned long s = (millis() - sessionStartMs) / 1000;
//     snprintf(buf, sizeof(buf), "TIME  %02lu:%02lu:%02lu", (s / 3600) % 100, (s / 60) % 60, s % 60);
//   } else {
//     long rem = (graceEndMs - (long)millis()) / 1000;
//     bool late = rem < 0;
//     unsigned long s = late ? (unsigned long)(-rem) : (unsigned long)rem;
//     snprintf(buf, sizeof(buf), late ? "LATE +%02lu:%02lu:%02lu" : "GRACE %02lu:%02lu:%02lu",
//              (s / 3600) % 100, (s / 60) % 60, s % 60);
//   }
//   return String(buf);
// }

// // ------------------------- WIFI -------------------------
// void connectWiFi() {
//   lcdShow("Connecting WiFi", WIFI_SSID);
//   WiFi.mode(WIFI_STA);
//   WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
//   unsigned long start = millis();
//   while (WiFi.status() != WL_CONNECTED && millis() - start < 20000) delay(300);
//   if (WiFi.status() == WL_CONNECTED) {
//     Serial.print("WiFi OK, IP: "); Serial.println(WiFi.localIP());
//     lcdShow("WiFi connected", WiFi.localIP().toString());
//     delay(1200);
//   } else {
//     Serial.println("WiFi failed");
//     lcdShow("WiFi failed", "Retrying...");
//   }
// }

// void ensureWiFi() {
//   if (WiFi.status() == WL_CONNECTED) return;
//   if (millis() - lastWifiTry < 10000) return;
//   lastWifiTry = millis();
//   WiFi.disconnect();
//   WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
// }

// // ------------------------- HTTP -------------------------
// // Returns HTTP status code (or -1). Parsed JSON body goes into `out`.
// int apiCall(const char* method, const String& path, const String& body, JsonDocument& out) {
//   if (WiFi.status() != WL_CONNECTED) return -1;
//   HTTPClient http;
//   http.setTimeout(5000);
//   http.begin(String(API_BASE_URL) + path);
//   http.addHeader("Accept", "application/json");
//   http.addHeader("Content-Type", "application/json");
//   // The device.auth middleware was not visible, so the key is sent in the
//   // common header forms. If you get HTTP 401, match these to your middleware.
//   http.addHeader("X-Device-Key", DEVICE_API_KEY);
//   http.addHeader("X-API-Key", DEVICE_API_KEY);
//   http.addHeader("X-Device-Code", DEVICE_CODE);
//   http.addHeader("Authorization", String("Bearer ") + DEVICE_API_KEY);

//   int code = (strcmp(method, "GET") == 0) ? http.GET() : http.POST(body);
//   if (code > 0) {
//     String payload = http.getString();
//     deserializeJson(out, payload);
//   }
//   Serial.printf("%s %s -> %d\n", method, path.c_str(), code);
//   http.end();
//   return code;
// }

// void sendHeartbeat() {
//   JsonDocument body, res;
//   body["firmware_version"] = FIRMWARE_VERSION;
//   body["ip_address"] = WiFi.localIP().toString();
//   String payload; serializeJson(body, payload);
//   apiCall("POST", "/device/heartbeat", payload, res);
// }

// void sendEvent(const char* type, const char* severity, const String& message) {
//   JsonDocument body, res;
//   body["event_type"] = type;
//   body["severity"] = severity;
//   body["message"] = message;
//   String payload; serializeJson(body, payload);
//   apiCall("POST", "/device/events", payload, res);
// }

// void setErrorLed() { digitalWrite(LED_ERROR, errorLatched ? HIGH : LOW); }

// // Tells the server about the error; the red LED stays on until it is cleared on the website.
// void raiseError(const String& reason) {
//   JsonDocument body, res;
//   body["message"] = reason;
//   String payload; serializeJson(body, payload);
//   if (apiCall("POST", "/device/error", payload, res) == 200) errorLatched = true;
//   setErrorLed();
// }

// // Turns the red LED off once "Try Again" was clicked on the website.
// void checkErrorCleared() {
//   if (!errorLatched) return;
//   JsonDocument res;
//   if (apiCall("GET", "/device/error", "", res) == 200 && !(res["pending"] | false)) {
//     errorLatched = false;
//     setErrorLed();
//   }
// }

// // ------------------------- STATE REFRESH -------------------------
// void refreshIdle() {
 
//   bool wifiOk = WiFi.status() == WL_CONNECTED;
//   bool active = wifiOk && hasSession && !registerMode;

//   // Green LED: ON when attendance OR RFID registration is ready.
//   bool ready = wifiOk && (hasSession || registerMode);
//   digitalWrite(LED_READY, ready ? HIGH : LOW);


//    xSemaphoreTake(stateLock, portMAX_DELAY);
//   String label = sessionLabel, student = registerStudent;
//   xSemaphoreGive(stateLock);

//   String key = String((int)wifiOk) + "|" +
//                String((int)registerMode) + "|" +
//                String((int)hasSession) + "|" +
//                label + "|" + student;
//   if (key != lastScreenKey) {
//     lastScreenKey = key;
//     lastClockSec = 0xFFFFFFFF;

//     if (!wifiOk)           lcdShow("WiFi lost", "Reconnecting...");
//     else if (registerMode) lcdShow("REGISTER CARD", student);
//     else if (hasSession)   lcdShow(sessionLine(), label);
//     else                   lcdShow("Scanner Inactive", "No session");
//   }

//   // Update only the clock once per second (no full-screen flicker)
//   if (active) {
//     unsigned long sec = (millis() - sessionStartMs) / 1000;
//     if (sec != lastClockSec) {
//       lastClockSec = sec;
//       lcd.setCursor(0, 0);
//       lcd.print(sessionLine());
//     }
//   }
// }

// void pollCommands() {
//   JsonDocument d;
//   int code = apiCall("GET", "/device/commands", "", d);
//   if (code != 200) return;

//   JsonObject s = d["active_session"].as<JsonObject>();
//   JsonObject c = d["command"].as<JsonObject>();

//   xSemaphoreTake(stateLock, portMAX_DELAY);
//   bool wasSession = hasSession;
//   String previousSessionLabel = sessionLabel;
//   hasSession = !s.isNull();

//   if (hasSession) {
//     bool isOut = String(s["attendance_type"] | "") == "TIME_OUT";
//     isTimeOut = isOut;
//     sessionLabel = String(isOut ? "OUT " : "IN ") + String(s["subject"] | "");
//     // Start/reset the timer when a session starts or changes.
//     if (!wasSession || sessionLabel != previousSessionLabel) {
//       sessionStartMs = millis();
//       if (s["late_in_seconds"].is<long>()) {
//         graceEndMs = (long)millis() + s["late_in_seconds"].as<long>() * 1000L;
//       } else {
//         graceEndMs = (long)millis() + (long)(s["grace_period_minutes"] | 15) * 60000L;
//       }
//     }
//   } else {
//     sessionLabel = "";
//   }

//   if (!c.isNull() && String(c["type"] | "") == "REGISTER_RFID") {
//     long newId = c["id"] | 0;
//     if (!registerMode || newId != registerCommandId) registerBeepPending = true;
//     registerMode = true;
//     registerCommandId = newId;
//     registerStudent = String(c["student_name"] | "Student");
//   } else {
//     registerMode = false;
//     registerCommandId = 0;
//     registerStudent = "";
//   }
//   xSemaphoreGive(stateLock);
// }



// // ------------------------- CARD HANDLING -------------------------
// unsigned long lastReaderCheck = 0;
// String lastUid = "";
// unsigned long lastUidAt = 0;

// // Returns true if the RC522 answers; re-initialises it if it stopped responding.
// bool checkReader(bool announce) {
//   byte v = rfid.PCD_ReadRegister(MFRC522::VersionReg);
//   bool ok = !(v == 0x00 || v == 0xFF);
//   if (announce) {
//     Serial.printf("RC522 version: 0x%02X %s\n", v, ok ? "(OK)" : "(NOT DETECTED - check wiring / 3.3V)");
//   }
//   if (!ok) {
//     Serial.println("RC522 not responding, re-initialising...");
//     rfid.PCD_Init();
//     rfid.PCD_SetAntennaGain(rfid.RxGain_max);
//     if (announce) { lcdShow("RFID reader", "not detected!"); errorBeep(); delay(2000); }
//   }
//   return ok;
// }

// // Detects a new card, and also one that is already resting on the reader.
// bool cardPresent() {
//   if (rfid.PICC_IsNewCardPresent()) return true;
//   byte atqa[2];
//   byte size = sizeof(atqa);
//   return rfid.PICC_WakeupA(atqa, &size) == MFRC522::STATUS_OK;
// }

// String readUid() {
//   String uid = "";
//   for (byte i = 0; i < rfid.uid.size; i++) {
//     if (rfid.uid.uidByte[i] < 0x10) uid += "0";
//     uid += String(rfid.uid.uidByte[i], HEX);
//   }
//   uid.toUpperCase();
//   return uid;   // e.g. "A1B2C3D4" (the server strips non-hex characters anyway)
// }

// void handleScan(const String& uid) {
//   lcdShow("Sending...", uid);
//   String ref = "ESP-" + bootId + "-" + String(++scanCounter);

//   JsonDocument body, r;
//   body["uid"] = uid;
//   body["scan_reference"] = ref;
//   String payload; serializeJson(body, payload);

//   int code = apiCall("POST", "/device/scans", payload, r);
//   // Only a dead connection or a 5xx is a real server error.
//   // 4xx (422/409...) carries the actual reason in "message", so use it.
//   if (code <= 0 || code >= 500) {
//     errorBeep();
//     // Server reachable but crashed (e.g. unregistered card not handled): still report it.
//     if (code >= 500 && hasSession) raiseError("Scan failed on server (HTTP " + String(code) + ") for card " + uid);
//     scrollLine2("Server error", code < 0 ? String("No connection") : String(code));
//     setErrorLed();
//     return;
//   }

//   bool accepted  = r["accepted"] | false;
//   bool duplicate = r["duplicate"] | false;
//   String status  = r["status"] | "";
//   String msg     = r["message"] | "";
//   Serial.println(msg);

//   String studentName = r["student_name"] | "";

//   if (accepted) {
//     // Orange LED blinks briefly only for an accepted scan.
//     successBeep();
//     showStudentResult(studentName.length() ? studentName : String("Student"),
//                       status.length() ? status : String("ACCEPTED"));
//   } else if (duplicate) {
//     // Red error LED blinks for duplicate/rejected scans.
//     errorBeep();
//     showStudentResult(studentName.length() ? studentName : String("Already scanned"),
//                       msg.length() ? msg : String("Duplicate"));
//   } else {
//     // Unknown card = no student name came back, and the server said 404 or used "not registered" wording.
//     String lower = msg; lower.toLowerCase();
//     bool unknownCard = studentName.length() == 0 &&
//       (code == 404 || lower.indexOf("unregistered") >= 0 || lower.indexOf("not registered") >= 0 ||
//        lower.indexOf("unknown") >= 0 || lower.indexOf("no student") >= 0 ||
//        lower.indexOf("not found") >= 0 || lower.indexOf("no active card") >= 0);

//     if (unknownCard) {
//       // Not registered: reject the scan. Fixed wording so the website shows the Register RFID modal.
//       if (hasSession) raiseError("Unregistered RFID card " + uid);
//       errorBeep();
//       scrollLine2("Not registered", uid);
//     } else {
//       if (hasSession) raiseError(msg.length() ? msg + " (UID " + uid + ")" : "Scan rejected for card " + uid);
//       errorBeep();
//       showStudentResult(studentName.length() ? studentName : String("Rejected"),
//                         msg.length() ? msg : String("Scan rejected"));
//     }
//   }
//   setErrorLed();
// }

// void handleRegistration(const String& uid) {
//   lcdShow("Registering...", uid);
//   JsonDocument body, r;
//   body["command_id"] = (long)registerCommandId;  body["uid"] = uid;
//   String payload; serializeJson(body, payload);

//   int code = apiCall("POST", "/device/rfid-registration", payload, r);
//   bool accepted = r["accepted"] | false;
//   String msg = r["message"] | "No response";

//   if (code == 200 && accepted) {
//     successBeep();
//     lcdShow("Card Registered", String(r["student_name"] | ""));
//     delay(2500);
//     registerMode = false;
//     registerCommandId = 0;
//   } else {
//     errorBeep();
//     scrollLine2("Register failed", msg);
//   }
// }

// // ------------------------- NETWORK TASK (core 0) -------------------------
// // Heartbeat, session polling and error checks run here, so slow HTTP never blocks
// // the card reader or the LCD countdown in loop() (core 1).
// void networkTask(void*) {
//   unsigned long lastPollT = 0, lastBeatT = 0, lastErrT = 0;
//   for (;;) {
//     ensureWiFi();
//     if (WiFi.status() == WL_CONNECTED) {
//       unsigned long now = millis();
//       if (now - lastBeatT >= HEARTBEAT_MS) { lastBeatT = now; sendHeartbeat(); }
//       if (pollNow || millis() - lastPollT >= POLL_MS) { pollNow = false; lastPollT = millis(); pollCommands(); }
//       if (errorLatched && millis() - lastErrT >= 1500) { lastErrT = millis(); checkErrorCleared(); }
//     }
//     vTaskDelay(pdMS_TO_TICKS(50));
//   }
// }

// // ------------------------- SETUP -------------------------
// void setup() {
//   Serial.begin(115200);

//   // Speaker setup
//   pinMode(SPEAKER_PIN, OUTPUT);
//   digitalWrite(SPEAKER_PIN, LOW);

//   // LED setup
//   pinMode(LED_POWER, OUTPUT);
//   pinMode(LED_ERROR, OUTPUT);
//   pinMode(LED_READY, OUTPUT);
//   pinMode(LED_SUCCESS, OUTPUT);
//   digitalWrite(LED_POWER, HIGH);   // stays on while powered
//   digitalWrite(LED_ERROR, LOW);
//   digitalWrite(LED_READY, LOW);
//   digitalWrite(LED_SUCCESS, LOW);

//   // LCD setup
//   Wire.begin(21, 22);
//   lcd.init();
//   lcd.backlight();
//   lcdShow("RFID SYSTEM", "Initializing...");

//   // RFID setup
//   SPI.begin(18, 19, 23, 5);
//   rfid.PCD_Init();
//   rfid.PCD_SetAntennaGain(rfid.RxGain_max);   // more reliable reads
//   checkReader(true);
//   delay(2000);
//   Serial.println("RFID SYSTEM READY!");

//   stateLock = xSemaphoreCreateMutex();
//   bootId = String((uint32_t)esp_random(), HEX);   // keeps scan_reference unique after reboots
//   connectWiFi();
//   if (WiFi.status() == WL_CONNECTED) {
//     sendHeartbeat();
//     sendEvent("BOOT", "INFO", String("Device started, firmware ") + FIRMWARE_VERSION);
//     pollCommands();
//   }
//   lastScreenKey = "";
//   refreshIdle();
//   xTaskCreatePinnedToCore(networkTask, "net", 12288, nullptr, 1, nullptr, 0);
// }

// // ------------------------- LOOP -------------------------
// void loop() {
//   if (registerBeepPending) {             // double beep = ready to register
//     registerBeepPending = false;
//     shortBeep(); delay(80); shortBeep();
//   }

//   // Read the card FIRST so a tap is not missed while HTTP calls are running.
//   if (cardPresent() && rfid.PICC_ReadCardSerial()) {
//     if (rfid.uid.size >= 4) {
//       String uid = readUid();
//       rfid.PICC_HaltA();
//       rfid.PCD_StopCrypto1();

//       // Ignore the same card while it stays on the reader.
//       bool repeat = (uid == lastUid && millis() - lastUidAt < 1500);      lastUid = uid;
//       lastUidAt = millis();

//       if (!repeat) {
//         Serial.println("Card UID: " + uid);
//         shortBeep();
//         if (registerMode) handleRegistration(uid);
//         else              handleScan(uid);
//         lastUidAt = millis();
//         lastScreenKey = "";   // force idle screen redraw
//              pollNow = true;       // network task re-checks session/command right away
//       }
//     } else {
//       // Unreadable / unsupported card: flag it with the error LED
//       rfid.PICC_HaltA();
//       rfid.PCD_StopCrypto1();
//       lastUidAt = millis();   // don't re-fire while this card stays on the reader
//          if (hasSession && !registerMode) raiseError("RFID card could not be read. Tap the card again.");
//       errorBeep();
//       lcdShow("Invalid card", "Try again");
//       delay(1200);
//       setErrorLed();
//       lastScreenKey = "";
//     }
//   }

//   unsigned long now = millis();
//   if (now - lastReaderCheck >= 5000) {
//     lastReaderCheck = now;
//     bool ok = checkReader(false);
//     if (!ok && readerOk && hasSession) raiseError("RFID reader not responding. Check RC522 wiring / 3.3V.");
//     readerOk = ok;
//   }

//   refreshIdle();
// }
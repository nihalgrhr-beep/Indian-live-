# StarLive — असली Android APK बनाने की 100% फ्री गाइड

इस क्लाउड वेब एन्वायरनमेंट में Android SDK / Java / Gradle नहीं होता, इसलिए सीधी `.apk` फाइल यहाँ कंपाइल नहीं होती।
लेकिन आपके प्रोजेक्ट में **दोनों असली और फ्री APK बिल्ड सेटअप** पहले से तैयार हैं—इनसे **बिना एक भी फीचर हटाए** (Home Page, Live Video, Voice Room, PK Battle, Gifts, Coins, Wallet, Security, Profile, Host Monitoring, Admin Panel, Firebase, WebSocket) असली `.apk` बन जाती है।

---

## तरीका 1: सबसे आसान — PWABuilder.com (2 मिनट, बिना कोडिंग)
1. सबसे पहले AI Studio में **Publish** बटन दबाकर ऐप को पब्लिक `https://` लिंक पर लाइव करें।
2. [https://www.pwabuilder.com](https://www.pwabuilder.com) खोलें।
3. अपना **Published `https://` लिंक** पेस्ट करें और **Start** दबाएँ।
4. **Package for stores → Android → Download Package** चुनें (यह फ्री में साइन की गई `.apk` और `.aab` देता है, Play Store पर डालना ज़रूरी नहीं)।
5. डाउनलोड हुई `.apk` को अपने Android मोबाइल में भेजकर इंस्टॉल करें (*Install unknown apps* अनुमति दें)।
6. अगर सभी यूज़र्स को सीधा **Download APK** बटन देना है: उस `.apk` को Google Drive / GitHub Releases / अपने सर्वर पर अपलोड करके उसका सीधा `https://` लिंक **StarLive Admin Panel → System → Android APK Download URL** में सेव कर दें।

---

## तरीका 2: GitHub Actions से सीधी `.apk` बिल्ड (100% फ्री, Capacitor)
1. AI Studio में **Publish** करके अपना लाइव `https://` लिंक नोट करें।
2. **GitHub** बटन से इस प्रोजेक्ट को अपने GitHub अकाउंट में भेजें।
3. GitHub में **Actions** टैब खोलें → **Build StarLive Android APK** चुनें → **Run workflow** दबाएँ।
4. `live_server_url` में अपना **Published `https://` लिंक** डालें (ताकि लाइव चैट WebSocket, AI मॉडरेशन, और OTP सर्वर पूरा काम करे)।
5. `build_type`:
   - **`debug`**: बिना किसी keystore के तुरंत इंस्टॉल होने वाली `.apk` बनाता है (`StarLive-android-debug-apk`)।
   - **`release`**: साइन की गई Release `.apk` बनाने के लिए GitHub Repo → Settings → Secrets में ये 4 secrets जोड़ें:
     - `ANDROID_KEYSTORE_BASE64`
     - `ANDROID_KEYSTORE_PASSWORD`
     - `ANDROID_KEY_ALIAS`
     - `ANDROID_KEY_PASSWORD`
6. 3–5 मिनट में **Artifacts** सेक्शन से तैयार `.apk` डाउनलोड करें और मोबाइल में इंस्टॉल करें।

---

## मोबाइल में टेस्टिंग चेकलिस्ट
- Camera & Microphone अनुमति (Live Video & Voice Room के लिए)
- Home Page, 4 Themes (`Royal Purple`, `Premium Black`, `Neon Pink`, `Galaxy Blue`), और 5-आइटम बॉटम बार
- Google Login व Mobile OTP वेरिफिकेशन (`1 Number = 1 ID`)
- Wallet, Gift Animation, Profile Security, और Owner Admin Panel (`nihalgrhr@gmail.com`)

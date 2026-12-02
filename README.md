# AR Stream Player v1.3 — التطبيق الكامل + لوحة التحكم واستخراج الأكواد

حزمة متكاملة جاهزة للتشغيل تضم:
1. **تطبيق المشغل (Android APK & Android TV):** React + Vite + Tailwind + Capacitor مع الدخول بكود التفعيل، Xtream Codes، M3U، دليل البرامج EPG، تعدد الشاشات، صورة داخل صورة PiP، قفل الأطفال، والتنبيهات/التحديث الإجباري عن بُعد.
2. **لوحة التحكم الحقيقية (`admin-panel/`):** مبنية بـ PHP + SQLite (بدون إعداد قواعد بيانات معقدة) لاستخراج أكواد التفعيل، ربط السيرفرات بشكل مخفي، إدارة اليوزرات والأجهزة، والتحكم عن بُعد في التطبيق.

---

## الخطوة 1: تشغيل لوحة التحكم واستخراج الأكواد (`admin-panel/`)
1. ارفع مجلد `admin-panel` بالكامل إلى أي استضافة تدعم PHP (مثل cPanel أو Hostinger أو VPS) داخل `public_html/admin-panel`.
2. افتح الرابط في المتصفح:
   `https://yourdomain.com/admin-panel/`
3. سجّل الدخول بالبيانات الافتراضية ثم غيّرها فوراً من تبويب **التطبيق والإعدادات**:
   - **اسم المستخدم:** `admin`
   - **كلمة المرور:** `admin123`
4. أضف سيرفرك من تبويب **السيرفرات**، ثم استخرج أول كود تفعيل من تبويب **الأكواد**.
5. انسخ رابط الـ API الظاهر أعلى اللوحة:
   `https://yourdomain.com/admin-panel/api.php`

---

## الخطوة 2: ربط التطبيق بلوحة التحكم
قبل بناء الـ APK، افتح الملف `src/config/panelConfig.js` وضع رابط الـ API الخاص بك:
```js
export const APP_VERSION = '1.3.0';
export const DEFAULT_PANEL_API_URL = 'https://yourdomain.com/admin-panel/api.php';
```
*(يمكنك أيضاً إدخال رابط الـ API مباشرةً من شاشة تسجيل الدخول داخل التطبيق للتجربة السريعة.)*

---

## الخطوة 3: استخراج ملف الـ APK النهائي الموقّع (GitHub Actions — بدون تثبيت برامج)
1. أنشئ مستودعاً جديداً على GitHub (يفضل Private) وارفع جميع الملفات داخل مجلد `ar-stream-player` شاملاً مجلد `.github` المخفي.
2. افتح تبويب **Actions** ← اختار **Build Signed Final Release APK & AAB** ← اضغط **Run workflow**.
3. بعد 3 إلى 4 دقائق، حمّل `AR-Stream-Player-Final-Signed-APK` من قسم **Artifacts** أسفل صفحة البناء، وفك ضغطه لتحصل على `AR-Stream-Player-v1.3-Release-Signed.apk`.

### أو البناء محلياً على ويندوز:
تأكد من تثبيت Node.js 20 وJava JDK 17 وAndroid SDK ثم اضغط مرتين على `build-final-apk.bat`.

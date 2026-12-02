# AR TV Player — Privacy Policy / سياسة الخصوصية

- **Published URL:** `[[PRIVACY_POLICY_URL]]`
- **Legal Operator:** `[[LEGAL_IDENTITY]]`
- **Support & Privacy Contact:** `[[TODO: SUPPORT_EMAIL]]`

---

## English

### 1. Device Identifier & How It Is Generated
To associate a paid subscription with your Smart TV or Android device, AR TV Player reads or generates a local Device Identifier (a locally administered random MAC format stored in device storage) and computes a SHA-256 hash (`uid`) for payment processing. Upon your consent, our server issues a unique random per-device token (`X-Device-Token`).

### 2. Data Sent to Our Server & Why
Only after you explicitly select **Accept** on the first-launch Privacy Consent screen does AR TV Player transmit the following data over HTTPS to our licensing server (`admin-panel/api.php`):
- **Device Identifier (`mac` and hashed `uid`) & per-device `X-Device-Token`:** to authenticate requests without any shared secret in the app.
- **Subscription Status & Purchase Confirmation Data:** Paymentwall transaction references (`ref`, `goodsid`) or redeemed activation codes to verify your paid Annual ($4 USD) or Lifetime ($7 USD) entitlement.
- **App Platform & Version:** to serve compatible configuration.

AR TV Player is strictly a media player. We do **not** collect your viewing history or store your IPTV server passwords on our server or in plaintext in local device storage.

### 3. Data Retention
Device entitlement and purchase records are retained for the duration of your active paid subscription and for up to 12 months afterward for accounting, refund handling, and customer support.

### 4. Consent Withdrawal & Local Player Mode
You may decline consent on first launch to use the app in Local Player Mode without server sync, or withdraw consent at any time inside **Settings → Legal & Privacy**.

### 5. Contact & Data Deletion
To request deletion of your device identifier and entitlement records, email `[[TODO: SUPPORT_EMAIL]]` with your Device ID.

---

## العربية

### 1. معرّف الجهاز وكيفية توليده
لربط اشتراكك المدفوع بجهازك (التلفزيون الذكي أو الأندرويد)، يقرأ التطبيق أو يولّد معرّف جهاز محلياً (بصيغة MAC عشوائية محلية)، ويحسب له قيمة مُشفّرة بالـ SHA-256 (`uid`) لاستخدامها عند الدفع. بعد موافقتك، يصدر الخادم رمزاً عشوائياً خاصاً بجهازك (`X-Device-Token`).

### 2. البيانات المُرسلة إلى البانل وسببها
لا يُرسل التطبيق أي بيانات قبل ضغطك على **موافق** في شاشة الموافقة الأولى. بعد الموافقة، تُرسل البيانات التالية عبر HTTPS فقط إلى خادم الترخيص (`admin-panel/api.php`):
- **معرّف الجهاز (`mac` و`uid`) ورمز الجهاز (`X-Device-Token`):** للتحقق من الطلبات بدون تضمين أي سر مشترك في التطبيق.
- **حالة الاشتراك وبيانات الشراء:** مراجع الدفع من Paymentwall أو أكواد التفعيل للتحقق من اشتراكك المدفوع (4 دولار سنوياً أو 7 دولار مدى الحياة).
- **نوع المنصة وإصدار التطبيق:** لتقديم الإعدادات المتوافقة.

التطبيق مشغّل وسائط فقط؛ لا نجمع سجل مشاهدتك ولا نخزّن كلمات مرور سيرفرات الـ IPTV على خادمنا أو كنص صريح على جهازك.

### 3. مدة الاحتفاظ بالبيانات
نحتفظ بسجلات الترخيص والشراء طوال مدة الاشتراك الفعّال وحتى 12 شهراً بعد انتهائه لأغراض المحاسبة والدعم ومعالجة طلبات الاسترجاع.

### 4. سحب الموافقة والوضع المحلي
يمكنك اختيار **مش موافق** عند أول تشغيل لاستخدام التطبيق كمشغّل محلي بدون مزامنة، كما يمكنك سحب الموافقة في أي وقت من **الإعدادات ← إخلاء المسؤولية وسياسة الخصوصية**.

### 5. التواصل وحذف البيانات
لطلب حذف معرّف جهازك وسجلات اشتراكك، تواصل عبر `[[TODO: SUPPORT_EMAIL]]` مع إرفاق معرّف الجهاز.

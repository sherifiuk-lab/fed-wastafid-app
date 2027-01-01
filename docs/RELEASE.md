# دليل النشر (المرحلة 7)

الخطوات دي بتتعمل **مرة واحدة** من صاحب المشروع، بالترتيب. ولا خطوة فيهم محتاجة مفتاح
`service_role` ولا باسورد قاعدة البيانات يتكتب في الكود أو يتبعت لحد.

| | |
|---|---|
| الموقع الجديد | `https://rontab.com/` (Cloudflare Pages) |
| قاعدة البيانات | **الإنتاج** (`slwjmnnbummyzrogsskq`). التجارب في مشروع منفصل، والتفاصيل في `docs/DATABASES.md` |
| App ID | `com.fedwastafid.app` |

---

## 1. تطبيق الـ migrations على fed-dev

ملفات `supabase/migrations/` لازم تتطبق **بالترتيب**:

1. `20261130000000_baseline.sql`
2. `20261201000000_draws_cron_realtime.sql`
3. `20261202000000_user_notifications.sql`
4. `20261203000000_community_stats.sql` (أرقام المجتمع في الرئيسية)
5. `20261204000000_draw_countdown.sql` (مدة العد التنازلي لكل جايزة)
6. `20261205000000_advertisers.sql` (المعلنين وصناع الجوايز، الزوار والمشاهدات اللحظية)
7. `20261206000000_engagement.sql` (السلسلة اليومية، الأبطال، صفحة المعلن والمتابعة، الكوبونات، كشف التلاعب)
8. `20261207000000_media_r2.sql` (رفع صور وفيديوهات الإعلانات على Cloudflare R2)
9. `20261208000000_ad_video_links.sql` (المعلنين يقدروا يحطوا روابط فيديو فيسبوك وتيك توك وإنستجرام)
10. `20261209000000_account_deletion.sql` (العضو يحذف حسابه بنفسه، شرط Google Play)
11. `20261210000000_more_push.sql` (إشعارات أكتر على الموبايل: النقاط وإعلان جديد لكل الأعضاء)
12. `20261211000000_lighter_traffic.sql` (طلبات أخف: الإعلانات من غير صور مكررة، أونلاين كل دقيقة، إشعار الإعلان الجديد على دقيقتين)
13. `20261212000000_welcome_and_waves.sql` (١٠٠ نقطة للتسجيل الأول، إشعار الإعلان الجديد على موجات، ورقم الإشعارات على الأيقونة)
14. `20261213000000_admin_tools.sql` (الإدارة: إضافة وخصم نقاط لعضو، وإشعار لكل الأعضاء)
15. `20261214000000_categories_and_requests.sql` (فئات الإعلانات والمحافظة، طلبات «انشر إعلانك معانا»، صلاحية الكوبونات و«تم التسليم»)
16. `20261215000000_coupon_rounds_and_ad_links.sql` (جولات الكوبون و«حذف» الآمن، ربط الجايزة/الكوبون بإعلان، `ads_feed_v4`)
17. `20261216000000_coupons_plus_profile_links.sql` (كوبون لمحافظة، حد يومي، تقييم وتقارير، تعديل البروفايل والروابط، إشعار معلن)
18. `20261217000000_delegates_shares_participants.sql` (صلاحيات تسليم الكوبونات للمساعدين، نقاط المشاركة مرة واحدة، قايمة المشتركين في السحب)
19. `20261218000000_ads_cards.sql` (الجايزة والكوبون المربوطين بكل إعلان في «إعلاناتي» وصفحة المعلن)
20. `20261219000000_my_follower_count.sql` (عدد المتابعين للمعلن في «إعلاناتي»، رقم بس من غير أسماء)
21. `20261220000000_contact_points_cap.sql` (سقف يومي واحد للنقاط: الأرقام الجديدة بتتضاف دايماً لكن نقاطها بتقف عند الحد، ويشمل الفتحات والتسجيلات والمشاركات)
22. `20261221000000_admin_advertisers.sql` (قايمة المعلنين في الإدارة بأرقامهم: إعلانات، مشاهدات، متابعين، كوبونات، جوايز)
23. `20261222000000_member_area.sql` (خانة «المركز/المدينة/الحي» الاختيارية في نافذة «كمّل بياناتك» عند الانضمام لسحب؛ بتتخزن بس ومفيش حاجة بتستخدمها)

**الطريقة المعتمدة (من غير أي أدوات):** افتح مشروع fed-dev في لوحة Supabase ← SQL Editor،
والصق كل ملف لوحده وشغّله بالترتيب. كل الملفات بتتعاد من غير مشاكل لو اتشغلت مرتين.
**دي الطريقة اللي اتطبقت بيها الملفات العشرة اللي فوق، ومفيش حاجة تانية مطلوبة.**

<details>
<summary>اختياري: الـ CLI بدل اللصق (للملفات الجديدة بعد كده بس)</summary>

مش محتاجه. لو حبيت تستخدمه، شغّله من **فولدر المشروع** على جهازك. وبما إن الملفات اللي فوق اتطبقت
بالـ SQL Editor، لازم تقوله إنها متطبقة الأول، وإلا هيحاول يشغّلها من البداية:

```bash
npx supabase login
npx supabase link --project-ref slwjmnnbummyzrogsskq
npx supabase migration repair --status applied 20261130000000 20261201000000 20261202000000 20261203000000 20261204000000 20261205000000 20261206000000 20261207000000 20261208000000 20261209000000 20261210000000 20261211000000 20261212000000 20261213000000
npx supabase db push --linked
```

(الـ CLI ممكن يطلب باسورد قاعدة البيانات على جهازك بس. ماتبعتهوش لحد.)

</details>

بعدها من لوحة Supabase:

- Database ← Extensions: اتأكد إن `pg_cron` و`pg_net` شغالين. لو `pg_cron` ماكانش شغال وقت
  الـ migration، فعّله وشغّل ملف 2 و3 تاني (السحب كل دقيقة والإشعارات معتمدين عليه).
- Advisors ← Security: المفروض مايطلعش أي تحذير عن RLS.

## 2. حساب الإدارة

1. Authentication ← Users ← Add user (إيميل وباسورد).
2. SQL Editor:

```sql
insert into public.admins (user_id)
select id from auth.users where email = '<الإيميل>'
on conflict do nothing;
```

3. افتح `https://rontab.com/?admin=1` وادخل.
4. من الإدارة ← الإعدادات: حط `public_url` = `https://rontab.com/` ورقم واتساب الإدارة.

## 3. نشر الويب على Cloudflare Pages (rontab.com)

التطبيق متنشر على **https://rontab.com/** من Cloudflare Pages، وبيتبني لوحده من فرع `main`.

**الإعداد (مرة واحدة):**

1. لوحة Cloudflare ← **Workers & Pages** ← **Create** ← **Pages** ← **Connect to Git** ← GitHub ←
   اختار `sherifiuk-lab/fed-wastafid-app`.
2. **Production branch:** `main` • **Framework preset:** None • **Build command:** `npm run build` •
   **Build output directory:** `dist` • **Environment variables:** `NODE_VERSION` = `24`.
3. **Save and Deploy**، وجرّب الرابط `….pages.dev`.
4. **Custom domains** ← ضيف `rontab.com` (ووافق على استبدال سجلات DNS القديمة)، وبعدين `www.rontab.com`.
5. **Rules ← Redirect Rules ← Redirect from WWW to root** (`https://www.*` ← `https://${1}`، 301،
   مع **Preserve query string**)، علشان يبقى للأعضاء عنوان واحد وجلسة واحدة.
6. من الإدارة ← الإعدادات: `public_url` = `https://rontab.com/`.

**صور وفيديوهات الإعلانات على R2 (تحميل مجاني مهما زاد المشاهدين):**

اعمل الخطوات دي **قبل** دمج أي نسخة فيها `wrangler.toml`، لأن النشر بيفشل لو الـ bucket مش موجود:

1. **R2 Object Storage** ← فعّل الخدمة (Cloudflare بيطلب كارت، ومفيش دفع تحت 10 جيجا).
2. **Create bucket** باسم `fed-wastafid-media` بالظبط (Location: Automatic).
3. افتح الـ bucket ← **Settings** ← **Custom Domains** ← **Connect Domain** ← `media.rontab.com`.
4. طبّق migration رقم 8 على fed-dev.

إعدادات الرفع موجودة في `wrangler.toml`: اسم الـ bucket، ورابط Supabase، والمفتاح العام، وعنوان
`media.rontab.com`. ودالة الرفع موجودة في `functions/api/media/upload.ts`. الدالة بتسأل
قاعدة البيانات (`claim_media_upload`) عن تذكرة الرفع قبل ما تحفظ أي ملف، ومن غير أي مفتاح سري.
لو `VITE_MEDIA_UPLOAD_URL` فاضي في `.env.production`، الرفع بيرجع لـ Supabase Storage زي الأول.
والإعلانات القديمة تفضل شغالة من مكانها.

**البث المباشر (Cloudflare Realtime):** مقفول لحد ما الخطوات دي تتعمل. المفتاح السري مابيتكتبش في
الكود ولا في أي محادثة، مكانه Cloudflare بس:

1. **Realtime ← Serverless SFU ← Create** باسم `fed-wastafid-live`، وانسخ **App ID** و**App Secret**
   (السر ممكن مايظهرش تاني).
2. **Workers & Pages ← fed-wastafid-app ← Settings ← Variables and Secrets ← Production ← Add**، والنوع
   **Secret** للاتنين: `LIVE_APP_ID` و`LIVE_APP_SECRET`.
3. اعمل نشر جديد (**Deployments ← Retry deployment**)، لأن المفاتيح بتوصل مع النشر.
4. الإدارة ← الخواطر ← «🔴 البث المباشر»: رسالة «ناقص مفتاح» بتختفي. جرّب بث وإنت داخل بحساب
   الإدارة وحساب عضو مع بعض، وبعدها شغّله للمعلنين.

«احفظ البث» عند صاحب البث بيسجّل من موبايله وينزّل مقطع في خواطر كل 40 ميجا (حوالي 5 دقايق)، يعني
ساعة بث ≈ 450 ميجا في R2. المقطع وصورته بيتحسبوا من حد الرفع اليومي للعضو (30 ملف).

**الجوايز في البث:** صاحب البث يثبّت جايزة من جوايزه (🎁) والمشاهدين ينضموا وهم بيتفرجوا. «اعرض السحب»
في أي وقت: العجلة تاخد الشاشة وتتملي مع كل انضمام، وصورته تصغر. «اسحب دلوقتي» للإدارة في أي وقت، وللمعلن
بعد ما العدد يكتمل. السحب نفسه زي ما هو.

**كاميرا فوق الشاشة:** صورة صاحب البث دايرة أو مربع جوه الفيديو نفسه، يسحبها ويكبّرها وهو على الهوا.

**بث الشاشة:** صاحب البث يختار «الكاميرا» أو «شاشة الجهاز» قبل البث أو وهو شغال. من متصفح الكمبيوتر
بيشتغل على طول. من أندرويد محتاج نسخة تطبيق جديدة (Actions ← Android release) فيها `ScreenService`،
والنسخ الأقدم بيظهر لها «حدّث التطبيق». صوت الألعاب من أندرويد 10 وطالع، والتطبيق نفسه ممكن يمنعه
(المكالمات مثلاً). الآيفون لسه لأ. السؤال بتاع أندرويد بيظهر كل مرة، وده من النظام.

**الكلام مع صاحب البث:** لحد 2 بالصوت بس (`live_speakers` من نفس الصفحة، «مقفول» بيقفلها). **نقاط
البث:** «مصادر النقاط» ← «التفاعل في البث المباشر» و«حضور البث المباشر»، ومعاهم كام نقرة وكام دقيقة
بمرة نقاط والحد اليومي. النقاط دي بتتحول لفلوس.

الحدود في نفس الصفحة (مدة البث وعدد المشاهدين)، و`live_month_minutes` في الإعدادات بيوقّف البث قبل
ما يعدّي الـ 1000 جيجا المجانية. البث من جوه تطبيق أندرويد محتاج نسخة فيها إذن الميكروفون
(`RECORD_AUDIO`)، ومعاها تحديث نموذج أمان البيانات على جوجل بلاي.

**العنوان القديم:** `.github/workflows/pages.yml` بينشر على `sherifiuk-lab.github.io/fed-wastafid-app/`
صفحة تحويل لـ rontab.com، بتنقل بارامترات الرابط وجلسة العضو (`deploy/github-pages-redirect/`).

**فتح الروابط في تطبيق أندرويد:** `/.well-known/assetlinks.json` على rontab.com فيه بصمة مفتاح النسخ
التجريبية (`android/app/debug.keystore`، مفتاح علني مش سري). بصمة مفتاح الإصدار بتتضاف في نفس الملف
(قسم 5).

## 4. تحويل الموقع القديم

بعد ما تتأكد إن الجديد شغال: انسخ `deploy/legacy-redirect/index.html` و`sw.js` لريبو
`sherifiuk-lab/Fed-what-sapp-` مكان الملفات القديمة. التفاصيل في
`deploy/legacy-redirect/README.md`. الروابط القديمة بكل بارامتراتها هتفتح الجديد، والعضو
هيفضل داخل بحسابه لأن الموقعين على نفس الدومين.

> **اتحدّث 2026-12-10:** المشروع القديم اتشال، والقاعدة الحالية هي الإنتاج (`docs/DATABASES.md`). الملاحظة دي للتاريخ بس.
>
> **مهم:** الحسابات القديمة موجودة في قاعدة الإنتاج مش fed-dev. طول ما الجديد شغال على
> fed-dev، الأعضاء القدام مش هيلاقوا حساباتهم فيه. يعني التحويل ده يتعمل **بعد** نقل الجديد
> للإنتاج (قسم 8)، أو لو قررت إن الموقع القديم يتقفل للتجربة بس.

## 5. أندرويد

- كل push بيبني **APK تجريبي** (debug) على CI: Actions ← آخر تشغيل لـ CI ← Artifacts ←
  `fed-wastafid-debug-apk`. ده للتجربة بس، وموقّع بمفتاح علني.
- CI كمان بيبني نسخة release بمفتاح مؤقت، عشان يتأكد إن نسخة الإصدار بتتبني من غير مشاكل.

### مفتاح التوقيع (مرة واحدة بس)

المفتاح ده هو «إثبات» إن أي تحديث جاي منك. **لو ضاع، مش هتقدر تحدّث التطبيق تاني أبداً**، لا على
الموقع ولا على Google Play. اعمله مرة واحدة واحفظه في مكانين آمنين.

1. نزّل Java على الكمبيوتر: [Temurin JDK 21](https://adoptium.net/temurin/releases/?version=21)
   (Windows، ملف `.msi`) وثبّته بالإعدادات العادية.
2. افتح **PowerShell** واعمل المفتاح (هيسألك على باسورد مرتين، وعلى اسمك وبلدك):
   ```powershell
   keytool -genkeypair -v -keystore fed-wastafid-release.jks -alias fedwastafid -keyalg RSA -keysize 2048 -validity 10000
   ```
3. حوّل الملف لنص عشان GitHub (بيتنسخ على طول في الحافظة):
   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("fed-wastafid-release.jks")) | Set-Clipboard
   ```
4. في GitHub: الريبو ← **Settings ← Secrets and variables ← Actions ← New repository secret**، وضيف
   أربع secrets:
   | الاسم | القيمة |
   | --- | --- |
   | `ANDROID_KEYSTORE_BASE64` | النص اللي اتنسخ في خطوة 3 (الصقه) |
   | `ANDROID_KEYSTORE_PASSWORD` | الباسورد اللي كتبته |
   | `ANDROID_KEY_ALIAS` | `fedwastafid` |
   | `ANDROID_KEY_PASSWORD` | نفس الباسورد |
5. **احفظ** ملف `fed-wastafid-release.jks` والباسورد في مكانين آمنين (مثلاً Google Drive + فلاشة).
   متبعتهمش في أي شات، ومتحطهمش في الريبو.

### نسخة جديدة من التطبيق

Actions ← **Android release** ← **Run workflow** (اكتب اللي اتغيّر لو حابب) ← Run.

عايز تجرّب قبل ما توصل للأعضاء؟ شيل علامة **Publish**: هيطلع APK موقّع بمفتاحك في Artifacts من غير نشر.
بعد حوالي 10 دقايق:

- **APK للموقع:** بيتنشر لوحده، ورابط التحميل الثابت `https://rontab.com/app.apk` بيجيب أحدث نسخة.
  بعد كل إصدار حدّث `functions/api/app/knownRelease.ts` (الرقم والحجم والملاحظات) وانشر الموقع: ده الرد اللي بيظهر للناس لما GitHub يرفض سؤال الموقع.
  الموقع بيعرض زرار «نزّل تطبيق أندرويد» على موبايلات أندرويد، والتطبيق اللي اتنزّل من الموقع بيقول
  «في نسخة جديدة» لما تنشر واحدة أحدث.
- **AAB لجوجل بلاي:** في نفس التشغيل ← Artifacts ← `fed-wastafid-play-aab-…`، ده اللي بيترفع على Play
  Console. النسخة دي مش بتقول للناس ينزّلوا من الموقع (سياسة جوجل)، جوجل بلاي هو اللي بيحدّثها.
- **بصمة المفتاح (SHA-256):** في ملخص التشغيل. ابعتها عشان تتضاف في `assetlinks.json`، وده اللي بيخلي
  روابط rontab.com تفتح التطبيق مباشرة. البصمة مش سر.

**مهم لما ترفع على Google Play:** في Play Console ← App signing، اختار إنك تستخدم **نفس مفتاحك**
(Use your own key / Export and upload a key)، عشان النسخة اللي على الموقع واللي على جوجل بلاي يبقوا
نفس التوقيع، والناس تقدر تنقل من واحدة للتانية من غير ما تمسح التطبيق.

### تحديث الشاشات من غير APK جديد (Live updates)

نسخة الإصدار بتسأل `https://rontab.com/live/manifest.json` كل ما تفتح. لو الموقع فيه نسخة أحدث
**ومحتاجة نفس مكونات أندرويد**، بتنزّل الملفات في الخلفية وتتأكد من كل ملف (sha-256)، وبتبدّل لها لما
العضو يطلع من التطبيق. نسخة بتقع في أول ثواني ٣ مرات ورا بعض بترجع للملفات الأصلية ومش بتتجرّب تاني،
وأي APK جديد بيبدأ دايماً من ملفاته هو.

- أي PR بيتدمج ويتنشر على الموقع بيوصل للتطبيق لوحده، **من غير Android release**.
- **محتاج Android release** بس لما مكونات أندرويد تتغير (plugin جديد، أذونات، أيقونات). ساعتها زوّد
  الرقم في `native-level.json`، عشان التطبيقات القديمة ماتنزّلش شاشات محتاجة حاجات مش عندها.
- اسم النسخة بيقول نوعها: `1.0.<رقم>-site+push.n1` (من الموقع، فيها إشعارات، مستوى ١).

**رقم الإشعارات على الأيقونة:** بيوصل مع كل إشعار، والتطبيق بيكتبه على الأيقونة وهو مفتوح. بيظهر كرقم
على سامسونج وشاومي وهواوي وأوبو وغيرهم؛ على موبايلات زي Pixel بيظهر نقطة بس (ده من أندرويد نفسه). على
سامسونج اتأكد من: الإعدادات ← الإشعارات ← إعدادات متقدمة ← شارات أيقونات التطبيقات ← **إظهار الرقم**.

**أول مرة بس:** أي حد عنده النسخة التجريبية (debug) لازم يمسحها الأول قبل ما يثبّت نسخة الإصدار،
لأن المفتاحين مختلفين.

## 6. iOS

محتاج جهاز Mac عليه Xcode، وحساب Apple Developer (اشتراك سنوي) للنشر.

```bash
npm ci
npm run build
npx cap sync ios
npx cap open ios
```

في Xcode: اختار الـ Team في Signing & Capabilities، وضيف **Push Notifications** و
**Associated Domains** (`applinks:rontab.com`) لو هتستخدمهم. رسالة إذن جهات
الاتصال موجودة بالعربي في `Info.plist`.

## 7. الإشعارات على الموبايل (Firebase)

الإشعارات بتوصل للموبايل والتطبيق مقفول لما: يبدأ العد التنازلي لسحب العضو مشترك فيه، أو يكسب.
وكل الإشعارات بتفضل ظاهرة جوه التطبيق في «الإشعارات» برضه.

**أ) ملف إعدادات التطبيق (google-services.json) في GitHub**

1. Firebase console ← المشروع `fed-wastafid` ← تطبيق الأندرويد ← نزّل `google-services.json`
   واحفظه في `C:\fed-key`.
2. في PowerShell (نفس طريقة مفتاح التوقيع):
   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\fed-key\google-services.json")) | Out-File -Encoding ascii C:\fed-key\gs-base64.txt
   notepad C:\fed-key\gs-base64.txt
   ```
3. في Notepad: Ctrl+A ثم Ctrl+C. في GitHub ← Settings ← Secrets and variables ← Actions ← New
   repository secret: الاسم `GOOGLE_SERVICES_JSON_BASE64` والقيمة Ctrl+V.
4. امسح الملف المؤقت: `Remove-Item C:\fed-key\gs-base64.txt`

من هنا ورايح «Android release» بيحط الملف في التطبيق ويشغّل الإشعارات لوحده (الملخص بيكتب
«Push notifications: on»).

**ب) مفتاح الإرسال من السيرفر (سري جداً)**

1. Firebase console ← ⚙️ Project settings ← **Service accounts** ← **Generate new private key** ←
   Generate key. هيتنزّل ملف JSON: احفظه في `C:\fed-key`. **ده مفتاح إدارة كامل لـ Firebase:
   ماتبعتهوش لحد ولا تحطه في الريبو.**
2. اعمل كلمة سر عشوائية للإرسال (انسخ الناتج):
   ```powershell
   [guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N")
   ```
3. Supabase (fed-dev) ← **Edge Functions** ← **Secrets** ← ضيف:
   | Name | Value |
   | --- | --- |
   | `FCM_SERVICE_ACCOUNT` | محتوى ملف JSON كله (افتحه في Notepad، Ctrl+A، Ctrl+C، الصق) |
   | `PUSH_DISPATCH_SECRET` | كلمة السر العشوائية من خطوة 2 |
4. Supabase ← **SQL Editor** (نفس كلمة السر بالظبط):
   ```sql
   select vault.create_secret('https://slwjmnnbummyzrogsskq.supabase.co', 'fw_project_url');
   select vault.create_secret('<كلمة السر العشوائية>', 'fw_push_dispatch_secret');
   ```
5. Supabase ← Database ← **Extensions**: اتأكد إن `pg_net` و`pg_cron` شغالين.

**ج) رفع دالة الإرسال (push-dispatch)**

1. من صفحة الريبو على GitHub ← **Code** ← **Download ZIP**، وفك الضغط (مثلاً في `C:\fed-app`).
2. في PowerShell، ادخل الفولدر اللي فيه `supabase` (اسمه غالباً `fed-wastafid-app-main`):
   ```powershell
   cd C:\fed-app\fed-wastafid-app-main
   npx supabase functions deploy push-dispatch --no-verify-jwt --project-ref slwjmnnbummyzrogsskq
   ```
   (لو طلب تسجيل دخول: `npx supabase login` الأول.)

**د) نسخة جديدة من التطبيق**

Actions ← Android release ← Run workflow. التطبيق اللي متسطّب من الموقع هيقول «في نسخة جديدة»،
نزّلها، وأول ما تفتح التطبيق هيسألك تسمح بالإشعارات.

## 8. النقل للإنتاج (بقرار منفصل)

> **اتلغى 2026-12-10:** القاعدة الحالية بقت هي الإنتاج، ومفيش نقل. شوف `docs/DATABASES.md`.

- [ ] نسخة احتياطية كاملة من الإنتاج (`pg_dump` من لوحة Supabase) قبل أي حاجة.
- [ ] الـ baseline بيوصف الشكل الحالي للإنتاج بالظبط وبيستخدم `if not exists` و`create or
      replace`، فتطبيقه على الإنتاج مابيمسحش بيانات. جرّبه الأول على نسخة من الإنتاج.
- [ ] الفرق الوحيد المقصود: الدوال الداخلية والإدارية مابقتش تتنادى من `anon`.
- [ ] غيّر `.env.production` لرابط الإنتاج ومفتاحه العام، وبعدها اعمل تحويل الموقع القديم.

## 9. تشيك ليست قبل النشر (HANDOFF §12)

- [ ] مفيش `service_role` ولا أي سر في الكود ولا في سجل git.
- [ ] كل الجداول عليها RLS، وكل دالة `security definer` فيها `search_path` (اختبارات pgTAP
      في CI بتتأكد من ده).
- [ ] الروابط القديمة (`?r=` و`?ad=` و`?admin=1`) شغالة.
- [ ] واتساب بيعرض صورة المعاينة الجديدة. اختبرها برابط جديد فيه `v=2`.
- [ ] جرّبت على iPhone حقيقي وأندرويد حقيقي: الإضافة للشاشة الرئيسية، وجهات الاتصال،
      والمشاركة، والإشعارات، والنوتش.
- [ ] الحساب القديم يقدر يدخل بنفس الرقم والكود ويلاقي نقاطه.
- [ ] نسخة احتياطية من Supabase قبل ما تشغّل أي migration.

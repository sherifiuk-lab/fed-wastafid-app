# دليل النشر (المرحلة 7)

الخطوات دي بتتعمل **مرة واحدة** من صاحب المشروع، بالترتيب. ولا خطوة فيهم محتاجة مفتاح
`service_role` ولا باسورد قاعدة البيانات يتكتب في الكود أو يتبعت لحد.

| | |
|---|---|
| الموقع الجديد | `https://rontab.com/` (Cloudflare Pages) |
| قاعدة البيانات دلوقتي | **fed-dev** (`slwjmnnbummyzrogsskq`) كنسخة تجريبية |
| الإنتاج | `arpcorbyseqxuymmyvjg`: **ماتلمسوش** غير بقرار منفصل (آخر قسم) |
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

**الطريقة الأسهل (من غير أي أدوات):** افتح مشروع fed-dev في لوحة Supabase ← SQL Editor،
والصق كل ملف لوحده وشغّله بالترتيب. كل الملفات بتتعاد من غير مشاكل لو اتشغلت مرتين.

**أو بالـ CLI من جهازك:**

```bash
npx supabase login
npx supabase link --project-ref slwjmnnbummyzrogsskq
npx supabase db push
```

(الـ CLI هيطلب باسورد قاعدة البيانات على جهازك بس. ماتبعتهوش لحد.)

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

**العنوان القديم:** `.github/workflows/pages.yml` بينشر على `sherifiuk-lab.github.io/fed-wastafid-app/`
صفحة تحويل لـ rontab.com، بتنقل بارامترات الرابط وجلسة العضو (`deploy/github-pages-redirect/`).

**فتح الروابط في تطبيق أندرويد:** `/.well-known/assetlinks.json` على rontab.com فيه بصمة مفتاح النسخ
التجريبية (`android/app/debug.keystore`، مفتاح علني مش سري). لما نعمل نسخة Google Play بمفتاحك
الخاص، نضيف بصمته في نفس الملف.

## 4. تحويل الموقع القديم

بعد ما تتأكد إن الجديد شغال: انسخ `deploy/legacy-redirect/index.html` و`sw.js` لريبو
`sherifiuk-lab/Fed-what-sapp-` مكان الملفات القديمة. التفاصيل في
`deploy/legacy-redirect/README.md`. الروابط القديمة بكل بارامتراتها هتفتح الجديد، والعضو
هيفضل داخل بحسابه لأن الموقعين على نفس الدومين.

> **مهم:** الحسابات القديمة موجودة في قاعدة الإنتاج مش fed-dev. طول ما الجديد شغال على
> fed-dev، الأعضاء القدام مش هيلاقوا حساباتهم فيه. يعني التحويل ده يتعمل **بعد** نقل الجديد
> للإنتاج (قسم 8)، أو لو قررت إن الموقع القديم يتقفل للتجربة بس.

## 5. أندرويد

- كل push بيبني **APK تجريبي** (debug) على CI: Actions ← آخر تشغيل لـ CI ← Artifacts ←
  `fed-wastafid-debug-apk`. نزّله على الموبايل وثبّته (لازم تسمح بالتثبيت من مصادر غير معروفة).
- **نسخة Google Play (release):** محتاجة مفتاح توقيع (keystore) بتعمله إنت وتحتفظ بيه برّه
  الريبو. من Android Studio: Build ← Generate Signed Bundle ← Android App Bundle.
- **فتح الروابط في التطبيق مباشرة (App Links):** الملف
  `https://rontab.com/.well-known/assetlinks.json` جاي من `public/.well-known/` وفيه بصمة مفتاح
  النسخ التجريبية. لما تعمل مفتاح Google Play ضيف بصمته SHA-256 في نفس الملف.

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

1. اعمل مشروع Firebase وضيف تطبيق أندرويد وiOS بنفس الـ ID `com.fedwastafid.app`.
2. حط `google-services.json` في `android/app/` و`GoogleService-Info.plist` في `ios/App/App/`.
3. خلّي `VITE_NATIVE_PUSH=true` في `.env.production` وابني تاني. (طول ما هي `false` التطبيق
   مابيسجلش للـ push، علشان أندرويد بيقفل لو اتسجل من غير Firebase.)
4. إعداد الإرسال من السيرفر (Vault وEdge Function): الخطوات في `README.md` قسم
   «Notifications and push».

## 8. النقل للإنتاج (بقرار منفصل)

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

# نقل الإنتاج من fed-dev إلى fed-prod

الدليل ده خطوات نقل الموقع والتطبيق من قاعدة fed-dev لقاعدة إنتاج منفصلة اسمها fed-prod. **صاحب المشروع هو اللي بينفّذ كل خطوة.**
مفيش ولا خطوة هنا محتاجة تحط service_role أو باسورد الداتابيز في الكود أو تعمله commit. الباسورد بيتكتب في الترمينال بتاعك بس.

## الوضع الحالي (اتراجع على fed-dev يوم 2026-12-10)

| البند | القيمة |
| --- | --- |
| حجم القاعدة | حوالي 42 MB، والنقل بياخد دقايق |
| حسابات Supabase Auth | 1، وهو حساب الإدارة. الأعضاء ليهم نظام جلسات خاص بيهم في `public` |
| ملفات Supabase Storage | 2 بحجم 0 بايت. الصور والفيديو على R2، **فمفيش ملفات محتاجة تتنقل** |
| مهام pg_cron | 6: `fw-run-due-draws` و`fw-prune-notifications` و`fw-dispatch-push` و`fw-presence-reminders` و`fw-birthday-greetings` و`fw-followback` |
| أسرار Vault | `fw_project_url` و`fw_push_dispatch_secret` |
| جداول Realtime | ads, rewards, draw_rounds, community_counters, ad_stats, coupons |
| الإضافات | pgcrypto, pg_cron, pg_net, supabase_vault, uuid-ossp, pg_stat_statements |
| Edge Functions | `push-dispatch`، ومحتاجة السرّين `PUSH_DISPATCH_SECRET` و`FCM_SERVICE_ACCOUNT` (التاني لو الإشعارات شغالة) |

## اللي محتاجه على جهازك
- Supabase CLI و Docker Desktop. الـCLI بيستخدم Docker علشان يعمل `db dump`.
- `psql` إصدار 17.

---

## المرحلة 1: إنشاء fed-prod
1. من لوحة Supabase اعمل **New project** في نفس المنظمة:
   - الاسم `fed-prod`.
   - المنطقة **Frankfurt (eu-central-1)**، نفس منطقة fed-dev.
   - الخطة المجانية.
   - باسورد قوي، واحفظه في مدير باسوردات. **ماتبعتهوش في أي شات.**
2. من **Database → Extensions** فعّل: `pg_cron` و`pg_net`. الباقي بيبقى متفعّل لوحده.
3. سجّل الـ ref الجديد. هو الجزء اللي بين `https://` و`.supabase.co`.

## المرحلة 2: بروفة كاملة (والموقع لسه شغال على fed-dev)
البروفة دي بتطلعلك كمان **أول نسخة احتياطية حقيقية** من fed-dev.

```bash
export OLD_DB_URL='<connection string بتاع fed-dev من زرار Connect → Session pooler>'
export NEW_DB_URL='<connection string بتاع fed-prod>'
./scripts/backup-db.sh "$OLD_DB_URL" backups/rehearsal
```

بعد كده رجّع النسخة على fed-prod:

```bash
psql --single-transaction --variable ON_ERROR_STOP=1 \
  --file backups/rehearsal/roles.sql \
  --file backups/rehearsal/schema.sql \
  --command 'SET session_replication_role = replica' \
  --file backups/rehearsal/data.sql \
  --dbname "$NEW_DB_URL"
```

لو ظهر خطأ فيه `supabase_admin` أو `cli_login_postgres`، شوف قسم Troubleshooting في دليل Supabase:
https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore

### الإعدادات اللي مابتتنقلش مع النسخة
1. **أسرار Vault.** شغّل `supabase/maintenance/prod_setup_secrets.sql` في SQL Editor بتاع **fed-prod**، بعد ما تحط القيم في أوله. الملف ينفع يتشغّل أكتر من مرة.
2. **Edge Function:**
   ```bash
   supabase secrets set --project-ref <NEW_REF> PUSH_DISPATCH_SECRET='<نفس القيمة اللي في الخطوة 1>'
   # لو إشعارات الموبايل شغالة:
   supabase secrets set --project-ref <NEW_REF> FCM_SERVICE_ACCOUNT="$(cat service-account.json)"
   supabase functions deploy push-dispatch --project-ref <NEW_REF> --no-verify-jwt
   ```
3. **Auth:** من Authentication → URL Configuration، حط `Site URL = https://rontab.com/` وانقل Redirect URLs زي ما هي في fed-dev.
   حساب الإدارة بيتنقل، بس لازم **يعمل تسجيل دخول تاني**. الأعضاء مش هيتأثروا، لأن جلساتهم محفوظة في جداول `public` واتنقلت معاها.

### التحقق
شغّل `supabase/maintenance/prod_verify.sql` على **الاتنين** (fed-dev و fed-prod)، وقارن النتايج. لازم تبقى متطابقة.
- لو مهام cron أو جداول Realtime ناقصة في fed-prod، شغّل الـmigration اللي بتعملها تاني (كل الـmigrations بتتشغّل أكتر من مرة عادي). أو ابعتلي النتيجة وأنا أقولك أنهي ملف.

### تجربة الموقع على fed-prod من غير ما تأثر على الناس
اعمل build محلي بعنوان fed-prod ومفتاحه، وجرّبه من جهازك: دخول عضو، ودخول الإدارة، وإعلان، وسحب، وإشعار.

### بعد البروفة
امسح مشروع fed-prod التجريبي واعمله من جديد بنفس المرحلة 1. كده التحويل الحقيقي يبدأ على قاعدة نضيفة.
**ماتلمسش fed-dev.**

## المرحلة 3: التحويل الحقيقي (في وقت الزحمة فيه قليلة، حوالي 30 دقيقة)
1. بلّغ الناس بفترة صيانة قصيرة.
2. **وقّف مهام cron على fed-dev** علشان مايتعملش سحب أو إشعار مرتين:
   `update cron.job set active = false;` (في SQL Editor بتاع fed-dev).
3. خد النسخة النهائية: `./scripts/backup-db.sh "$OLD_DB_URL" backups/cutover`.
4. رجّعها على fed-prod الجديد، وكرر الإعدادات والتحقق اللي في المرحلة 2.
5. **غيّر العنوان والمفتاح** في commit واحد (أنا أجهزهولك أول ما تديني الـref الجديد):
   - `.env.production`: `VITE_SUPABASE_URL` و`VITE_SUPABASE_ANON_KEY`.
   - `wrangler.toml`: `SUPABASE_URL` و`SUPABASE_PUBLISHABLE_KEY`.
   - ولو فيه متغيرات بنفس الأسماء متسجلة في لوحة Cloudflare Pages، غيّرها هناك كمان.
6. انشر الموقع، وجرّب نفس اختبارات البروفة.

### لو حصلت مشكلة: الرجوع
رجّع القيمتين في `.env.production` و`wrangler.toml` لـfed-dev وانشر الموقع. وبعدين شغّل
`update cron.job set active = true;` على fed-dev. بيانات fed-dev زي ما هي ماتلمستش.

## المرحلة 4: بعد التحويل
- **fed-dev** يرجع قاعدة تجريبية بس. مهام cron فيها تفضل واقفة، أو تتشغّل لو احتجتها في التجارب.
- **نسخة احتياطية دورية** طول ما إنت على الخطة المجانية: `./scripts/backup-db.sh "$PROD_DB_URL"`
  مرة في اليوم أو في الأسبوع، واحفظ فولدر `backups/` في مكان آمن **بره الريبو**. الفولدر ده متضاف لـ `.gitignore`.
- لما تحوّل لـPro، الخطة دي بتبقى احتياطية زيادة جنب النسخ اليومية التلقائية.

## ⚠️ التطبيق على الموبايل
عنوان الداتابيز **بيتحط جوه التطبيق وقت الـbuild**. أي نسخة على موبايلات الناس هتفضل تكلّم fed-dev لحد ما يحدّثوها.
- **الوضع الحالي (2026-12-10): التطبيق لسه ما اتنشرش على Google Play.** يعني مفيش نسخ عند الناس تتأثر.
- **القاعدة:** مفيش build للمتجر يطلع قبل ما التحويل يخلص، علشان أول نسخة منشورة تكون على fed-prod من الأول.
- لو اتنشر قبل التحويل لأي سبب، لازم تنزل نسخة جديدة مع التحويل. وبعدها نفكر في رسالة «حدّث التطبيق» للنسخ القديمة.

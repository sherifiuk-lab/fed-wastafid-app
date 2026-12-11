# قواعد البيانات: الإنتاج والتجارب

القرار اتاخد يوم 2026-12-10. **القاعدة اللي شغالة دلوقتي بقت هي الإنتاج**، وهنعمل مشروع جديد فاضي للتجارب.
مشروع «Fed» القديم (`arpcorbyseqxuymmyvjg`) ماكانش مستخدم، واتشال من الحساب.

| | المشروع | الـ ref | مين بيلمسه |
| --- | --- | --- | --- |
| **الإنتاج** | اسمه في اللوحة `fed-dev`، ويُفضّل تغيّره لـ `fed-prod` | `slwjmnnbummyzrogsskq` | الموقع والتطبيق. أي migration عليه بيشغّلها صاحب المشروع **بعد** ما تنجح على التجارب |
| **التجارب** | `fed-dev` (Ireland, eu-west-1) | `tjsqxlrncfstqbzyjljq` | أي تجربة أو migration جديدة بتتشغّل هنا الأول |

> تغيير اسم المشروع في اللوحة **مش بيغيّر عنوانه ولا مفاتيحه**. فمفيش أي تعديل في `.env.production` أو
> `wrangler.toml`، والموقع مش هيقف ولا ثانية.

## الخطوات (صاحب المشروع)

### 1. نسخة احتياطية من الإنتاج (قبل أي حاجة)
على جهازك، ومحتاج Supabase CLI و Docker:
```bash
./scripts/backup-db.sh '<connection string بتاع الإنتاج من زرار Connect → Session pooler>'
```
النسخة بتتحفظ في فولدر `backups/` (متضاف لـ `.gitignore`). انقله لمكان آمن **بره الريبو**، زي درايف أو هارد خارجي.
كرّرها **مرة في الأسبوع على الأقل**، وقبل أي migration على الإنتاج. وده طول ما الحساب على الخطة المجانية، لأنها مفيهاش نسخ احتياطية تلقائية.

#### على ويندوز من غير Docker (أسهل)
1. نزّل **PostgreSQL 17** لويندوز من postgresql.org. وإنت بتسطّبه، تقدر تختار **Command Line Tools** بس.
2. من Supabase: مشروع fed-prod ← زرار **Connect** ← **Session pooler** ← انسخ الرابط، **ومن غير الباسورد**.
3. في PowerShell:
   ```powershell
   mkdir $HOME\Documents\fed-backups -Force
   $p = Read-Host "Database password" -AsSecureString   # النجوم بدل الحروف، فالباسورد مايبانش على الشاشة
   $env:PGPASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($p))
   & "C:\Program Files\PostgreSQL\17\bin\pg_dump.exe" "<الرابط من غير [YOUR-PASSWORD]>" -Fc -f "$HOME\Documents\fed-backups\fed-prod-$(Get-Date -Format yyyyMMdd).dump"
   ```
4. اتأكد إن الملف اتعمل وحجمه مش صفر، وارفعه على درايف.

### 2. تغيير اسم الإنتاج
مشروع `fed-dev` ← Settings ← General ← Project name ← `fed-prod`.

### 3. مشروع التجارب
1. **New project**:
   - الاسم `fed-dev`.
   - المنطقة Frankfurt (eu-central-1).
   - الخطة المجانية.
   - باسورد قوي، وتحفظه عندك.
2. Database ← Extensions: فعّل `pg_cron` و `pg_net`.
3. طبّق كل الـmigrations بالترتيب. اختار طريقة من الاتنين:
   - **اللصق في SQL Editor:** شغّل `./scripts/combine-migrations.sh`. هيطلعلك كام ملف في `build-sql/`، الصقهم بالترتيب.
   - **أو الـCLI:** `npx supabase link --project-ref <REF الجديد>` وبعدين `npx supabase db push --linked`.

   الـCI بيتأكد في كل push إن الـmigrations بتشتغل على قاعدة فاضية (`supabase db reset`)، فالخطوة دي مجرّبة.
4. شغّل `supabase/maintenance/setup_vault_secrets.sql` في مشروع التجارب، بعد ما تحط فيه عنوانه وسرّ عشوائي جديد.
   **ماتستخدمش أسرار الإنتاج.**
5. اختياري: اعمل حساب إدارة للتجارب (`docs/RELEASE.md` قسم 2).
6. للتأكد: شغّل `supabase/maintenance/compare_projects.sql` على الاتنين. لازم الإضافات ومهام cron وجداول Realtime
   وعدد الدوال والسياسات يطلعوا زي بعض. عدد الصفوف هيختلف طبعًا، لأن التجارب فاضية.
7. ابعت الـ ref الجديد علشان يتكتب في الجدول اللي فوق.
8. **وقّف مهام cron في التجارب**، لأنها بتستهلك من كوتا المنظمة. التعديل المباشر في `cron.job` ممنوع، فاستخدم الدالة دي:
   ```sql
   select jobname, cron.alter_job(jobid, active := false) from cron.job;
   ```
   ولو احتجتها تاني، نفس السطر بس بـ `active := true`. (اتعمل على `tjsqxlrncfstqbzyjljq` يوم 2026-12-10.)

## القواعد من هنا ورايح
- كل migration جديدة **تتجرّب على التجارب الأول**. بعد كده صاحب المشروع ياخد نسخة احتياطية من الإنتاج ويشغّلها عليه.
- ممنوع أي build للتطبيق يتوجّه لمشروع التجارب. `.env.production` و `wrangler.toml` بيفضلوا على الإنتاج دايمًا.
- للتجربة المحلية على مشروع التجارب استخدم `.env.local`، والملف ده مش بيتعمله commit.

## ⚠️ تحذير الكوتا
اللوحة (2026-12-10) بتقول إن المنظمة **عدّت الكوتا المجانية في دورة الفاتورة اللي فاتت**، وإن المشاريع
**هتتقيد من 1 يناير 2027** لو فضلت فوق الكوتا. التقييد ممكن يوصل لإن القاعدة تبقى للقراءة بس، أو إن كل الطلبات ترجع خطأ 402.
- الاستهلاك الحالي كويس: Egress 1.87 من 5 GB، والقاعدة 59 من 500 MB.
- راجع **Usage** في اللوحة واعرف أنهي بند عدّى. وابعته علشان نقلّله، أو فكّر في Pro قبل 1 يناير.
- الكوتا محسوبة على المنظمة كلها، فمشروع التجارب بيستهلك من نفس الرصيد. علشان كده خلّيه خفيف.

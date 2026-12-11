# نسخة احتياطية من قاعدة الإنتاج fed-prod (ويندوز، PowerShell).
# التشغيل: كليك يمين على الملف ← Run with PowerShell
#   أو من PowerShell:  powershell -ExecutionPolicy Bypass -File .\backup-fed-prod.ps1
# محتاج PostgreSQL 17 (Command Line Tools) متسطّب. الباسورد بيتكتب نجوم ومش بيتحفظ في أي مكان.

$ErrorActionPreference = 'Stop'

# fed-prod (Session pooler). مفيش أي سر هنا: الباسورد بيتطلب وإنت بتشغّل.
$DbUrl   = 'postgresql://postgres.slwjmnnbummyzrogsskq@aws-0-eu-central-1.pooler.supabase.com:5432/postgres'
$PgBin   = 'C:\Program Files\PostgreSQL\17\bin'
$OutDir  = Join-Path $HOME 'Documents\fed-backups'
$OutFile = Join-Path $OutDir ("fed-prod-{0}.dump" -f (Get-Date -Format 'yyyyMMdd-HHmm'))

if (-not (Test-Path "$PgBin\pg_dump.exe")) {
  Write-Host "مش لاقي pg_dump في $PgBin. سطّب PostgreSQL 17 (Command Line Tools) الأول." -ForegroundColor Red
  Read-Host 'اضغط Enter للخروج'; exit 1
}
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$secure = Read-Host 'باسورد قاعدة البيانات (fed-prod)' -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:PGPASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)

  Write-Host "بياخد النسخة... (أقل من دقيقة)"
  & "$PgBin\pg_dump.exe" $DbUrl -Fc -f $OutFile
  if ($LASTEXITCODE -ne 0) { throw "pg_dump فشل (كود $LASTEXITCODE)" }

  # نتأكد إن الملف سليم ويتقري.
  $entries = (& "$PgBin\pg_restore.exe" --list $OutFile | Select-String '^\d+;').Count
  $sizeMb  = [math]::Round((Get-Item $OutFile).Length / 1MB, 2)
  if ($entries -lt 100) { throw "الملف اتعمل بس شكله ناقص ($entries عنصر بس)" }

  Write-Host ""
  Write-Host "✓ النسخة اتعملت وسليمة" -ForegroundColor Green
  Write-Host "  الملف:  $OutFile"
  Write-Host "  الحجم:  $sizeMb MB"
  Write-Host "  العناصر: $entries"
  Write-Host ""
  Write-Host "ارفع الملف على Google Drive أو أي مكان بعيد عن الجهاز."
  Start-Process explorer.exe $OutDir
}
catch {
  Write-Host "✗ $($_.Exception.Message)" -ForegroundColor Red
}
finally {
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  Read-Host 'اضغط Enter للخروج'
}

// Small compatibility fixes for native plugins, applied after `npm install` (idempotent).
//
// 1. @capacitor-community/contacts 8.0.0 still asks for `proguard-android.txt`, which the
//    Android Gradle Plugin 9 refuses ("no longer supported"), so the Android build fails.
// 2. The same plugin groups READ_CONTACTS and WRITE_CONTACTS under one alias, and Capacitor
//    reports the alias as granted only when both are. We only read contacts (and declare
//    only READ_CONTACTS), so after the member allowed access it still looked refused and the
//    contacts list never opened in the Android app. Ask for read access only.
// Remove these once the plugin ships fixes.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const fixes = [
  {
    file: 'node_modules/@capacitor-community/contacts/android/build.gradle',
    from: "getDefaultProguardFile('proguard-android.txt')",
    to: "getDefaultProguardFile('proguard-android-optimize.txt')",
  },
  {
    file: 'node_modules/@capacitor-community/contacts/android/src/main/java/getcapacitor/community/contacts/ContactsPlugin.java',
    from: 'strings = { Manifest.permission.READ_CONTACTS, Manifest.permission.WRITE_CONTACTS }',
    to: 'strings = { Manifest.permission.READ_CONTACTS }',
  },
];

for (const { file, from, to } of fixes) {
  if (!existsSync(file)) continue;
  const text = readFileSync(file, 'utf8');
  if (!text.includes(from)) continue;
  writeFileSync(file, text.replaceAll(from, to));
  console.log(`patched ${file}`);
}

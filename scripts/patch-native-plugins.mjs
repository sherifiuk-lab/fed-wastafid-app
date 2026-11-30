// Small compatibility fixes for native plugins, applied after `npm install` (idempotent).
//
// @capacitor-community/contacts 8.0.0 still asks for `proguard-android.txt`, which the
// Android Gradle Plugin 9 refuses ("no longer supported"), so the Android build fails.
// Remove this once the plugin ships a fix.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const fixes = [
  {
    file: 'node_modules/@capacitor-community/contacts/android/build.gradle',
    from: "getDefaultProguardFile('proguard-android.txt')",
    to: "getDefaultProguardFile('proguard-android-optimize.txt')",
  },
];

for (const { file, from, to } of fixes) {
  if (!existsSync(file)) continue;
  const text = readFileSync(file, 'utf8');
  if (!text.includes(from)) continue;
  writeFileSync(file, text.replaceAll(from, to));
  console.log(`patched ${file}`);
}

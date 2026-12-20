const fs = require('node:fs');
const path = require('node:path');

function replaceExactlyOnce(relativePath, oldText, newText) {
  const target = path.join(__dirname, '..', 'node_modules', relativePath);
  const source = fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n');
  if (source.includes(newText)) return;
  if (!source.includes(oldText)) {
    throw new Error(`Expected Android compatibility block was not found in ${relativePath}`);
  }
  fs.writeFileSync(target, source.replace(oldText, newText));
}

replaceExactlyOnce(
  path.join('@notifee', 'react-native', 'android', 'build.gradle'),
  'plugins {\n  id "io.invertase.gradle.build" version "1.5"\n}\n',
  'plugins {\n  id "io.invertase.gradle.build" version "1.5"\n}\n\n// Keep the Android library plugin explicit for Gradle 9 autolinked modules.\napply plugin: "com.android.library"\n',
);

replaceExactlyOnce(
  path.join('react-native-sqlite-storage', 'platforms', 'android', 'build.gradle'),
  '        jcenter()\n',
  '        mavenCentral()\n',
);

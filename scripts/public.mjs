/**
 * Makes everything that others download, all from one build without a key:
 *   node scripts/public.mjs          the live demo (docs/app), the APK and both .exe files
 *   node scripts/public.mjs web      only the live demo
 *   node scripts/public.mjs publish notes.md   puts what was just made on GitHub
 * The APK needs JAVA_HOME (JDK 17) and ANDROID_HOME.
 */
import { execSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const run = (command, cwd = '.') => execSync(command, { cwd, stdio: 'inherit' });
const read = (file) => JSON.parse(readFileSync(file, 'utf8')).version;

const version = read('package.json');
const android = /versionName '([^']+)'/.exec(readFileSync('android/build.gradle', 'utf8'))?.[1];
if (read('desktop/package.json') !== version || android !== version) throw new Error(`The versions differ: web ${version}, Windows ${read('desktop/package.json')}, Android ${android}`);

const FILES = ['desktop/out/TuneBox-Setup.exe', 'desktop/out/TuneBox-Portable.exe', 'android/out/TuneBox.apk'];
/** Written only when everything worked, with the size of each file, so nothing old or half made is published */
const READY = 'android/out/ready.json';
if (process.argv[2] === 'publish') {
  const ready = existsSync(READY) ? JSON.parse(readFileSync(READY, 'utf8')) : null;
  if (ready?.version !== version || FILES.some((file) => !existsSync(file) || statSync(file).size !== ready.sizes[file])) throw new Error(`Make version ${version} first: node scripts/public.mjs`);
  if (execSync('git status --porcelain').toString().trim()) throw new Error('Commit first, so the code on GitHub is the code in the apps');
  run('git push');
  run(`gh release create v${version} ${FILES.join(' ')} --title "TuneBox ${version}" --notes-file "${process.argv[3]}" --target main`);
  process.exit();
}
rmSync(READY, { force: true });

run('npm run build:public');

// Nothing that looks like a Google key may leave this computer
const secret = existsSync('.env.local') ? /VITE_YOUTUBE_API_KEY=(\S+)/.exec(readFileSync('.env.local', 'utf8'))?.[1] : '';
const check = (dir) => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) check(path);
    else {
      const text = readFileSync(path, 'latin1');
      if (/AIza[\w-]{30}/.test(text) || (secret && text.includes(secret))) throw new Error(`There is a key in ${path}`);
    }
  }
};
check('dist');

rmSync('docs/app', { recursive: true, force: true });
cpSync('dist', 'docs/app', { recursive: true });

if (process.argv[2] !== 'web') {
  run('node copy-web.cjs', 'desktop');
  run(`"${resolve('android', process.platform === 'win32' ? 'gradlew.bat' : 'gradlew')}" -q assembleRelease`, 'android');
  mkdirSync('android/out', { recursive: true });
  cpSync('android/build/outputs/apk/release/TuneBox-release.apk', 'android/out/TuneBox.apk');
  rmSync('desktop/out', { recursive: true, force: true });
  run('npx --no-install electron-builder --win --x64', 'desktop');
  check('desktop/web');
  writeFileSync(READY, JSON.stringify({ version, sizes: Object.fromEntries(FILES.map((file) => [file, statSync(file).size])) }));
}
console.log(`TuneBox ${version} is ready, without a key.`);

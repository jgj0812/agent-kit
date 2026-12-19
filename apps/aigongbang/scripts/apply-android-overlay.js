#!/usr/bin/env node
'use strict';
// `tauri android init` 으로 생성된 gen/android/ 에 AI공방 Android 오버레이
// (MainActivity, AlertService, network_security_config, Manifest 권한/서비스, OkHttp 의존성)를 멱등하게 적용한다.
const fs = require('fs'), path = require('path');

const root = path.resolve(__dirname, '..', 'src-tauri');
const overlay = path.join(root, 'android-overlay');
const android = path.join(root, 'gen', 'android', 'app');
const mainDir = path.join(android, 'src', 'main');

if (!fs.existsSync(mainDir)) {
  console.error('gen/android 가 아직 없습니다. 먼저 `tauri android init` 을 실행해 주세요.');
  process.exit(1);
}

// 1. Kotlin 파일 복사
const ktDst = path.join(mainDir, 'java', 'com', 'aigongbang', 'app');
fs.mkdirSync(ktDst, { recursive: true });
for (const file of ['AlertService.kt', 'MainActivity.kt']) {
  fs.copyFileSync(path.join(overlay, 'kotlin', 'com', 'aigongbang', 'app', file), path.join(ktDst, file));
}

// 2. network_security_config.xml 및 proguard-rules.pro 복사
const xmlDst = path.join(mainDir, 'res', 'xml');
fs.mkdirSync(xmlDst, { recursive: true });
fs.copyFileSync(path.join(overlay, 'network_security_config.xml'), path.join(xmlDst, 'network_security_config.xml'));
const proguardSrc = path.join(overlay, 'proguard-rules.pro');
if (fs.existsSync(proguardSrc)) {
  fs.copyFileSync(proguardSrc, path.join(android, 'proguard-rules.pro'));
}

// 3. AndroidManifest.xml 패치
const manifestPath = path.join(mainDir, 'AndroidManifest.xml');
let manifest = fs.readFileSync(manifestPath, 'utf8');
const perms = [
  'android.permission.INTERNET',
  'android.permission.ACCESS_NETWORK_STATE',
  'android.permission.ACCESS_LOCAL_NETWORK',
  'android.permission.WAKE_LOCK',
  'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_DATA_SYNC',
];
for (const p of perms) {
  if (!manifest.includes(p)) {
    manifest = manifest.replace('<application', `    <uses-permission android:name="${p}" />\n\n    <application`);
  }
}
if (!manifest.includes('android:networkSecurityConfig')) {
  manifest = manifest.replace('<application', '<application\n        android:networkSecurityConfig="@xml/network_security_config"');
}
if (!manifest.includes('android:name=".AlertService"')) {
  const svc = [
    '        <service',
    '            android:name=".AlertService"',
    '            android:exported="false"',
    '            android:foregroundServiceType="dataSync" />',
  ].join('\n');
  manifest = manifest.replace('</application>', `${svc}\n    </application>`);
}
fs.writeFileSync(manifestPath, manifest);

// 4. build.gradle.kts 에 OkHttp 의존성, rootDirRel(apps/aigongbang), 릴리스 서명 설정 추가
const gradlePath = path.join(android, 'build.gradle.kts');
let gradle = fs.readFileSync(gradlePath, 'utf8');
if (!gradle.includes('com.squareup.okhttp3:okhttp:')) {
  gradle = gradle.replace(/dependencies\s*\{/, 'dependencies {\n    implementation("com.squareup.okhttp3:okhttp:4.12.0")');
}
gradle = gradle.replace(/rootDirRel\s*=\s*"\.\.\/\.\.\/\.\.\/"/, 'rootDirRel = "../../../../"');
const oldKey = 'file(System.getProperty("user.home") + "/.agent-kit/android-keystore.properties")';
const newKey = oldKey.replace('.agent-kit/', '.aigongbang/');
if (!gradle.includes(newKey)) gradle = gradle.replace(oldKey, newKey + ',\n        ' + oldKey);
if (!gradle.includes('keystorePropsFile')) {
  const signingBlock = [
    '    val keystorePropsFile = listOf(',
    '        file("keystore.properties"),',
    '        ' + newKey + ',',
    '        ' + oldKey,
    '    ).firstOrNull { it.exists() }',
    '    if (keystorePropsFile != null) {',
    '        val keystoreProps = Properties().apply {',
    '            keystorePropsFile.inputStream().use { load(it) }',
    '        }',
    '        signingConfigs {',
    '            create("release") {',
    '                storeFile = file(keystoreProps.getProperty("storeFile"))',
    '                storePassword = keystoreProps.getProperty("storePassword")',
    '                keyAlias = keystoreProps.getProperty("keyAlias")',
    '                keyPassword = keystoreProps.getProperty("keyPassword")',
    '            }',
    '        }',
    '    }',
    '    buildTypes {',
  ].join('\n');
  gradle = gradle.replace(/    buildTypes \{/, signingBlock);
}
if (!gradle.includes('signingConfigs.findByName("release")')) {
  gradle = gradle.replace(
    /        getByName\("release"\) \{/,
    '        getByName("release") {\n            signingConfigs.findByName("release")?.let { signingConfig = it }'
  );
}
fs.writeFileSync(gradlePath, gradle);

console.log('ok: Android 오버레이 적용 완료');

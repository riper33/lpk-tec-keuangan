# Aplikasi Android (Flutter) — Sistem Pembayaran & Laporan Keuangan LPK

## Prasyarat
- Flutter SDK **3.22+** (dengan Dart 3.4+)
- Android Studio + Android SDK (API 34+) + Java 17

## Cara Menjalankan Lokal
Karena folder `mobile/` berisi kode Dart (`lib/`) dan `pubspec.yaml`, buat kerangka platform `android/` sekali dengan:

```bash
# 1. Buat proyek Flutter baru sementara
flutter create --org id.co.lpk --platforms=android lpk_flutter_base

# 2. Salin kode lib/ dan pubspec.yaml dari folder mobile/
cp -R mobile/lib/* lpk_flutter_base/lib/
cp mobile/pubspec.yaml lpk_flutter_base/pubspec.yaml
cd lpk_flutter_base

# 3. Install dependensi
flutter pub get

# 4. Tambahkan izin kamera & galeri di android/app/src/main/AndroidManifest.xml:
#    <uses-permission android:name="android.permission.INTERNET"/>
#    <uses-permission android:name="android.permission.CAMERA"/>

# 5. Jalankan di emulator Android (backend Laravel di localhost:8000)
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:8000/api/v1
```

## Build APK Release (Production)
```bash
flutter build apk --release \
  --dart-define=API_BASE_URL=https://api.namalpk.co.id/api/v1
```
Output APK berada di: `build/app/outputs/flutter-apk/app-release.apk`

> **Keamanan:** Aplikasi Android tidak menyimpan Server Key / Signature Secret Key Midtrans. Seluruh kunci rahasia hanya berada di file `.env` server Laravel.

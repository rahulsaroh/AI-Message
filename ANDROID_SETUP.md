# Postline — Android Setup Guide (Real SMS Reading & Sending)

This repository is already packaged as a **Capacitor 8 Android project** inside `android/` with a custom Java plugin (`PostlineSmsPlugin.java`) that can:

- Read your real Android SMS inbox (`content://sms`) and resolve contact names
- Automatically group real SMS into **OTP**, **Family**, **Friends**, **Banks**, **Promo**, and **Spam** on-device
- Receive live incoming SMS messages while the app is open
- Send real SMS replies via `SmsManager`
- Qualify to be selected as Android's **Default SMS app**

> **Privacy note:** All SMS classification and rule matching run strictly on your phone. Nothing is uploaded to any server.

---

## Prerequisites on Your Computer

1. **Node.js 22+** (`node -v`)
2. **Android Studio** (with Android SDK & Platform Tools / `adb`)
3. **Android phone** with **Developer Options** and **USB Debugging** enabled

---

## Step 1 — Install Dependencies & Sync the Android Project

From the project folder on your computer:

```bash
npm install
npm run android:sync
```

`npm run android:sync` builds the React app into `dist/` and copies it into `android/app/src/main/assets/public`.

---

## Step 2 — Open in Android Studio & Run on Your USB Phone

```bash
npm run android:open
```

1. Wait for Android Studio to finish Gradle Sync.
2. Verify your USB-connected phone shows up in the top device dropdown (accept the *"Allow USB debugging?"* prompt on your phone if it appears).
3. Click the green **Run** button (or press `Shift + F10`).

---

## Step 3 — Grant SMS Permission on Your Phone

1. Once Postline launches on your phone, tap **Sync SMS** in the top banner.
2. Allow **SMS** and (optional) **Contacts** permissions so Postline can label known senders like *Mom* or *Rohan* and group their texts automatically.
3. Optional: tap **Set Default SMS** to let Android deliver new SMS directly to Postline (`RoleManager.ROLE_SMS`).
4. When starting an internet **Audio or Video Call**, allow **Microphone** and **Camera** permissions (already declared in `AndroidManifest.xml`).

---

## Android 13+ Restricted Settings Note

If you sideload a debug APK instead of installing from Play Store, Android 13/14+ may gray out SMS or notification permissions until you allow restricted settings:

1. Open **Settings → Apps → Postline**
2. Tap the **⋮** menu (top right) → **Allow restricted settings**
3. Return to Postline and grant SMS permissions.

---

## Troubleshooting

- **Phone not detected in Android Studio:** Run `adb devices` in a terminal to confirm your phone appears as `device` (not `unauthorized`).
- **UI changes not showing on phone:** Re-run `npm run android:sync` and click **Run** again in Android Studio.
- **Want to verify SMS plugin files?** They live in `android/app/src/main/java/app/postline/messenger/`:
  - `PostlineSmsPlugin.java`
  - `SmsDeliverReceiver.java`
  - `MmsDeliverReceiver.java`
  - `HeadlessSmsSendService.java`
  - `MainActivity.java`

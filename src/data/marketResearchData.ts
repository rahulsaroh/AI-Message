export interface CompetitorComparisonRow {
  feature: string;
  postline: string;
  smsOrganizer: string;
  googleMessages: string;
  whatsapp: string;
  signal: string;
  beeper: string;
}

export interface MarketOpportunityInsight {
  id: string;
  title: string;
  source: string;
  summary: string;
  implication: string;
}

export interface MarketFeatureRecommendation {
  id: string;
  title: string;
  inspiredBy: string;
  impact: 'High' | 'Medium';
  status: 'built' | 'recommended' | 'platform_gated';
  summary: string;
  nextStep: string;
}

export const MARKET_OPPORTUNITIES: MarketOpportunityInsight[] = [
  {
    id: 'opp-sms-org-sunset',
    title: 'Microsoft SMS Organizer retires Jan 17, 2027',
    source: 'Market Benchmark · 2026',
    summary:
      'The gold-standard auto-grouping SMS app for OTPs, bank transactions, travel alerts, and promos is shutting down with development halted.',
    implication:
      'Strong immediate opening for a cross-platform SMS + Chat inbox that keeps automatic local sorting alive on Android while syncing to desktop/web.',
  },
  {
    id: 'opp-rcs-hybrid',
    title: 'RCS narrowed the SMS vs. chat gap — without fixing clutter',
    source: 'Apple iOS 18+ & Google Messages',
    summary:
      'RCS brings typing indicators, high-res media, and read receipts to carrier phone numbers, yet personal chats, OTPs, and promo spam still mix in one feed.',
    implication:
      'Users want WhatsApp-grade controls (pin, reply, react, voice notes, schedule) paired with strict smart tabs and spam quarantine.',
  },
  {
    id: 'opp-privacy-local',
    title: 'On-device privacy & scam defense drive switching',
    source: 'Signal, Truecaller & Beeper Trends',
    summary:
      'Users increasingly expect local-first sorting, smishing/phishing link warnings, live caller ID, and quantum-resistant security without cloud snooping.',
    implication:
      'Postline keeps OTP/bank parsing local on-device and flags suspicious shortened/phishing URLs before users tap them.',
  },
];

export const COMPETITOR_MATRIX: CompetitorComparisonRow[] = [
  {
    feature: 'Unified SMS + Internet Chat',
    postline: 'Yes (Android SMS + live Chat)',
    smsOrganizer: 'SMS only',
    googleMessages: 'SMS + RCS',
    whatsapp: 'Internet only',
    signal: 'Internet only',
    beeper: 'Bridges (on-device)',
  },
  {
    feature: 'Auto-group OTP / Banks / Spam',
    postline: 'Yes + custom rules',
    smsOrganizer: 'Yes (retiring 2027)',
    googleMessages: 'Limited',
    whatsapp: 'No',
    signal: 'No',
    beeper: 'Manual tabs',
  },
  {
    feature: 'Local Bank Expense Passbook',
    postline: 'Yes (Banks tab)',
    smsOrganizer: 'Yes',
    googleMessages: 'No',
    whatsapp: 'No',
    signal: 'No',
    beeper: 'No',
  },
  {
    feature: 'Schedule Messages ("Send Later")',
    postline: 'Yes',
    smsOrganizer: 'Yes',
    googleMessages: 'Yes',
    whatsapp: 'Rolling out (2026)',
    signal: 'Yes (Android)',
    beeper: 'Paid tier',
  },
  {
    feature: 'OTP Auto-Copy & Expired Cleanup',
    postline: 'Yes',
    smsOrganizer: 'Yes',
    googleMessages: 'Partial',
    whatsapp: 'No',
    signal: 'No',
    beeper: 'No',
  },
  {
    feature: 'Reactions, Quotes, Voice Notes, Pins',
    postline: 'Yes',
    smsOrganizer: 'Minimal',
    googleMessages: 'Yes (RCS)',
    whatsapp: 'Yes',
    signal: 'Yes',
    beeper: 'Yes',
  },
  {
    feature: 'WebRTC Video Call + Lens/Focus/Record',
    postline: 'Yes (in-app)',
    smsOrganizer: 'No',
    googleMessages: 'Hands off to Meet',
    whatsapp: 'Yes (no record)',
    signal: 'Yes',
    beeper: 'No',
  },
  {
    feature: 'Cross-Platform (Android / Web / Desktop)',
    postline: 'Yes (PWA + Android APK)',
    smsOrganizer: 'Android only',
    googleMessages: 'Android + Web',
    whatsapp: 'All platforms',
    signal: 'All platforms',
    beeper: 'All platforms',
  },
];

export const MARKET_RECOMMENDATIONS: MarketFeatureRecommendation[] = [
  {
    id: 'rec-passbook',
    title: 'Local Finance Passbook & Net Flow Summary',
    inspiredBy: 'Microsoft SMS Organizer',
    impact: 'High',
    status: 'built',
    summary: 'Automatically aggregates debits, credits, merchants, and net flow from bank SMS threads right inside the Banks tab.',
    nextStep: 'Add monthly category charts and CSV export in a future release.',
  },
  {
    id: 'rec-schedule',
    title: 'Scheduled Messages ("Send Later")',
    inspiredBy: 'WhatsApp 2026 & Beeper Plus',
    impact: 'High',
    status: 'built',
    summary: 'Queue SMS or internet chat messages for +1 min, +10 min, +1 hr, or tomorrow 9 AM with one-tap send now or cancel.',
    nextStep: 'Back with Android WorkManager so scheduled SMS fires when the app is closed.',
  },
  {
    id: 'rec-otp-clean',
    title: 'One-Tap OTP Copy & Expired Code Cleanup',
    inspiredBy: 'iOS 18 Messages & SMS Organizer',
    impact: 'High',
    status: 'built',
    summary: 'Detect verification codes immediately and remove expired OTP messages in one click to keep the inbox clutter-free.',
    nextStep: 'Add opt-in automatic 24-hour background OTP auto-deletion on Android.',
  },
  {
    id: 'rec-rich-chat',
    title: 'WhatsApp-Grade Chat Controls & Live Sync',
    inspiredBy: 'WhatsApp & Telegram',
    impact: 'High',
    status: 'built',
    summary: 'Reactions, reply/quote, star/bookmark, pin/mute/archive, photo attachments, voice notes, typing indicators, and read receipts over live WebSocket relay.',
    nextStep: 'Persist chat history in SQLite/IndexedDB with offline retry queue.',
  },
  {
    id: 'rec-phishing',
    title: 'Smishing & Suspicious Link Protection',
    inspiredBy: 'Truecaller & Google Messages',
    impact: 'High',
    status: 'built',
    summary: 'Flags shortened links, raw IP URLs, insecure HTTP bank/login links, and urgent prize/KYC lures before the user clicks.',
    nextStep: 'Integrate an optional privacy-preserving domain reputation lookup.',
  },
  {
    id: 'rec-travel-cards',
    title: 'Smart Travel, Flight & Delivery Tracking Cards',
    inspiredBy: 'Microsoft SMS Organizer',
    impact: 'High',
    status: 'built',
    summary: 'Automatically extracts PNR codes, flight/train numbers, routes, departure times, gates, and parcel tracking IDs into pinned summary cards inside conversations.',
    nextStep: 'Add live airline/courier status refresh once an external tracking API is connected.',
  },
  {
    id: 'rec-caller-id',
    title: 'Live Spam Caller ID & Auto-Block Top Spammers',
    inspiredBy: 'Truecaller (iOS 18 Live Caller ID & Android)',
    impact: 'High',
    status: 'built',
    summary: 'Labels incoming callers as Saved, Postline User, Unknown, or Suspected Spam from your block list and Spam SMS history, with one-tap Block & Decline and Auto-Block toggle.',
    nextStep: 'Wire native Android CallScreeningService and iOS CallKit Directory Extension for carrier PSTN calls.',
  },
  {
    id: 'rec-voice-transcribe',
    title: 'Voice Note Transcription & Catch-Up Summaries',
    inspiredBy: 'Beeper Plus & Apple Intelligence',
    impact: 'Medium',
    status: 'built',
    summary: 'Captures live voice-note transcripts via Web Speech API where supported and builds instant on-device Catch-Up Summaries for multi-message threads (codes, amounts, travel IDs, latest question).',
    nextStep: 'Add offline bundled Whisper model for browsers without native speech recognition.',
  },
  {
    id: 'rec-incognito',
    title: 'Incognito Read Mode & Privacy Lock',
    inspiredBy: 'Beeper Plus & WhatsApp Chat Lock',
    impact: 'Medium',
    status: 'built',
    summary: 'Read live internet chats without sending read receipts, and protect sensitive tabs (Banks, Family, OTP) with a salted SHA-256 Privacy PIN.',
    nextStep: 'Add hardware biometric unlock (Face ID / fingerprint) via Capacitor Biometric plugin on native builds.',
  },
  {
    id: 'rec-push-calls',
    title: 'Background Alerts & Native Push Ringing',
    inspiredBy: 'WhatsApp & Signal',
    impact: 'High',
    status: 'built',
    summary: 'Browser Notification API alerts you for incoming calls and live chats when Postline is minimized or in a background tab, with a built-in permission & test panel.',
    nextStep: 'Connect FCM + Android ConnectionService and APNs VoIP + iOS CallKit credentials to wake force-closed phones.',
  },
  {
    id: 'rec-pq-e2ee',
    title: 'End-to-End Encryption & Safety Numbers (PQ-Ready Roadmap)',
    inspiredBy: 'Signal Triple Ratchet / WhatsApp Hybrid E2EE',
    impact: 'Medium',
    status: 'built',
    summary: 'Live internet chats between online Postline users encrypt on-device via Web Crypto ECDH P-256 + HKDF-SHA256 + AES-GCM-256 with symmetric 30-digit Safety Numbers.',
    nextStep: 'Upgrade to hybrid post-quantum ML-KEM-768 ratchet via libsignal/WASM when native builds ship.',
  },
];

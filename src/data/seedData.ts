import { classifyMessage } from '../utils/classifier';
import type { ClassificationRule, MessageChannel, MessageThread } from '../types';

const now = Date.now();
const minsAgo = (m: number) => now - m * 60 * 1000;
const hoursAgo = (h: number) => now - h * 60 * 60 * 1000;
const daysAgo = (d: number) => now - d * 24 * 60 * 60 * 1000;

export const INITIAL_CUSTOM_RULES: ClassificationRule[] = [
  {
    id: 'rule-builtin-otp',
    label: 'Verification & Login Codes',
    matchType: 'keyword',
    pattern: 'OTP, verification code, security code, login code',
    targetCategory: 'otp',
    enabled: true,
    builtIn: true,
  },
  {
    id: 'rule-builtin-bank',
    label: 'Bank & Card Transactions',
    matchType: 'keyword',
    pattern: 'debited, credited, UPI, available balance, A/C',
    targetCategory: 'bank',
    enabled: true,
    builtIn: true,
  },
  {
    id: 'rule-builtin-spam',
    label: 'Phishing & Scam Protection',
    matchType: 'keyword',
    pattern: 'KYC expired, lottery, claim reward, shortened links',
    targetCategory: 'spam',
    enabled: true,
    builtIn: true,
  },
  {
    id: 'rule-custom-rent',
    label: 'Landlord rent receipts',
    matchType: 'keyword',
    pattern: 'rent receipt',
    targetCategory: 'bank',
    enabled: true,
  },
];

interface RawThreadSeed {
  id: string;
  senderName: string;
  senderHandle: string;
  channel: MessageChannel;
  avatarUrl?: string;
  isGroup?: boolean;
  relationship?: 'family' | 'friend';
  unreadCount: number;
  messages: Array<{
    id: string;
    text: string;
    timestamp: number;
    direction: 'incoming' | 'outgoing';
    channel?: MessageChannel;
    status?: 'sent' | 'delivered' | 'read';
  }>;
}

const RAW_SEED_THREADS: RawThreadSeed[] = [
  {
    id: 't-mom',
    senderName: 'Mom',
    senderHandle: '+1 415 555 0102',
    channel: 'chat',
    avatarUrl: '/src/assets/images/avatar_mom_family_1798693368758.jpg',
    relationship: 'family',
    unreadCount: 1,
    messages: [
      {
        id: 'm-mom-1',
        text: 'Reached home safely after the market run.',
        timestamp: hoursAgo(4),
        direction: 'incoming',
      },
      {
        id: 'm-mom-2',
        text: 'Glad to hear! Do you want me to pick up anything for Sunday lunch?',
        timestamp: hoursAgo(3.5),
        direction: 'outgoing',
        status: 'read',
      },
      {
        id: 'm-mom-3',
        text: 'Just bring fresh sourdough and mangoes if you pass by the bakery. Dinner starts at 6.',
        timestamp: minsAgo(14),
        direction: 'incoming',
      },
    ],
  },
  {
    id: 't-otp-google',
    senderName: 'Google Auth',
    senderHandle: '22000',
    channel: 'sms',
    unreadCount: 1,
    messages: [
      {
        id: 'm-otp-1',
        text: 'Your Google verification code is 849201. Valid for 10 minutes. Do not share this code with anyone.',
        timestamp: minsAgo(3),
        direction: 'incoming',
      },
    ],
  },
  {
    id: 't-chase',
    senderName: 'Chase Alerts',
    senderHandle: '24273',
    channel: 'sms',
    unreadCount: 1,
    messages: [
      {
        id: 'm-bank-1',
        text: 'Alert: $126.40 debited from card ending 4921 at Whole Foods Market on Dec 29. Avl bal $3,842.15.',
        timestamp: daysAgo(1),
        direction: 'incoming',
      },
      {
        id: 'm-bank-2',
        text: 'Alert: $48.75 debited from card ending 4921 at Blue Bottle Coffee on Dec 30. Avl bal $3,793.40.',
        timestamp: minsAgo(28),
        direction: 'incoming',
      },
    ],
  },
  {
    id: 't-rohan',
    senderName: 'Rohan Kulkarni',
    senderHandle: '@rohan.k',
    channel: 'chat',
    avatarUrl: '/src/assets/images/avatar_friend_rohan_1798693370029.jpg',
    relationship: 'friend',
    unreadCount: 2,
    messages: [
      {
        id: 'm-rohan-1',
        text: 'Hey, are we still on for badminton on Saturday morning?',
        timestamp: hoursAgo(2),
        direction: 'incoming',
      },
      {
        id: 'm-rohan-2',
        text: 'I booked court 3 from 9 to 10:30. Bringing extra shuttles.',
        timestamp: minsAgo(42),
        direction: 'incoming',
      },
    ],
  },
  {
    id: 't-sister',
    senderName: 'Elena',
    senderHandle: '+1 415 555 0149',
    channel: 'chat',
    avatarUrl: '/src/assets/images/avatar_sister_family_1798693370754.jpg',
    relationship: 'family',
    unreadCount: 0,
    messages: [
      {
        id: 'm-sis-1',
        text: 'Sent you the flight itinerary for the New Year trip.',
        timestamp: hoursAgo(6),
        direction: 'incoming',
      },
      {
        id: 'm-sis-2',
        text: 'Got it! I will grab the airport cab around 4:15 PM.',
        timestamp: hoursAgo(5.5),
        direction: 'outgoing',
        status: 'read',
      },
    ],
  },
  {
    id: 't-hdfc',
    senderName: 'HDFC Bank',
    senderHandle: 'VM-HDFCBK',
    channel: 'sms',
    unreadCount: 0,
    messages: [
      {
        id: 'm-hdfc-1',
        text: 'Your A/C XX8842 is credited with INR 45,000.00 via NEFT from Acme Studio on Dec 30. Avl bal INR 1,82,450.00.',
        timestamp: hoursAgo(5),
        direction: 'incoming',
      },
    ],
  },
  {
    id: 't-maya',
    senderName: 'Maya Chen',
    senderHandle: '+1 650 555 0171',
    channel: 'sms',
    avatarUrl: '/src/assets/images/avatar_friend_maya_1798693369607.jpg',
    relationship: 'friend',
    unreadCount: 0,
    messages: [
      {
        id: 'm-maya-1',
        text: 'Left my charger at your place yesterday — no rush, can grab it next week!',
        timestamp: daysAgo(1),
        direction: 'incoming',
      },
      {
        id: 'm-maya-2',
        text: 'Found it next to the desk! Keeping it safe for you.',
        timestamp: daysAgo(1) + 900000,
        direction: 'outgoing',
        status: 'delivered',
      },
    ],
  },
  {
    id: 't-otp-github',
    senderName: 'GitHub',
    senderHandle: 'GITHUB',
    channel: 'sms',
    unreadCount: 0,
    messages: [
      {
        id: 'm-gh-1',
        text: 'Use verification code 519304 to sign in to your GitHub account. Valid for 5 minutes.',
        timestamp: hoursAgo(3),
        direction: 'incoming',
      },
    ],
  },
  {
    id: 't-flight-ua',
    senderName: 'United Airlines',
    senderHandle: '26266',
    channel: 'sms',
    unreadCount: 1,
    messages: [
      {
        id: 'm-ua-1',
        text: 'Flight UA 892 SFO to DEL confirmed. PNR: H7K2QP. Departs at 7:45 PM, Gate G12. Status: on time.',
        timestamp: minsAgo(22),
        direction: 'incoming',
      },
    ],
  },
  {
    id: 't-fedex',
    senderName: 'FedEx Alerts',
    senderHandle: '48773',
    channel: 'sms',
    unreadCount: 0,
    messages: [
      {
        id: 'm-fx-1',
        text: 'FedEx package tracking ID 789456123012 is out for delivery today by 6:00 PM.',
        timestamp: hoursAgo(2),
        direction: 'incoming',
      },
    ],
  },
  {
    id: 't-promo-nordic',
    senderName: 'Nordic Roast',
    senderHandle: '77410',
    channel: 'sms',
    unreadCount: 0,
    messages: [
      {
        id: 'm-promo-1',
        text: 'Winter Flash Sale: flat 30% off whole bean subscriptions with free shipping. Reply STOP to unsubscribe.',
        timestamp: hoursAgo(9),
        direction: 'incoming',
      },
    ],
  },
  {
    id: 't-spam-kyc',
    senderName: '+1 800 555 0199',
    senderHandle: '+18005550199',
    channel: 'sms',
    unreadCount: 1,
    messages: [
      {
        id: 'm-spam-1',
        text: 'URGENT: Your KYC expired and account will be blocked today! Click here to claim verification at https://bit.ly/acct-verify-99',
        timestamp: minsAgo(55),
        direction: 'incoming',
      },
    ],
  },
  {
    id: 't-spam-prize',
    senderName: '+44 7700 900412',
    senderHandle: '+447700900412',
    channel: 'sms',
    unreadCount: 0,
    messages: [
      {
        id: 'm-spam-2',
        text: 'Congratulations winner! You won a lottery jackpot cash bonus of $25,000. Claim your reward now: https://tinyurl.com/win25k',
        timestamp: daysAgo(2),
        direction: 'incoming',
      },
    ],
  },
  {
    id: 't-other-unsaved',
    senderName: '+1 415 555 0194',
    senderHandle: '+14155550194',
    channel: 'sms',
    unreadCount: 1,
    messages: [
      {
        id: 'm-other-1',
        text: 'Hi, is this still available? Got your number from the neighborhood board.',
        timestamp: minsAgo(36),
        direction: 'incoming',
      },
    ],
  },
];

export function buildSeedThreads(rules: ClassificationRule[] = INITIAL_CUSTOM_RULES): MessageThread[] {
  return RAW_SEED_THREADS.map((raw) => {
    const isSavedContact = raw.relationship === 'family' || raw.relationship === 'friend';
    const classifiedMessages = raw.messages.map((m) => {
      if (m.direction !== 'incoming') {
        return { ...m, channel: m.channel ?? raw.channel };
      }
      const res = classifyMessage({
        senderName: raw.senderName,
        senderHandle: raw.senderHandle,
        text: m.text,
        relationship: raw.relationship,
        isSavedContact,
        customRules: rules,
      });
      return { ...m, channel: m.channel ?? raw.channel, meta: res.meta };
    });

    const latestIncoming = [...classifiedMessages].reverse().find((m) => m.direction === 'incoming')!;
    const threadRes = classifyMessage({
      senderName: raw.senderName,
      senderHandle: raw.senderHandle,
      text: latestIncoming.text,
      relationship: raw.relationship,
      isSavedContact,
      customRules: rules,
    });

    return {
      id: raw.id,
      senderName: raw.senderName,
      senderHandle: raw.senderHandle,
      channel: raw.channel,
      category: threadRes.category,
      classificationReason: threadRes.meta.reason,
      categoryLockedByRule: Boolean(threadRes.meta.matchedRuleId),
      avatarUrl: raw.avatarUrl,
      isGroup: raw.isGroup,
      relationship: raw.relationship,
      isSavedContact,
      unreadCount: raw.unreadCount,
      messages: classifiedMessages,
    };
  });
}

export interface SimulatorPreset {
  id: string;
  label: string;
  senderName: string;
  senderHandle: string;
  channel: MessageChannel;
  text: string;
}

export const SIMULATOR_PRESETS: SimulatorPreset[] = [
  {
    id: 'preset-otp',
    label: 'OTP Code',
    senderName: 'Stripe Verify',
    senderHandle: '28104',
    channel: 'sms',
    text: 'Your Stripe security code is 603418. Valid for 10 minutes. Do not share this code.',
  },
  {
    id: 'preset-bank',
    label: 'Bank Debit',
    senderName: 'ICICI Alerts',
    senderHandle: 'AX-ICICIB',
    channel: 'sms',
    text: 'INR 1,249.00 debited from A/C XX3310 via UPI to Swiggy on Dec 30. Avl bal INR 64,812.40.',
  },
  {
    id: 'preset-spam',
    label: 'Phishing Scam',
    senderName: '+1 888 555 0140',
    senderHandle: '+18885550140',
    channel: 'sms',
    text: 'Account will be suspended! KYC expired — update immediately at https://bit.ly/fake-bank-kyc to avoid lock.',
  },
  {
    id: 'preset-chat',
    label: 'Friend Chat',
    senderName: 'Daniel Park',
    senderHandle: '@daniel.p',
    channel: 'chat',
    text: 'Landing at SFO around 7pm tonight. Free to catch up for ramen?',
  },
];

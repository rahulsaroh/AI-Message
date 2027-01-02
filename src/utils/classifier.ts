import type {
  BuiltInCategory,
  ClassificationMeta,
  ClassificationRule,
  CustomGroup,
  CustomGroupId,
  MessageCategory,
} from '../types';

export interface ClassifyInput {
  senderName: string;
  senderHandle: string;
  text: string;
  relationship?: 'family' | 'friend';
  isSavedContact?: boolean;
  customRules?: ClassificationRule[];
}

export interface ClassifyResult {
  category: MessageCategory;
  meta: ClassificationMeta;
}

export const BUILT_IN_CATEGORIES: BuiltInCategory[] = [
  'otp',
  'family',
  'friends',
  'others',
  'bank',
  'promo',
  'spam',
];

export const CATEGORY_LABELS: Record<BuiltInCategory, string> = {
  otp: 'OTP',
  family: 'Family',
  friends: 'Friends',
  others: 'Others',
  bank: 'Banks',
  promo: 'Company & Promo',
  spam: 'Spam',
};

export const CATEGORY_DESCRIPTIONS: Record<BuiltInCategory, string> = {
  otp: 'One-time login codes and verification pins',
  family: 'Contacts moved from Friends stay here permanently',
  friends: 'Saved contacts stored in your phone',
  others: 'Unsaved numbers and other personal messages',
  bank: 'Card charges, UPI transfers, deposits, and balances',
  promo: 'Company updates, deliveries, flights, and promotions',
  spam: 'Suspected phishing links, scams, and cold blasts',
};

export function isCustomGroupId(value: string): value is CustomGroupId {
  return value.startsWith('custom:');
}

export function getCategoryLabel(
  category: MessageCategory,
  customGroups: CustomGroup[] = []
): string {
  if (Object.prototype.hasOwnProperty.call(CATEGORY_LABELS, category)) {
    return CATEGORY_LABELS[category as BuiltInCategory];
  }
  const found = customGroups.find((g) => g.id === category);
  return found ? found.name : 'Custom group';
}

export function getAllCategoryIds(customGroups: CustomGroup[] = []): MessageCategory[] {
  return [...BUILT_IN_CATEGORIES, ...customGroups.map((g) => g.id)];
}

const SPAM_PATTERNS: Array<{ regex: RegExp; label: string }> = [
  { regex: /\b(won|winner|lottery|prize|jackpot|claim your reward|cash bonus)\b/i, label: 'Prize or lottery claim' },
  { regex: /\b(kyc\s*(expired|suspended|blocked|update immediately)|account will be (blocked|suspended)|verify now to avoid)\b/i, label: 'Urgent account threat' },
  { regex: /\b(click here to claim|urgent action required|limited time gift|free iphone|earn \$?\d+\s*\/?\s*(day|hour))\b/i, label: 'High-pressure lure' },
  { regex: /\b(bit\.ly|tinyurl\.com|rb\.gy|cutt\.ly|shorturl\.at)\/\S+/i, label: 'Shortened link' },
  { regex: /\b(pre-?approved loan|instant loan|crypto doubling|guaranteed return)\b/i, label: 'Unsolicited financial offer' },
];

const OTP_KEYWORD_REGEX = /\b(otp|one[- ]time\s*(password|passcode|code|pin)|verification\s*code|security\s*code|login\s*code|auth(entication)?\s*code|use\s+code|is\s+your\s+code|don'?t\s+share\s+this\s+code|do\s+not\s+share)\b/i;
const OTP_CODE_REGEX = /(?:\b(?:code|otp|pin|password|passcode)[:\s-]*(\d{4,8})\b|\b(\d{4,8})\b(?=\s+(?:is your|expires|to verify|for login)))/i;
const FALLBACK_OTP_DIGITS = /\b(\d{4,8})\b/;
const OTP_EXPIRY_REGEX = /\b(?:valid\s+for|expires?\s+in)\s+(\d{1,2})\s*(?:min|mins|minutes?)\b/i;

const BANK_KEYWORD_REGEX = /\b(debited|credited|withdrawn|deposited|transaction|upi|imps|neft|rtgs|spent on card|purchase at|avl\.?\s*bal|available balance|a\/c|acct|account\s+(?:ending|xx|\*+)|stmt|statement|emi\s+due|payment\s+received|wire transfer|direct deposit)\b/i;
const BANK_AMOUNT_REGEX = /(?:(?:USD|INR|EUR|GBP|Rs\.?|₹|\$|€|£)\s*([0-9][0-9,]*(?:\.\d{1,2})?))/i;
const BANK_ACCOUNT_REGEX = /(?:xx|x{2,}|\*{2,}|ending\s+(?:in\s+)?|a\/c\s+)(\d{3,4})\b/i;
const BANK_MERCHANT_REGEX = /\b(?:at|to|from)\s+([A-Z][A-Za-z0-9 &.'-]{2,32}?)(?=\s+(?:on|via|ref|using|for)\b|[.,]|$)/;

const PROMO_REGEX = /\b(sale|discount|%\s*off|flat\s+\d+%|coupon|promo\s*code|limited\s+offer|deal\s+of\s+the\s+day|flash\s+sale|free\s+shipping|order\s+shipped|out\s+for\s+delivery|delivered today|unsubscribe|reply\s+stop)\b/i;

const COMPANY_UPDATE_REGEX = /\b(flight|pnr|boarding|gate\s+[a-z0-9]+|booking\s+(?:confirmed|id)|tracking\s+(?:id|no|number)|package|parcel|courier|shipped|delivery|appointment|reminder|invoice|receipt|bill\s+(?:generated|due|amount)|recharge|plan\s+(?:expires|expiring|activated)|subscription|policy|ticket|support\s+team|customer\s+care|dear\s+customer|do\s+not\s+reply|no-?reply|status:\s*on\s*time|confirmed\.|scheduled\s+for)\b/i;

const FAMILY_NAMES_REGEX = /\b(mom|mum|mother|dad|father|sister|brother|bro|sis|aunt|uncle|grandma|grandpa|home group|family)\b/i;

export function isBusinessSenderId(senderHandle: string): boolean {
  const trimmed = senderHandle.trim();
  if (!trimmed || trimmed.startsWith('@')) return false;
  // Standard personal phone numbers (7+ digits, optionally with +, spaces, dashes, parens)
  const digitsOnly = trimmed.replace(/\D/g, '');
  if (/^[\d\s+\-().]+$/.test(trimmed)) {
    return digitsOnly.length > 0 && digitsOnly.length <= 6;
  }
  // Alphanumeric SMS header / brand sender ID (e.g. VM-HDFCBK, AD-AIRTEL, ZOMATO, GITHUB)
  return /^[A-Za-z0-9_-]{3,15}$/.test(trimmed) && /[A-Za-z]/.test(trimmed);
}

export function extractOtpCode(text: string): string | undefined {
  const structured = text.match(OTP_CODE_REGEX);
  if (structured) {
    return structured[1] || structured[2];
  }
  if (OTP_KEYWORD_REGEX.test(text)) {
    const fallback = text.match(FALLBACK_OTP_DIGITS);
    return fallback ? fallback[1] : undefined;
  }
  return undefined;
}

export function extractBankDetails(text: string): Pick<ClassificationMeta, 'transactionType' | 'amount' | 'accountLast4' | 'merchant'> {
  const lower = text.toLowerCase();
  const isCredit = /\b(credited|deposited|refund|received|cashback|salary|direct deposit)\b/.test(lower) && !/\b(debited|withdrawn|spent|charged)\b/.test(lower);
  const transactionType: 'debit' | 'credit' = isCredit ? 'credit' : 'debit';

  const amountMatch = text.match(BANK_AMOUNT_REGEX);
  let amount: string | undefined;
  if (amountMatch) {
    const rawPrefix = amountMatch[0].slice(0, amountMatch[0].length - amountMatch[1].length).trim();
    const needsSpace = /[A-Za-z.]$/.test(rawPrefix);
    amount = needsSpace ? `${rawPrefix} ${amountMatch[1]}` : `${rawPrefix}${amountMatch[1]}`;
  }

  const accountMatch = text.match(BANK_ACCOUNT_REGEX);
  const accountLast4 = accountMatch ? accountMatch[1] : undefined;

  const merchantMatch = text.match(BANK_MERCHANT_REGEX);
  const merchant = merchantMatch ? merchantMatch[1].trim() : undefined;

  return { transactionType, amount, accountLast4, merchant };
}

function extractComparableDigits(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

function compactAlphaNum(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function senderMatchesPattern(
  senderName: string,
  senderHandle: string,
  rawPattern: string
): boolean {
  const pattern = rawPattern.trim().toLowerCase();
  if (!pattern) return false;

  const combined = `${senderName} ${senderHandle}`.toLowerCase();
  if (combined.includes(pattern)) return true;

  const patternDigits = extractComparableDigits(pattern);
  const hasOnlyPhoneChars = /^[\d\s+\-().]+$/.test(pattern);
  if (hasOnlyPhoneChars && patternDigits.length >= 7) {
    const handleDigits = extractComparableDigits(senderHandle);
    if (handleDigits && handleDigits === patternDigits) return true;
  }

  const compactPattern = compactAlphaNum(pattern);
  if (compactPattern.length >= 4 && !hasOnlyPhoneChars) {
    const compactHandle = compactAlphaNum(senderHandle);
    const compactName = compactAlphaNum(senderName);
    if (compactHandle && (compactHandle === compactPattern || compactHandle.includes(compactPattern))) {
      return true;
    }
    if (compactName && compactName === compactPattern) {
      return true;
    }
  }

  return false;
}

export function upsertSenderAutoRouteRule(
  rules: ClassificationRule[],
  params: {
    senderName: string;
    senderHandle: string;
    targetCategory: MessageCategory;
    groupLabel: string;
    ruleId?: string;
  }
): ClassificationRule[] {
  const handle = params.senderHandle.trim();
  const patternKey = handle.toLowerCase();
  const handleDigits = extractComparableDigits(handle);
  const isPhone = /^[\d\s+\-().]+$/.test(handle) && handleDigits.length >= 7;

  const remaining = rules.filter((r) => {
    if (r.matchType !== 'sender') return true;
    const rp = r.pattern.trim().toLowerCase();
    if (rp === patternKey) return false;
    if (isPhone && /^[\d\s+\-().]+$/.test(rp) && extractComparableDigits(rp) === handleDigits) {
      return false;
    }
    return true;
  });

  const existing = rules.find((r) => {
    if (r.matchType !== 'sender') return false;
    const rp = r.pattern.trim().toLowerCase();
    if (rp === patternKey) return true;
    if (isPhone && /^[\d\s+\-().]+$/.test(rp) && extractComparableDigits(rp) === handleDigits) {
      return true;
    }
    return false;
  });

  const nextRule: ClassificationRule = {
    id: existing?.id ?? params.ruleId ?? `rule-${Date.now()}`,
    label: `Always group ${params.senderName} in ${params.groupLabel}`,
    matchType: 'sender',
    pattern: handle,
    targetCategory: params.targetCategory,
    enabled: true,
    builtIn: false,
  };

  return [nextRule, ...remaining];
}

export function classifyMessage(input: ClassifyInput): ClassifyResult {
  const { senderName, senderHandle, text, relationship, isSavedContact, customRules = [] } = input;
  const normalizedText = text.toLowerCase();

  // 1. Custom sender override rules always win (e.g. user moved or dragged a thread manually)
  for (const rule of customRules) {
    if (!rule.enabled || rule.matchType !== 'sender') continue;
    if (senderMatchesPattern(senderName, senderHandle, rule.pattern)) {
      const bankMeta = rule.targetCategory === 'bank' ? extractBankDetails(text) : {};
      const otpCode = rule.targetCategory === 'otp' ? extractOtpCode(text) : undefined;
      return {
        category: rule.targetCategory,
        meta: {
          ...bankMeta,
          ...(otpCode ? { otpCode } : {}),
          matchedRuleId: rule.id,
          reason: `Matched sender rule "${rule.pattern}"`,
          confidence: 'high',
        },
      };
    }
  }

  // 2. Custom keyword rules
  for (const rule of customRules) {
    if (!rule.enabled || rule.matchType !== 'keyword') continue;
    const pattern = rule.pattern.trim().toLowerCase();
    if (!pattern) continue;
    if (normalizedText.includes(pattern)) {
      const bankMeta = rule.targetCategory === 'bank' ? extractBankDetails(text) : {};
      const otpCode = rule.targetCategory === 'otp' ? extractOtpCode(text) : undefined;
      return {
        category: rule.targetCategory,
        meta: {
          ...bankMeta,
          ...(otpCode ? { otpCode } : {}),
          matchedRuleId: rule.id,
          reason: `Matched keyword rule "${rule.pattern}"`,
          confidence: 'high',
        },
      };
    }
  }

  // 3. Spam / Phishing signals
  const spamSignals: string[] = [];
  for (const check of SPAM_PATTERNS) {
    if (check.regex.test(text)) {
      spamSignals.push(check.label);
    }
  }
  if (spamSignals.length >= 2 || (spamSignals.length === 1 && /bit\.ly|tinyurl|lottery|jackpot|kyc\s*(expired|suspended)/i.test(text))) {
    return {
      category: 'spam',
      meta: {
        spamSignals,
        reason: `Flagged: ${spamSignals.slice(0, 2).join(', ')}`,
        confidence: spamSignals.length >= 2 ? 'high' : 'medium',
      },
    };
  }

  // 4. OTP / Verification codes
  if (OTP_KEYWORD_REGEX.test(text)) {
    const otpCode = extractOtpCode(text);
    if (otpCode) {
      const expiryMatch = text.match(OTP_EXPIRY_REGEX);
      return {
        category: 'otp',
        meta: {
          otpCode,
          otpExpiresInMinutes: expiryMatch ? Number(expiryMatch[1]) : undefined,
          reason: `Detected verification code ${otpCode}`,
          confidence: 'high',
        },
      };
    }
  }

  // 5. Bank transactions & statements
  if (BANK_KEYWORD_REGEX.test(text)) {
    const bankDetails = extractBankDetails(text);
    return {
      category: 'bank',
      meta: {
        ...bankDetails,
        reason: bankDetails.amount
          ? `${bankDetails.transactionType === 'credit' ? 'Credit' : 'Debit'} alert (${bankDetails.amount})`
          : 'Matched banking transaction pattern',
        confidence: bankDetails.amount ? 'high' : 'medium',
      },
    };
  }

  // 6. Family contacts (explicitly moved or labeled saved contacts)
  if (relationship === 'family' || (isSavedContact !== false && FAMILY_NAMES_REGEX.test(senderName))) {
    return {
      category: 'family',
      meta: {
        reason: relationship === 'family' ? 'Moved to Family permanently' : 'Matched family contact label',
        confidence: 'high',
      },
    };
  }

  // 7. Company & Promo (offers, deliveries, flights, service alerts, and business sender IDs)
  const isPromo = PROMO_REGEX.test(text);
  const isCompanyUpdate = COMPANY_UPDATE_REGEX.test(text);
  const isBusinessSender = !isSavedContact && relationship !== 'friend' && isBusinessSenderId(senderHandle);
  if (isPromo || (!isSavedContact && relationship !== 'friend' && (isCompanyUpdate || isBusinessSender))) {
    return {
      category: 'promo',
      meta: {
        reason: isPromo
          ? 'Matched promotional or delivery keywords'
          : isCompanyUpdate
          ? 'Matched company or service update'
          : 'Detected company sender ID',
        confidence: isPromo || isCompanyUpdate ? 'high' : 'medium',
      },
    };
  }

  // 8. Friends (strictly saved contacts from your phone)
  if (isSavedContact === true || relationship === 'friend') {
    return {
      category: 'friends',
      meta: {
        reason: 'Saved contact in your phone',
        confidence: 'high',
      },
    };
  }

  // 9. Others (unsaved numbers & other personal messages)
  return {
    category: 'others',
    meta: {
      reason: 'Unsaved number — not in your contacts',
      confidence: 'medium',
    },
  };
}

const KEYWORD_STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'your', 'you', 'are', 'was',
  'were', 'has', 'have', 'had', 'not', 'but', 'all', 'can', 'will', 'just', 'into',
  'out', 'about', 'our', 'been', 'please', 'thanks', 'thank', 'dear', 'hello', 'hey',
  'hi', 'today', 'tomorrow', 'yesterday', 'now', 'here', 'there', 'when', 'where',
  'what', 'which', 'how', 'who', 'more', 'very', 'only', 'also', 'may', 'its', 'use',
  'using', 'via', 'per', 'get', 'got', 'see', 'sent', 'sms', 'msg', 'message',
]);

export function extractSuggestedKeyword(text: string): string {
  const safe = (typeof text === 'string' ? text : '')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\b\d+\b/g, ' ')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .trim();
  if (!safe) return '';

  const tokens = safe
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !KEYWORD_STOP_WORDS.has(t.toLowerCase()));

  if (tokens.length === 0) {
    const fallback = safe.split(/\s+/).find((t) => t.length >= 2);
    return fallback ? fallback.toLowerCase() : '';
  }

  return tokens.slice(0, 2).join(' ').toLowerCase();
}

export interface TravelDeliveryInfo {
  kind: 'flight' | 'train' | 'delivery';
  carrier?: string;
  code?: string; // Flight number, train number, or tracking number
  pnr?: string;
  route?: string; // e.g. SFO → DEL
  time?: string;
  gateOrPlatform?: string;
  status?: string;
}

const FLIGHT_RE = /\b(UA|AA|DL|BA|AI|6E|EK|LH|SQ|UK|AF|KL)\s*-?\s*(\d{2,4})\b/i;
const TRAIN_RE = /\b(?:train|amtrak|rajdhani|shatabdi|vande bharat)\s*(?:#|no\.?\s*)?(\d{3,6})\b/i;
const PNR_RE = /\b(?:PNR|booking ref|confirmation(?:\s+code)?|record locator)[:\s#-]*([A-Z0-9]{5,8})\b/i;
const ROUTE_RE = /\b([A-Z]{3})\s*(?:->|→|to|-)\s*([A-Z]{3})\b/;
const TIME_RE = /\b(?:departs?|departure|boarding|etd|arrives?)\s*(?:at\s*)?(\d{1,2}:\d{2}\s*(?:AM|PM)?)\b/i;
const GATE_RE = /\b(?:gate|platform|pf)\s*[:#]?\s*([A-Z]?\d{1,3}[A-Z]?)\b/i;
const TRACKING_RE = /\b(?:tracking(?:\s*(?:id|no|number|#))?|awb)[:\s#-]*([A-Z0-9]{8,22})\b/i;
const COURIER_RE = /\b(FedEx|UPS|DHL|USPS|Amazon|BlueDart|Delhivery|Royal Mail)\b/i;
const DELIVERY_STATUS_RE = /\b(out for delivery|delivered|in transit|dispatched|delayed|on time|boarding|shipped)\b/i;
const NOT_ROUTE_WORDS = new Set(['FOR', 'THE', 'AND', 'VIA', 'OTP', 'KYC', 'USD', 'INR', 'EUR', 'GBP', 'PIN', 'SMS', 'NOT', 'NOW']);

export function extractTravelDeliveryDetails(text: string, senderName = ''): TravelDeliveryInfo | null {
  if (!text) return null;
  const combined = `${senderName} ${text}`;

  const flightMatch = text.match(FLIGHT_RE);
  const pnrMatch = text.match(PNR_RE);
  const trainMatch = text.match(TRAIN_RE);
  const trackingMatch = text.match(TRACKING_RE);
  const courierMatch = combined.match(COURIER_RE);
  const statusMatch = text.match(DELIVERY_STATUS_RE);

  // Flight card
  if (flightMatch || (pnrMatch && /\b(flight|airline|airways|boarding|gate|terminal|airport)\b/i.test(combined))) {
    const routeMatch = text.match(ROUTE_RE);
    const route =
      routeMatch && !NOT_ROUTE_WORDS.has(routeMatch[1]) && !NOT_ROUTE_WORDS.has(routeMatch[2])
        ? `${routeMatch[1]} → ${routeMatch[2]}`
        : undefined;
    const timeMatch = text.match(TIME_RE);
    const gateMatch = text.match(GATE_RE);
    return {
      kind: 'flight',
      carrier: senderName.trim() || undefined,
      code: flightMatch ? `${flightMatch[1].toUpperCase()} ${flightMatch[2]}` : undefined,
      pnr: pnrMatch ? pnrMatch[1].toUpperCase() : undefined,
      route,
      time: timeMatch ? timeMatch[1].toUpperCase() : undefined,
      gateOrPlatform: gateMatch ? `Gate ${gateMatch[1].toUpperCase()}` : undefined,
      status: statusMatch ? statusMatch[1] : undefined,
    };
  }

  // Train card
  if (trainMatch) {
    const timeMatch = text.match(TIME_RE);
    const gateMatch = text.match(GATE_RE);
    return {
      kind: 'train',
      carrier: senderName.trim() || undefined,
      code: `Train ${trainMatch[1]}`,
      pnr: pnrMatch ? pnrMatch[1].toUpperCase() : undefined,
      time: timeMatch ? timeMatch[1].toUpperCase() : undefined,
      gateOrPlatform: gateMatch ? `Platform ${gateMatch[1].toUpperCase()}` : undefined,
      status: statusMatch ? statusMatch[1] : undefined,
    };
  }

  // Parcel / Delivery card
  if (trackingMatch || (courierMatch && /\b(parcel|package|delivery|shipped|order|tracking|dispatched)\b/i.test(combined))) {
    return {
      kind: 'delivery',
      carrier: courierMatch ? courierMatch[1] : senderName.trim() || undefined,
      code: trackingMatch ? trackingMatch[1].toUpperCase() : undefined,
      status: statusMatch ? statusMatch[1] : undefined,
    };
  }

  return null;
}

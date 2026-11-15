export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const MAX_CENTS = 9_000_000_000_000;
export function moneyToCents(value, field = 'Amount') {
  const input = String(value ?? '').trim();
  if (!/^(?:0|[1-9]\d{0,10})(?:\.\d{1,2})?$/.test(input)) {
    throw new HttpError(400, `${field} must be a positive USD amount with at most two decimals.`);
  }
  const [whole, fraction = ''] = input.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > MAX_CENTS) {
    throw new HttpError(400, `${field} must be greater than zero and at most $90,000,000,000.`);
  }
  return cents;
}

export function requiredText(value, label, max) {
  const text = String(value ?? '').trim();
  if (!text || text.length > max) throw new HttpError(400, `${label} must be 1–${max} characters.`);
  return text;
}

export function imageUrl(value) {
  const url = requiredText(value, 'Image', 200);
  if (url === '/demo-camera.svg' || /^\/images\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$/i.test(url)) return url;
  throw new HttpError(400, 'Upload a PNG, JPEG, or WebP image before creating the auction.');
}

export function closingDate(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.valueOf()) || date.valueOf() <= Date.now()) {
    throw new HttpError(400, 'Closing time must be in the future.');
  }
  return date;
}

export function positiveId(value) {
  if (!/^[1-9]\d*$/.test(String(value))) throw new HttpError(400, 'Invalid auction ID.');
  return String(value);
}

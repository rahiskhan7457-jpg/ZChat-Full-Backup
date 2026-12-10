// Device contacts sync via the Contact Picker API (Chrome/Android), with the
// contacts-file upload kept as a fallback for browsers without it.
// Only names + numbers are read; nothing is uploaded except for matching,
// and the server never returns phone numbers.

export interface DeviceContact {
  name: string;
  numbers: string[];
}

interface ContactPickerCapableNavigator extends Navigator {
  contacts?: {
    select: (props: string[], opts?: { multiple?: boolean }) => Promise<Array<Pick<DeviceContact, 'name'> & { tel: string[] }>>;
  };
}

export function isContactPickerAvailable(): boolean {
  return 'contacts' in navigator && typeof (navigator as ContactPickerCapableNavigator).contacts?.select === 'function';
}

// Read contacts straight from the phone (requests permission implicitly)
export async function pickDeviceContacts(): Promise<DeviceContact[]> {
  const nav = navigator as ContactPickerCapableNavigator;
  if (!nav.contacts) throw new Error('Contact Picker not supported');
  const picked = await nav.contacts.select(['name', 'tel'], { multiple: true });
  return picked
    .filter(c => c.tel && c.tel.length > 0)
    .map(c => ({
      name: (c.name && c.name[0]) || '',
      numbers: c.tel,
    }));
}

// Fallback: parse a .vcf / .txt contacts file
export async function parseContactsFile(file: File): Promise<DeviceContact[]> {
  const text = await file.text().catch(() => '');
  const contacts: DeviceContact[] = [];

  if (text.includes('BEGIN:VCARD')) {
    const cards = text.split(/END:VCARD/i);
    for (const card of cards) {
      const nameMatch = card.match(/FN[^:]*:(.+)/i) || card.match(/N[^:;]*:([^;\r\n]+)/i);
      const numbers = [...card.matchAll(/TEL[^:]*:(.+)/gi)]
        .map(m => m[1].trim())
        .filter(Boolean);
      if (numbers.length > 0) contacts.push({ name: nameMatch?.[1]?.trim() ?? '', numbers });
    }
    return contacts;
  }

  // Plain text "Name 1234567890" per line
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^(.*?)[\s:]+(\+?[\d][\d\s\-()]{7,}\d)\s*$/);
    if (m) contacts.push({ name: m[1].trim(), numbers: [m[2].trim()] });
  }
  return contacts;
}

export function normalizePhone(n: string): string {
  const digits = n.replace(/[^\d+]/g, '');
  return digits.startsWith('+') ? digits : `+${digits}`;
}

export function collectPhones(contacts: DeviceContact[]): string[] {
  const phones = new Set<string>();
  for (const c of contacts) for (const n of c.numbers) phones.add(normalizePhone(n));
  return [...phones].slice(0, 500);
}

const CONTACTS_KEY = 'zchat-contacts';

// Save the synced directory locally so friend search can match by saved name
export function saveContactsLocally(contacts: DeviceContact[]): void {
  try {
    const existing = loadLocalContacts();
    const byPhone = new Map<string, string>();
    for (const c of existing) for (const n of c.numbers) byPhone.set(normalizePhone(n), c.name);
    for (const c of contacts) for (const n of c.numbers) {
      const key = normalizePhone(n);
      if (!byPhone.has(key) || !byPhone.get(key)) byPhone.set(key, c.name);
    }
    const merged: DeviceContact[] = [];
    const seen = new Set<string>();
    for (const [phone, name] of byPhone) {
      if (seen.has(phone)) continue;
      seen.add(phone);
      merged.push({ name, numbers: [phone] });
    }
    localStorage.setItem(CONTACTS_KEY, JSON.stringify(merged));
  } catch { /* storage full or unavailable */ }
}

export function loadLocalContacts(): DeviceContact[] {
  try {
    const raw = localStorage.getItem(CONTACTS_KEY);
    return raw ? (JSON.parse(raw) as DeviceContact[]) : [];
  } catch {
    return [];
  }
}

// Look up a ZChat user's display name from the locally saved directory by phone.
// Phone numbers themselves are never stored on profiles, so matching happens here.
export function contactNameForPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const target = normalizePhone(phone);
  for (const c of loadLocalContacts()) {
    if (c.numbers.some(n => normalizePhone(n) === target)) return c.name || null;
  }
  return null;
}

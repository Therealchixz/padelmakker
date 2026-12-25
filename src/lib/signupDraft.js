/**
 * Oprettelsen, mens den er i gang.
 *
 * - Kladden: svarene og hvilket trin man er på. Skifter man til mailen eller Google, kan telefonen
 *   hente siden forfra, og før var alt, man havde udfyldt, væk. Det var det også, når man havde
 *   skrevet et forkert telefonnummer.
 * - Ventende: nummeret, der har fået en SMS-kode.
 *
 * Det hele ligger kun i fanen (sessionStorage) og slettes, når man er inde. Adgangskoden gemmes
 * aldrig: den huskes kun, så længe siden er åben.
 */
const DRAFT_KEY = 'pm_opret_kladde_v1';
const PENDING_KEY = 'pm_phone_signup_pending_v1';

let password = '';

function read(key) {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(key) || 'null');
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* privat fane eller fuld: så huskes det ikke */
  }
}

function remove(key) {
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** @param {{ form: Record<string, unknown>, step: number, userId?: string }} draft */
export function saveSignupDraft({ form, step, userId = '' }) {
  const { password: typed, ...answers } = form;
  password = String(typed || '');
  write(DRAFT_KEY, { form: answers, step, userId });
}

/** Kladden, medmindre den hører til en anden Google-konto. Skiftede man til Google undervejs, følger den med. */
export function readSignupDraft(userId = '') {
  const draft = read(DRAFT_KEY);
  if (!draft?.form || (draft.userId && String(draft.userId) !== String(userId || ''))) return null;
  return { form: { ...draft.form, password }, step: Number(draft.step) || 0 };
}

export function clearSignupDraft() {
  password = '';
  remove(DRAFT_KEY);
}

export function rememberedPassword() {
  return password;
}

/**
 * @typedef {{ phone: string, email: string, sentAt: number, answers?: Record<string, unknown> | null }} PendingSignup
 *   sentAt: hvornår koden blev sendt, så man først kan bede om en ny efter et minut.
 *   answers: nummeret var begyndt på en oprettelse før. Supabase beholder den gamle adgangskode og de
 *   gamle svar, så de nye skal gemmes, når koden er skrevet.
 */

/** Koden er lige sendt til nummeret. @param {{ phone: string, email?: string, answers?: Record<string, unknown> | null, sentAt?: number }} pending */
export function writePendingPhoneSignup({ phone, email = '', answers = null, sentAt = Date.now() }) {
  write(PENDING_KEY, { phone, email, answers, sentAt });
}

/** @returns {PendingSignup | null} */
export function readPendingPhoneSignup() {
  const pending = read(PENDING_KEY);
  if (!pending?.phone) return null;
  return {
    phone: String(pending.phone),
    email: String(pending.email || '').trim(),
    answers: pending.answers || null,
    sentAt: Number(pending.sentAt) || 0,
  };
}

export function clearPendingPhoneSignup() {
  remove(PENDING_KEY);
}

/** Svarene fra oprettelsen: de nyeste, hvis man begyndte forfra med det samme nummer. */
export function signupAnswers(user) {
  const saved = user?.user_metadata || {};
  const pending = readPendingPhoneSignup();
  const samePhone = pending && String(user?.phone || '').replace(/\D/g, '') === pending.phone.replace(/\D/g, '');
  return samePhone && pending.answers ? { ...saved, ...pending.answers } : saved;
}

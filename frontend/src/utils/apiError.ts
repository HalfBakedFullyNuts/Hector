/**
 * Übersetzt Axios-/FastAPI-Fehler in verständliche deutsche Meldungen.
 * FastAPI liefert `detail` entweder als Text (HTTPException) oder als Liste
 * von `{ loc, msg, type }`-Einträgen (422-Validierungsfehler).
 */

interface ValidationIssue {
  loc?: unknown[];
  msg?: string;
}

const KNOWN_DETAIL_TRANSLATIONS: Array<[RegExp, string]> = [
  [/invalid email or password/i, 'E-Mail-Adresse oder Passwort ist ungültig.'],
  [/account disabled|account is inactive|inactive user/i, 'Ihr Konto ist deaktiviert. Bitte wenden Sie sich an den Support.'],
  [/too many failed login attempts/i, 'Zu viele fehlgeschlagene Anmeldeversuche. Bitte warten Sie einige Minuten.'],
  [/email.*already.*registered|already exists/i, 'Diese E-Mail-Adresse ist bereits registriert.'],
  [/already have an active clinic/i, 'Für Ihr Konto ist bereits eine aktive Tierklinik registriert.'],
  [/must be approved by an administrator/i, 'Ihre Tierklinik muss zuerst von der Administration freigegeben werden, bevor Sie Anfragen erstellen können.'],
  [/must be linked to a clinic/i, 'Ihr Konto ist noch keiner Tierklinik zugeordnet.'],
  [/cannot disable your own account/i, 'Sie können Ihr eigenes Administratorkonto nicht deaktivieren.'],
  [/cannot delete your own account/i, 'Sie können Ihr eigenes Administratorkonto nicht löschen.'],
  [/only jpeg or png images are allowed/i, 'Es sind nur JPEG- oder PNG-Bilder erlaubt.'],
  [/file is not a readable image/i, 'Die Datei konnte nicht als gültiges Bild gelesen werden.'],
  [/image must be at most 2000x2000/i, 'Das Bild darf höchstens 2000×2000 Pixel groß sein.'],
  [/photo must be 5 mb or smaller|file too large/i, 'Das Foto darf höchstens 5 MB groß sein.'],
  [/cannot cancel a fulfilled request/i, 'Eine bereits erfüllte Anfrage kann nicht mehr storniert werden.'],
  [/cannot delete admin users/i, 'Administratorkonten können nicht gelöscht werden.'],
  [/cannot respond to request with status/i, 'Auf diese Anfrage kann in ihrem aktuellen Status nicht mehr geantwortet werden.'],
  [/insufficient permissions/i, 'Sie haben keine Berechtigung für diese Aktion.'],
  [/already responded/i, 'Sie haben mit diesem Hund bereits auf diese Anfrage geantwortet.'],
  [/\b(?:not eligible|8 weeks|weight|age)\b/i, 'Der ausgewählte Hund erfüllt derzeit nicht alle Spendekriterien (Mindestgewicht 25 kg, Alter 1–8 Jahre, mindestens 8 Wochen Abstand seit der letzten Spende).'],
  [/invalid or expired.*token|token.*expired|token.*revoked/i, 'Der Link oder die Sitzung ist ungültig oder abgelaufen. Bitte fordern Sie einen neuen Link an oder melden Sie sich erneut an.'],
  [/clinic not found/i, 'Die Tierklinik wurde nicht gefunden.'],
  [/dog profile not found|dog not found/i, 'Das Hundeprofil wurde nicht gefunden.'],
  [/request not found/i, 'Die Spendeanfrage wurde nicht gefunden.'],
  [/user not found/i, 'Das Benutzerkonto wurde nicht gefunden.'],
  [/not authenticated|could not validate credentials/i, 'Bitte melden Sie sich erneut an.'],
  [/only clinic staff/i, 'Diese Aktion steht nur für Tierkliniken zur Verfügung.'],
  [/only dog owners/i, 'Diese Aktion steht nur für Hundehalter:innen zur Verfügung.'],
];

const FIELD_LABELS_DE: Record<string, string> = {
  email: 'E-Mail-Adresse',
  password: 'Passwort',
  new_password: 'Neues Passwort',
  token: 'Zurücksetz-Token',
  name: 'Name',
  breed: 'Rasse',
  date_of_birth: 'Geburtsdatum',
  weight_kg: 'Gewicht (kg)',
  blood_type: 'Blutgruppe',
  blood_type_needed: 'Benötigte Blutgruppe',
  sex: 'Geschlecht',
  last_donation_date: 'Letzte Spende',
  health_notes: 'Gesundheitshinweise',
  address: 'Adresse',
  city: 'Stadt',
  postal_code: 'Postleitzahl',
  phone: 'Telefonnummer',
  latitude: 'Breitengrad',
  longitude: 'Längengrad',
  volume_ml: 'Benötigte Menge (ml)',
  urgency: 'Dringlichkeit',
  needed_by_date: 'Benötigt bis',
  patient_info: 'Patienteninformationen',
  dog_id: 'Hund',
  response_message: 'Nachricht',
  rejection_reason: 'Ablehnungsgrund',
};

function fieldLabelDe(loc: unknown[] | undefined): string {
  const field = (loc ?? []).filter((part) => part !== 'body' && part !== 'query').pop();
  if (typeof field !== 'string') return '';
  return FIELD_LABELS_DE[field] ?? field.replace(/_/g, ' ');
}

function translateDetailString(detail: string): string {
  for (const [pattern, german] of KNOWN_DETAIL_TRANSLATIONS) {
    if (pattern.test(detail)) return german;
  }
  return detail;
}

function translateIssueMessage(msg: string): string {
  if (/not a valid email/i.test(msg)) return 'Bitte geben Sie eine gültige E-Mail-Adresse ein.';
  if (/field required/i.test(msg)) return 'Dieses Feld ist erforderlich.';
  if (/must be in the future/i.test(msg)) return 'Das Datum muss in der Zukunft liegen.';
  if (/within 30 days/i.test(msg)) return 'Das Datum darf höchstens 30 Tage in der Zukunft liegen.';
  if (/at least 8 characters/i.test(msg)) return 'Muss mindestens 8 Zeichen lang sein.';
  if (/greater than or equal to/i.test(msg)) return 'Wert ist zu klein.';
  if (/less than or equal to/i.test(msg)) return 'Wert ist zu groß.';
  if (/both.*latitude.*longitude|latitude and longitude/i.test(msg)) {
    return 'Breitengrad und Längengrad müssen gemeinsam angegeben oder gemeinsam geleert werden.';
  }
  return translateDetailString(msg);
}

export function apiErrorMessage(err: unknown, fallback: string): string {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;

  if (typeof detail === 'string' && detail.trim()) {
    return translateDetailString(detail.trim());
  }

  if (Array.isArray(detail)) {
    const messages = (detail as ValidationIssue[])
      .map((issue) => {
        if (!issue || typeof issue.msg !== 'string') return '';
        const field = fieldLabelDe(issue.loc);
        const translated = translateIssueMessage(issue.msg);
        return field ? `${field}: ${translated}` : translated;
      })
      .filter(Boolean);
    if (messages.length > 0) return messages.join('; ');
  }

  return fallback;
}

// SMS when a visit is accepted, rescheduled or cancelled. Ported from Mykhailo's SvelteKit code (src/lib/server/sms.ts
// on the branch archive/sveltekit-frontend).
// It goes through an Android phone running "SMS Gateway for Android" (capcom6, sms-gate.app) in
// Local Server mode, so the app server and the phone must be on the same network (demo only).
//
// The SMS goes ONLY to SMS_TO from .env, never to a phone number from the database.
// Without the SMS_* variables, or if the phone does not answer, it logs and returns:
// accepting the visit must never fail because of an SMS.

export type SmsConfig = {
  SMS_GATEWAY_URL?: string;
  SMS_GATEWAY_USER?: string;
  SMS_GATEWAY_PASSWORD?: string;
  SMS_TO?: string;
};

export async function sendSms(text: string, config: SmsConfig): Promise<void> {
  const { SMS_GATEWAY_URL, SMS_GATEWAY_USER, SMS_GATEWAY_PASSWORD, SMS_TO } = config;
  if (!SMS_GATEWAY_URL || !SMS_GATEWAY_USER || !SMS_GATEWAY_PASSWORD || !SMS_TO) {
    console.info("[sms] SMS_* variables not set, skipping:", text);
    return;
  }
  try {
    const res = await fetch(new URL("/message", SMS_GATEWAY_URL), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Basic ${btoa(`${SMS_GATEWAY_USER}:${SMS_GATEWAY_PASSWORD}`)}`,
      },
      body: JSON.stringify({ textMessage: { text }, phoneNumbers: [SMS_TO] }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) console.error(`[sms] gateway answered ${res.status}:`, await res.text());
  } catch (err) {
    console.error("[sms] could not reach the gateway:", err);
  }
}

const vienna = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Vienna",
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** "Sat 19 Dec, 10:00" in Vienna time. */
function when(start: Date) {
  const parts = Object.fromEntries(vienna.formatToParts(start).map((p) => [p.type, p.value]));
  return `${parts.weekday} ${parts.day} ${parts.month}, ${parts.hour}:${parts.minute}`;
}

// Every text starts with who it is meant for. In the demo all SMS go to SMS_TO, so the
// first words show the real recipient.

/** For the relative: "For Claudia Schwarz: Jonas Bauer accepted 'Read the paper' on Sat 19 Dec, 10:00." */
export function acceptedText(relative: string, volunteer: string, title: string, start: Date) {
  return `For ${relative}: ${volunteer} accepted '${title}' on ${when(start)}.`;
}

/** For the volunteer who lost the slot because the family changed the time. */
export function rescheduledText(volunteer: string, title: string, start: Date) {
  return `For ${volunteer}: the time of '${title}' changed to ${when(start)}. It is no longer your visit; you can accept it again in CareConnect.`;
}

/** For the confirmed volunteer when the family cancels. */
export function cancelledByFamilyText(volunteer: string, title: string, start: Date) {
  return `For ${volunteer}: '${title}' on ${when(start)} was cancelled by the family.`;
}

/** For the relative when the confirmed volunteer cancels (declines after accepting). */
export function volunteerCannotComeText(relative: string, volunteer: string, title: string, start: Date) {
  return `For ${relative}: ${volunteer} cannot come to '${title}' on ${when(start)}. The visit is open again for other volunteers.`;
}

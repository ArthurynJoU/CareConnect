// Sends an SMS through an Android phone running "SMS Gateway for Android" (capcom6) in local-server
// mode. Demo only: the dev server and the phone must be on the same network, so this does nothing
// on Vercel. Without the SMS_* env vars it logs and skips, so the flow still works.
import { SMS_GATEWAY_PASSWORD, SMS_GATEWAY_URL, SMS_GATEWAY_USER, SMS_TO } from '$app/env/private';

export async function sendSms(text: string): Promise<void> {
	if (!SMS_GATEWAY_URL || !SMS_GATEWAY_USER || !SMS_GATEWAY_PASSWORD || !SMS_TO) {
		console.info('[sms] SMS_* env vars not set, skipping:', text);
		return;
	}

	try {
		const res = await fetch(new URL('/message', SMS_GATEWAY_URL), {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Basic ${btoa(`${SMS_GATEWAY_USER}:${SMS_GATEWAY_PASSWORD}`)}`
			},
			body: JSON.stringify({ textMessage: { text }, phoneNumbers: [SMS_TO] }),
			signal: AbortSignal.timeout(5000)
		});
		if (!res.ok) console.error(`[sms] gateway answered ${res.status}:`, await res.text());
	} catch (err) {
		// A failed SMS shouldn't block accepting the visit.
		console.error('[sms] could not reach the gateway:', err);
	}
}

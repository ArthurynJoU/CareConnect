import { defineEnvVars } from '@sveltejs/kit/env';

// All optional: without them the demo SMS on "Accept visit" is skipped (see #lib/server/sms.ts).
const optional = (value: string | undefined) => value || undefined;

export const variables = defineEnvVars({
	SMS_GATEWAY_URL: {
		schema: optional,
		description: 'Local server address shown by the Android app, e.g. http://192.168.1.42:8080'
	},
	SMS_GATEWAY_USER: { schema: optional, description: 'SMS Gateway username' },
	SMS_GATEWAY_PASSWORD: { schema: optional, description: 'SMS Gateway password' },
	SMS_TO: { schema: optional, description: 'Number that receives the SMS, e.g. +43...' }
});

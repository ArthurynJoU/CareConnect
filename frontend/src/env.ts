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
	SMS_TO: { schema: optional, description: 'Number that receives the SMS, e.g. +43...' },

	// Optional here so pages without data (and a deploy without a database) still start;
	// #lib/server/db.ts gives a clear error when a page needs the database and this is missing.
	DATABASE_URL: {
		schema: optional,
		description:
			'PostgreSQL address, e.g. postgres://careconnect:careconnect@localhost:5432/careconnect'
	},
	// No login yet: the volunteer pages show this volunteer.
	DEMO_VOLUNTEER_EMAIL: {
		schema: (value: string | undefined) => value || 'jonas.bauer@example.com',
		description: 'E-mail of the volunteer the volunteer pages show (default: Jonas Bauer)'
	}
});

import type { PageLoad } from './$types';

// Mock data until there is a backend (Figma: Desktop / 08 Guidelines).
export const load: PageLoad = () => ({
	guidelines: [
		{
			id: 'first-visit',
			title: 'Before your first visit',
			body: 'Open the visit in My Visits and read the profile: daily routine, what helps and what to avoid. Plan one simple activity, for example a short walk. Introduce yourself at every visit.'
		},
		{
			id: 'talking',
			title: 'Talking with a person with dementia',
			body: 'Use short sentences and ask one question at a time. Do not correct wrong memories, go along with the story. Give the person time to answer.'
		},
		{
			id: 'upset',
			title: 'If the person gets upset',
			body: 'Stay calm and speak softly. Change the topic or go back to a familiar place. If you worry about safety, call the family or 144.'
		},
		{
			id: 'moving',
			title: 'Moving or cancelling a visit',
			body: 'Do it in My Visits at least 24 hours before. The family and your manager get a message. Leave short handover notes for the next volunteer.'
		},
		{
			id: 'privacy',
			title: 'Privacy and personal data',
			body: 'Do not share photos or details about the person outside CareConnect. Profile information is only for preparing your visits.'
		},
		{
			id: 'report',
			title: 'Writing a visit report',
			body: 'Write what you did, how the person felt and anything the family should know. Your hours count after you send the report.'
		}
	]
});

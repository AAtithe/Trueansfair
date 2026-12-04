# Meetings: setting up each source

The Meetings screen (`#/meetings`) pulls campaign meetings into one register. Each member links their own tools on that screen. Some tools need a one-off admin set-up first. Nothing here goes in the repository; secrets are saved on the screen (stored in the database, never shown again) or, for Teams, in the Vercel variables that already hold the Microsoft 365 app.

Only campaign meetings are stored: an attendee who is a campaign contact (or from a stakeholder's web domain), a stakeholder named in the title, or a campaign keyword in the title. Everything else a tool holds (client work, internal meetings) is read during sync and never written. Pasted notes and our own notetaker are always kept.

Linked tools sync when the member presses Sync now, and daily at 06:47 UTC (`/api/meetings/cron`, Vercel cron, needs `CRON_SECRET`, the same as mail). The first sync looks back 60 days.

## Fireflies (each member, no admin step)

1. Fireflies, Integrations, Fireflies API: copy the API key.
2. Meetings screen, Fireflies, paste the key, Link. The key is checked with Fireflies before it is saved.

Reads: title, date, attendees, overview and action items (grouped by owner), transcript, link back. Source: https://docs.fireflies.ai/graphql-api/query/transcripts

## Granola (each member, no admin step)

1. Granola, Settings, API: create a key (starts `grn_`). Granola's documentation says the API is for Business and Enterprise plans; an admin may need to allow it.
2. Meetings screen, Granola, paste the key, Link.

Reads: notes that have an AI summary and transcript (Granola does not expose notes still processing), attendees and invitees, the summary (action items are taken from its "Next steps" or "Action items" heading), transcript, link back. Source: https://docs.granola.ai

## Zoom (admin once, then each member)

1. Zoom App Marketplace, Develop, Build App, Server-to-Server OAuth. Needs a Zoom account admin.
2. Scopes: `cloud_recording:read:list_user_recordings:admin`, `meeting:read:list_summaries:admin`, `meeting:read:summary:admin`, `meeting:read:list_past_participants:admin`.
3. Activate. Meetings screen, Admin, Zoom: paste the account ID, client ID and client secret.
4. Each member: Zoom card, their Zoom sign-in email, Link.

Reads: cloud recordings (transcript file, needs cloud recording with audio transcript on) and AI Companion meeting summaries (needs a paid plan and the host's summary setting on), participants. Sources: https://developers.zoom.us/docs/internal-apps/s2s-oauth/ and https://developers.zoom.us/docs/api/meetings/

## Microsoft Teams (Microsoft 365 admin once, then each member)

Uses the Entra app already set up for mail (`docs/mail-setup.md`): `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`.

1. Entra, the app, API permissions, add Microsoft Graph application permissions: `OnlineMeetingTranscript.Read.All`, `OnlineMeetings.Read.All`, `User.Read.All`; optionally `OnlineMeetingAiInsight.Read.All` for Copilot notes (needs Copilot licences). Grant admin consent.
2. Teams PowerShell: `New-CsApplicationAccessPolicy -Identity TrueAndFairMeetings -AppIds "<client id>"`, then `Grant-CsApplicationAccessPolicy -PolicyName TrueAndFairMeetings -Identity <user object id>` for each campaign member. Allow up to 30 minutes.
3. Transcription must be on in Teams meeting policies; a tenant admin can block Graph access to transcripts.
4. Each member: Teams card, their Microsoft 365 email, Link.

Reads: transcripts of meetings the member organised (not channel meetings), subject, invitees, and Copilot notes and action items where licensed. Sources: https://learn.microsoft.com/en-us/graph/api/onlinemeeting-getalltranscripts and https://learn.microsoft.com/en-us/graph/cloud-communication-online-meeting-application-access-policy

## Google Meet (Google Cloud admin once, then each member)

1. Google Cloud console: a project, enable the Google Meet REST API.
2. OAuth consent screen: Internal if the team is on one Google Workspace, otherwise External with the members added as testers.
3. Credentials, OAuth client ID, Web application. Authorised redirect URI: `https://<app address>/api/meetings/callback` (the screen shows the exact address).
4. Meetings screen, Admin, Google Meet: paste the client ID and secret.
5. Each member: Google Meet card, Connect Google, approve on Google's screen.

Reads: conference records, participants (names only: Google gives no emails, so matching uses contact names), transcript entries, and the link to Gemini notes where taken. Meet records have no title, so a meeting is matched through its attendees. Sources: https://developers.google.com/workspace/meet/api/reference/rest/v2

## Any other tool: the webhook (each member)

Otter, Fathom, tl;dv, Read.ai, Fellow, Avoma, Claude Meetings, or anything Zapier or Make can reach.

1. Meetings screen, Any other tool, Create my webhook address. The key is shown once.
2. In the tool or in Zapier or Make, on "meeting finished", POST JSON to `https://<app address>/api/meetings/inbound` with header `Authorization: Bearer <key>`.
3. Fields: `title`, `date` (ISO), `attendees` (list of names or emails, or one comma-separated line), `summary`, `action_items` (list or lines), `transcript`, `url`, `id` (the tool's own id, so a resend updates rather than duplicates).

The answer says whether the meeting was kept. Replace the key to cut off an old one.

## Our own notetaker

In the browser: Meetings, Record a meeting. Chrome or Edge transcribes the microphone live; correct the text as you go; Finish and save writes the summary and action items. Best for meetings in a room. Tell everyone it is recording.

As a bot: an admin saves a Recall.ai API key and region (Meetings screen, Admin). Then any member: Send the notetaker bot, paste the Zoom, Teams or Google Meet link. It joins as "True and Fair notetaker"; the host may need to admit it. When the call ends the transcript is collected (Check on the screen, or the daily run) and the notes are written. Source: https://docs.recall.ai/reference/bot_create

Summaries of transcripts use `ANTHROPIC_API_KEY`, the assistant's key. Without it, transcripts are stored without a summary.

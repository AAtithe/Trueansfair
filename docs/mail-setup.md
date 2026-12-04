# Mail setup: sending and replies through Microsoft 365

Status: built and tested against a stand-in for Microsoft 365 (4 December 2026). Not yet connected. Until the steps below are done, the app works as before: copy the text, send it from Outlook, mark it sent.

## What it does

- Send now: the message goes from the signed-in member's own Microsoft 365 mailbox and sits in their Sent Items. Follow-ups 1 and 2 go as replies on the original thread. Follow-up 3 starts a new thread to the working-level contact.
- Replies: the app reads team inboxes and keeps only messages on a campaign thread, or from an address already in the CRM (a contact, or a recipient we have written to). Nothing else in a mailbox is stored. A real reply is logged as an inbound conversation and stops that fund's follow-ups. Out-of-office replies are kept, marked automatic, and change nothing.
- Each reply can be read, classified (interested, agreed, conversation, objection, declined) and answered on the same thread from the app.

## Controls

1. Only a message marked ready can be sent: a second read before anything goes out.
2. Unfilled [brackets] block ready and send.
3. A message that says something is attached cannot be sent without an attachment.
4. It goes from the signed-in member's own address, never another member's. Addresses outside `MAIL_SENDER_DOMAIN` are refused.
5. Opted-out contacts cannot be emailed.
6. A message is claimed before sending, so a double click or two people cannot send it twice. A failed send returns the message to ready with the reason; nothing is logged.
7. Sent messages cannot be edited or deleted.

## Setup (an Entra and Exchange admin at Williams Stanley, about 30 minutes)

1. Entra admin centre, App registrations, New registration: name "True and Fair CRM", single tenant. Note the Application (client) ID and Directory (tenant) ID.
2. API permissions, Add, Microsoft Graph, Application permissions: `Mail.Send` and `Mail.Read`. Grant admin consent.
3. Certificates and secrets, New client secret, 12 or 24 months. Copy the value once; diary the expiry date.
4. Limit the app to campaign mailboxes. Without this step the app could send as anyone in the tenant. In Exchange Online PowerShell, create a mail-enabled security group holding the campaign team's mailboxes, then either:
   - Exchange RBAC for Applications (Microsoft's current approach): `New-ServicePrincipal` for the app, a management scope for the group, and role assignments for "Application Mail.Send" and "Application Mail.Read" on that scope; or
   - an application access policy: `New-ApplicationAccessPolicy -AppId <client id> -PolicyScopeGroupId <group> -AccessRight RestrictAccess -Description "True and Fair CRM"`. Check with `Test-ApplicationAccessPolicy`.
5. Vercel, project trueandfair, Settings, Environment Variables, Production only:
   - `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET` from steps 1 and 3.
   - `MAIL_SENDER_DOMAIN`: the firm's email domain.
   - `CRON_SECRET`: a long random string. Vercel sends it to the daily job.
   - `MAIL_WEBHOOK_SECRET` (a long random string) and `APP_URL` (`https://trueandfair.vercel.app`): optional, for replies within a minute instead of daily.
6. Redeploy. Each team member's CRM email must be their Microsoft 365 address.
7. Test: write a message to yourself, mark it ready, Send now, reply from another account, press Check for replies on the Replies screen.

## How replies arrive

- Daily at about 06:17 UTC (Vercel cron, `/api/mail/cron`): catches up every mailbox and renews the instant-notification subscriptions.
- On demand: Check for replies on the Replies screen.
- Instant, if `MAIL_WEBHOOK_SECRET` and `APP_URL` are set: Microsoft Graph calls `/api/mail/notify` when mail arrives.

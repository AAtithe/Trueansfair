// Email through Microsoft 365 (Microsoft Graph), from each team member's own mailbox.
//
//   Sending: the message is created as a draft in the sender's mailbox, attachments are added, then
//   it is sent. Follow-ups are created as replies to the original, so they stay on the same thread.
//   Immutable ids are requested throughout, so an id still works once the message is in Sent Items.
//
//   Receiving: the app reads the sender's inbox for messages received since the last check, and keeps
//   only those that belong to a campaign thread or come from a known campaign contact. Nothing else
//   from the mailbox is stored.
//
// Configuration (Vercel environment variables, never the repository):
//   MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET   Entra app registration with the Graph application
//                                                  permissions Mail.Send and Mail.Read, admin-consented,
//                                                  and limited to the campaign mailboxes by Exchange.
//   MAIL_SENDER_DOMAIN   optional: only addresses at this domain may send.
//   MAIL_WEBHOOK_SECRET  optional: shared secret for Graph change notifications (instant reply pick-up).
//   APP_URL              optional: public address of the app, needed for change notifications.
// With the first three unset, sending from the app is off and the manual "mark sent" flow remains.

const GRAPH = 'https://graph.microsoft.com/v1.0';
const MAX_PAGES = 10;

export class MailError extends Error {
  constructor(message, status = 502) { super(message); this.status = status; }
}

export function createMailer({
  tenant = process.env.MS_TENANT_ID,
  clientId = process.env.MS_CLIENT_ID,
  secret = process.env.MS_CLIENT_SECRET,
  senderDomain = process.env.MAIL_SENDER_DOMAIN,
  webhookSecret = process.env.MAIL_WEBHOOK_SECRET,
  appUrl = process.env.APP_URL,
  fetchFn = globalThis.fetch,
} = {}) {
  const enabled = Boolean(tenant && clientId && secret);
  let token = null;

  async function accessToken() {
    if (token && token.expires > Date.now() + 60_000) return token.value;
    const res = await fetchFn(`https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, client_secret: secret, scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials' }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new MailError(`Microsoft 365 refused the app's credentials (${data.error ?? res.status})`);
    token = { value: data.access_token, expires: Date.now() + (data.expires_in ?? 3600) * 1000 };
    return token.value;
  }

  async function graph(method, path, body, prefer = []) {
    const res = await fetchFn(path.startsWith('https://') ? path : `${GRAPH}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${await accessToken()}`,
        Prefer: ['IdType="ImmutableId"', ...prefer].join(', '),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 202 || res.status === 204) return null;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data.error?.message ?? `HTTP ${res.status}`;
      throw new MailError(res.status === 403 ? `Microsoft 365 did not allow this mailbox: ${msg}` : `Microsoft 365: ${msg}`);
    }
    return data;
  }

  const box = (mailbox) => `/users/${encodeURIComponent(mailbox)}`;
  const recipients = (list) => list.map((address) => ({ emailAddress: { address } }));

  return {
    enabled,
    webhookSecret: webhookSecret || null,
    notifyUrl: appUrl && webhookSecret ? `${appUrl.replace(/\/$/, '')}/api/mail/notify` : null,

    senderAllowed(address) {
      if (!address) return false;
      return !senderDomain || address.toLowerCase().endsWith(`@${senderDomain.toLowerCase()}`);
    },

    // Returns { id, conversation_id, internet_message_id } of the sent message.
    async send({ mailbox, to, cc = [], subject, body, attachments = [], replyTo = null }) {
      if (!enabled) throw new MailError('Sending from the app is not configured', 503);
      let draft;
      if (replyTo) {
        // A reply keeps the thread and quotes the earlier message below the new text.
        draft = await graph('POST', `${box(mailbox)}/messages/${encodeURIComponent(replyTo)}/createReply`,
          { message: { toRecipients: recipients(to), ccRecipients: recipients(cc) }, comment: body });
      } else {
        draft = await graph('POST', `${box(mailbox)}/messages`, {
          subject, body: { contentType: 'Text', content: body }, toRecipients: recipients(to), ccRecipients: recipients(cc),
        });
      }
      for (const a of attachments) {
        await graph('POST', `${box(mailbox)}/messages/${encodeURIComponent(draft.id)}/attachments`, {
          '@odata.type': '#microsoft.graph.fileAttachment', name: a.name, contentType: a.content_type, contentBytes: a.data_b64,
        });
      }
      await graph('POST', `${box(mailbox)}/messages/${encodeURIComponent(draft.id)}/send`);
      return { id: draft.id, conversation_id: draft.conversationId ?? null, internet_message_id: draft.internetMessageId ?? null };
    },

    // Inbox messages received at or after `since` (ISO timestamp), oldest first.
    async inbox(mailbox, since) {
      if (!enabled) throw new MailError('Reading replies is not configured', 503);
      const q = new URLSearchParams({
        $filter: `receivedDateTime ge ${since}`,
        $orderby: 'receivedDateTime asc',
        $select: 'id,conversationId,internetMessageId,from,subject,body,receivedDateTime,internetMessageHeaders',
        $top: '50',
      });
      let url = `${box(mailbox)}/mailFolders/inbox/messages?${q}`;
      const out = [];
      for (let page = 0; url && page < MAX_PAGES; page += 1) {
        const data = await graph('GET', url, null, ['outlook.body-content-type="text"']);
        for (const m of data.value ?? []) {
          const headers = Object.fromEntries((m.internetMessageHeaders ?? []).map((h) => [h.name.toLowerCase(), h.value]));
          out.push({
            id: m.id, conversation_id: m.conversationId, internet_message_id: m.internetMessageId,
            from_email: m.from?.emailAddress?.address ?? null, from_name: m.from?.emailAddress?.name ?? null,
            subject: m.subject ?? '', body: m.body?.content ?? '', received_at: m.receivedDateTime,
            auto_reply: isAutoReply(headers, m.subject),
          });
        }
        url = data['@odata.nextLink'] ?? null;
      }
      return out;
    },

    // Change notifications: Graph calls /api/mail/notify when a message arrives in the inbox.
    async subscribe(mailbox, existingId) {
      if (!enabled || !this.notifyUrl) return null;
      const expires = new Date(Date.now() + 3 * 86_400_000).toISOString();
      if (existingId) {
        try { return await graph('PATCH', `/subscriptions/${encodeURIComponent(existingId)}`, { expirationDateTime: expires }); } catch { /* expired: create anew */ }
      }
      return graph('POST', '/subscriptions', {
        changeType: 'created', notificationUrl: this.notifyUrl, clientState: webhookSecret,
        resource: `users/${mailbox}/mailFolders('inbox')/messages`, expirationDateTime: expires,
      });
    },
  };
}

// Out-of-office and other automatic replies must not count as an answer or stop the follow-ups.
export function isAutoReply(headers = {}, subject = '') {
  const auto = (headers['auto-submitted'] ?? '').toLowerCase();
  if (auto && auto !== 'no') return true;
  if (headers['x-autoreply'] || headers['x-autorespond']) return true;
  return /^(automatic reply|auto(matic)?[- ]?reply|out of (the )?office|absence|abwesenheit|frånvaro|absent)\b/i.test(subject.trim());
}

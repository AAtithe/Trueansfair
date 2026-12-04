// Summarise a meeting transcript into a summary and action items, with Claude, for notes that arrive
// without them: our own notetaker (browser or bot), Teams and Google Meet transcripts, pasted text.
// Uses ANTHROPIC_API_KEY, the same key as the assistant. Without it the transcript is stored as it is
// and the summary is left for a person.
import Anthropic from '@anthropic-ai/sdk';

const MODEL = 'claude-opus-5-5'; // same model as the assistant (src/assistant.js)
const MAX_INPUT = 400_000; // characters of transcript sent; the rest is cut

const INSTRUCTIONS = `You write meeting notes for the True and Fair campaign team at Williams, Stanley & Co. The campaign asks institutional investors to sign a request for the IFRS Foundation, with IOSCO, to rerun the Global Investor Expectations Survey, and aims to amend paragraph 1.3 of the IFRS Conceptual Framework.

From the transcript, record:
- summary: what was discussed, what the other side said about the campaign or the request, any objection and its reasoning, any commitment. Short paragraphs or hyphen lists. Plain text.
- action_items: each follow-up as one line, naming who does it where the transcript says.
- attendees: the people who spoke, as named in the transcript.

Rules: only what the transcript says. Never invent names, figures, dates or commitments. Where a speaker is unclear, say so. British English. No em dashes. No emojis. No bold.`;

const TOOL = {
  name: 'record_meeting_notes',
  description: 'Record the meeting notes.',
  input_schema: {
    type: 'object',
    properties: {
      summary: { type: 'string' },
      action_items: { type: 'array', items: { type: 'string' } },
      attendees: { type: 'array', items: { type: 'string' } },
    },
    required: ['summary', 'action_items', 'attendees'],
  },
};

export function createSummariser({ client } = {}) {
  const configured = Boolean(client || process.env.ANTHROPIC_API_KEY);
  let anthropic = client ?? null;
  return {
    configured,
    // Returns { summary, action_items: [], attendees: [] }, or null when not configured or the transcript is empty.
    async summarise({ title, transcript }) {
      const text = String(transcript ?? '').trim();
      if (!configured || !text) return null;
      anthropic ??= new Anthropic();
      const msg = await anthropic.messages.create({
        model: MODEL,
        max_tokens: 8000,
        system: INSTRUCTIONS,
        tools: [TOOL],
        tool_choice: { type: 'tool', name: TOOL.name },
        messages: [{ role: 'user', content: `Meeting: ${title ?? 'Untitled'}\n\n<transcript>\n${text.slice(0, MAX_INPUT)}\n</transcript>` }],
      });
      const out = msg.content.find((b) => b.type === 'tool_use')?.input;
      if (!out) return null;
      return {
        summary: String(out.summary ?? '').trim(),
        action_items: Array.isArray(out.action_items) ? out.action_items.map(String) : [],
        attendees: Array.isArray(out.attendees) ? out.attendees.map(String) : [],
      };
    },
  };
}

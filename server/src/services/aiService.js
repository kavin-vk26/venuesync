const OpenAI = require('openai');

let client = null;
if (process.env.OPENAI_API_KEY) {
  client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
}

async function chat(messages, { temperature = 0.7, max_tokens = 500 } = {}) {
  if (!client) throw new Error('OPENAI_API_KEY not configured');
  const res = await client.chat.completions.create({
    model: 'gpt-4o-mini',
    messages,
    temperature,
    max_tokens,
  });
  return res.choices[0].message.content.trim();
}

// ─── Suggest free slots ───────────────────────────────────────────────────────
async function suggestSlots(spaceName, requestedStart, durationMinutes, suggestedSlots) {
  if (!client) {
    return {
      message: 'AI unavailable — showing next free slots based on schedule.',
      slots: suggestedSlots,
    };
  }
  const text = await chat([
    { role: 'system', content: 'You are a venue scheduling assistant. Be concise and helpful.' },
    {
      role: 'user',
      content: `A booking request for "${spaceName}" at ${requestedStart} for ${durationMinutes} minutes clashes with an existing event.
Here are the next available slots:
${suggestedSlots.map((s, i) => `${i + 1}. ${s.starts_at} – ${s.ends_at}`).join('\n')}
Write a short, friendly message (2-3 sentences) suggesting these alternatives to the organiser.`,
    },
  ]);
  return { message: text, slots: suggestedSlots };
}

// ─── Estimate resources ───────────────────────────────────────────────────────
async function estimateResources(eventType, expectedAttendance, durationMinutes, availableResources) {
  if (!client) {
    // Rule-based fallback
    const att = expectedAttendance;
    return {
      ai_available: false,
      estimates: [
        { name: 'Security Team',   type: 'staff',     suggested_quantity: Math.ceil(att / 200) },
        { name: 'Cleaning Team',   type: 'staff',     suggested_quantity: Math.ceil(att / 500) },
        { name: 'Medical Team',    type: 'staff',     suggested_quantity: Math.max(2, Math.ceil(att / 2000)) },
        { name: 'Event Stewards',  type: 'staff',     suggested_quantity: Math.ceil(att / 100) },
        { name: 'Crowd Barriers',  type: 'equipment', suggested_quantity: Math.ceil(att / 50) },
      ],
    };
  }

  const resourceList = availableResources.map(r =>
    `- ${r.name} (${r.type}, max: ${r.total_quantity})`
  ).join('\n');

  const text = await chat([
    { role: 'system', content: 'You are a venue operations expert. Respond only with valid JSON.' },
    {
      role: 'user',
      content: `Event type: ${eventType}
Expected attendance: ${expectedAttendance}
Duration: ${durationMinutes} minutes

Available resources:
${resourceList}

Suggest quantities for each resource needed. Respond with a JSON array:
[{"name": "...", "type": "staff|equipment", "suggested_quantity": N, "reason": "..."}]
Only include resources that are actually needed.`,
    },
  ], { temperature: 0.3, max_tokens: 600 });

  try {
    const json = text.match(/\[[\s\S]*\]/)?.[0];
    return { ai_available: true, estimates: JSON.parse(json) };
  } catch {
    return { ai_available: false, estimates: [], raw: text };
  }
}

// ─── Generate announcement ────────────────────────────────────────────────────
async function generateAnnouncement(event) {
  if (!client) {
    return {
      ai_available: false,
      summary: `${event.title} at ${event.space_name}. Doors open at ${new Date(event.starts_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}.`,
      announcement: `Join us for ${event.title} at ${event.space_name} on ${new Date(event.starts_at).toLocaleDateString('en-GB', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}. Expected attendance: ${event.expected_attendance?.toLocaleString()} guests.`,
    };
  }

  const [summary, announcement] = await Promise.all([
    chat([
      { role: 'system', content: 'You write concise venue event summaries. Max 2 sentences.' },
      { role: 'user', content: `Write a public summary for: "${event.title}" at ${event.space_name}, ${event.layout_name} layout, on ${new Date(event.starts_at).toDateString()}. Expected attendance: ${event.expected_attendance}.` },
    ], { max_tokens: 100 }),
    chat([
      { role: 'system', content: 'You write exciting public event announcements for an arena. Max 4 sentences. Engaging tone.' },
      { role: 'user', content: `Write a public announcement for: "${event.title}" at ${event.space_name} (${event.layout_name} layout, capacity ${event.layout_capacity}). Date: ${new Date(event.starts_at).toDateString()}, ${new Date(event.starts_at).toLocaleTimeString()} – ${new Date(event.ends_at).toLocaleTimeString()}. Expected attendance: ${event.expected_attendance}.` },
    ], { max_tokens: 200 }),
  ]);

  return { ai_available: true, summary, announcement };
}

// ─── Generate Decision Assessment for ops manager ─────────────────────────────
async function generateDecisionAssessment(event, checks, suggestedSlots) {
  const hasErrors   = checks.some(c => c.status === 'error');
  const hasWarnings = checks.some(c => c.status === 'warning');

  if (!client) {
    return {
      ai_available:   false,
      recommendation: hasErrors ? 'reject' : hasWarnings ? 'review_carefully' : 'approve',
      summary: hasErrors
        ? `This request has ${checks.filter(c => c.status === 'error').length} blocking issue(s) that must be resolved before approval.`
        : hasWarnings
          ? 'Request is conditionally suitable. Review the warnings before approving.'
          : 'All checks passed. This event appears operationally ready for approval.',
      key_points: checks.filter(c => c.status !== 'ok').map(c => c.message),
      slots_message: suggestedSlots.length
        ? `${suggestedSlots.length} alternative slot(s) available if the requested time cannot be used.`
        : null,
    };
  }

  const checksText = checks.map(c =>
    `- ${c.label}: ${c.status.toUpperCase()} — ${c.message}`
  ).join('\n');

  const slotsText = suggestedSlots.length
    ? `Next available slots:\n${suggestedSlots.map((s, i) => `${i + 1}. ${new Date(s.starts_at).toLocaleString('en-GB')} – ${new Date(s.ends_at).toLocaleString('en-GB')}`).join('\n')}`
    : 'No slot conflicts.';

  const text = await chat([
    {
      role: 'system',
      content: 'You are a senior venue operations manager assistant. Give a concise, professional decision brief. Be direct. Max 150 words.',
    },
    {
      role: 'user',
      content: `Event: "${event.title}"
Type: ${event.event_type || 'Not specified'}
Organiser: ${event.organiser?.name || 'Unknown'} 
Space: ${event.space?.name}, Layout: ${event.layout?.name} (capacity ${event.layout?.capacity?.toLocaleString()})
Attendance: ${event.expected_attendance?.toLocaleString()}
Date: ${new Date(event.starts_at).toLocaleString('en-GB')} to ${new Date(event.ends_at).toLocaleString('en-GB')}
Setup: ${event.setup_minutes}min, Teardown: ${event.teardown_minutes}min

Operational checks:
${checksText}

${slotsText}

Provide:
1. A one-sentence recommendation (Approve / Request Changes / Reject)
2. 2-3 bullet points of key operational considerations
3. Any specific advice for the operations manager`,
    },
  ], { temperature: 0.4, max_tokens: 300 });

  return {
    ai_available:   true,
    recommendation: hasErrors ? 'reject' : hasWarnings ? 'review_carefully' : 'approve',
    summary:        text,
    key_points:     checks.filter(c => c.status !== 'ok').map(c => c.message),
    slots_message:  suggestedSlots.length
      ? `${suggestedSlots.length} alternative time slot(s) available.`
      : null,
  };
}

module.exports = { suggestSlots, estimateResources, generateAnnouncement, generateDecisionAssessment };

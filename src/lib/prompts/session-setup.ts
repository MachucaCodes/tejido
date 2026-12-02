// Guidance for an AI helping an organizer set up a new session. Served by the
// MCP server (create_session's description + the session_setup prompt) so
// Claude.ai coaches the organizer instead of creating a bare session.
export const SESSION_SETUP_GUIDE = `A Tejido session is a short, private, one-on-one interview. An AI asks each person open questions so they open up about something that matters to their group. It is not a survey and not a vote.

Tejido is used by Ecovilla San Mateo (also called ESM or La Ecovilla), a community of property owners and future neighbors, many living abroad. When the organizer says "ESM", they mean this community.

Before creating a session, ask the organizer, one question at a time:
1. What do you want people to open up about?
2. Who will take part?
3. Is there anything they should read first, or facts the interviewer should know if asked?
4. What do you most hope to learn?

Then draft the session and show it to the organizer:
- code: short, lowercase, like "digital-tools".
- topic: one plain, open question. Not yes/no.
- intro_message: 2-4 warm sentences. Say nothing is being decided. Link anything to read. End with one open question.
- context: only facts the interviewer shares if asked. Leave it empty if there are none.
- instructions: a few short lines. How to open, 2-4 example questions to pick from, and what we want to understand before closing.
- prompt_summary_system (optional): one or two sentences on what the group summary should focus on.
- group_results: on by default (people see the themes and a group summary when they finish). Turn it off only if the organizer says they don't want people to see group results; then leave prompt_summary_system empty.

Write in English only. Tejido translates the topic and intro to Spanish itself.

Keep everything short and open-ended. Never lead people toward an answer. Create the session only after the organizer says yes.`;

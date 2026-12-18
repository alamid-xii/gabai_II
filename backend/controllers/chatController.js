import crypto from 'node:crypto';
import Groq from 'groq-sdk';
import dotenv from 'dotenv';
import { ChatLog } from '../models/chatLogModel.js';
import { FAQ } from '../models/faqModel.js';
import { sequelize } from '../models/db.js';
import { retrieve } from '../services/chatRetrieval.js';
import { prefersFilipino } from '../services/chatLanguage.js';
import { validateChat, guardInput, safeOutput, UNKNOWN, SYSTEM_RULES } from '../services/chatGuardrails.js';
dotenv.config({ quiet: true });
let client;

const STATUS_LABELS = {
  draft: 'Draft (not yet submitted)',
  submitted: 'Submitted — Pending Registrar Review',
  pending_exam: 'Pending SSC Entrance Exam',
  verified: 'Verified — Pending Approval',
  returned: 'Returned for Revision (action required)',
  approved: 'Approved — Pending Section Assignment',
  subjects_enrolled: 'Subjects Enrolled',
  enrolled: 'Officially Enrolled',
  active: 'Active / Enrolled',
  completed: 'Completed',
  rejected: 'Rejected',
};

function isOwnStatusQuery(message) {
  const text = String(message || '');
  const asksPersonalStatus = /\b(my|ko|akin|aking|ako)\b/i.test(text) &&
    /\b(status|estado|enrollment|enrolment|application|account|acc|section|seksyon|student\s*(?:id|number)|approved|enrolled|na-?approve|na-?enroll|ssc|exam|remarks?)\b/i.test(text);
  const asksDirectStatus = /\b(current\s+status|enrollment\s+status|account\s+status|status\s+ng\s+(?:account|acc|enrollment|application)|anong?\s+section\s+ko|approved\s+na\s+ba|enrolled\s+na\s+ba)\b/i.test(text);
  return asksPersonalStatus || asksDirectStatus;
}

async function buildPersonalStatusContext(user) {
  if (!user?.id) return null;
  const roleLabel = user.role ? user.role.charAt(0).toUpperCase() + user.role.slice(1) : 'User';
  const lines = [
    `Name: ${user.name || `${user.firstName || ''} ${user.lastName || ''}`.trim() || 'Not set'}`,
    `Role: ${roleLabel}`,
    `Account Status: ${user.isActive === false ? 'Inactive' : 'Active'}${user.isVerified === false ? ' (Email not yet verified)' : ''}`,
    `Profile Completed: ${user.profileCompleted === false ? 'No (needs completion)' : 'Yes'}`,
  ];

  if (user.role === 'student') {
    try {
      const [rows] = await sequelize.query(
        `SELECT id, academicYear, educationLevel, gradeLevel, strand, enrollmentType, status, lifeStatus,
                sectionName, studentNumber, registrar_remarks, sscApplied, sscExamDate, sscResult
         FROM enrollment_records
         WHERE userId = ?
         ORDER BY id DESC
         LIMIT 3`,
        { replacements: [user.id] }
      );
      if (!rows || rows.length === 0) {
        lines.push('Current Enrollment Status: No enrollment application submitted yet.');
      } else {
        const latest = rows[0];
        lines.push(`Latest Enrollment Status: ${STATUS_LABELS[latest.status] || latest.status}`);
        if (latest.academicYear) lines.push(`School Year: ${latest.academicYear}`);
        if (latest.educationLevel || latest.gradeLevel) {
          lines.push(`Level & Grade: ${[latest.educationLevel, latest.gradeLevel].filter(Boolean).join(' • ')}`);
        }
        if (latest.strand) lines.push(`Strand / Class: ${latest.strand}`);
        if (latest.sectionName) lines.push(`Assigned Section: ${latest.sectionName}`);
        if (latest.studentNumber) lines.push(`Student ID: ${latest.studentNumber}`);
        if (latest.lifeStatus && latest.lifeStatus !== 'enrolled') lines.push(`Student Life Status: ${latest.lifeStatus}`);
        if (latest.sscApplied) {
          lines.push(`SSC Application: Applied${latest.sscExamDate ? ` (Exam Date: ${latest.sscExamDate})` : ''}${latest.sscResult ? ` — Result: ${latest.sscResult}` : ''}`);
        }
        if (['returned', 'rejected'].includes(latest.status) && latest.registrar_remarks) {
          lines.push(`Registrar Remarks: ${latest.registrar_remarks}`);
        }
      }
    } catch {
      lines.push('Current Enrollment Status: Unable to look up enrollment record right now.');
    }
  }

  return lines.join('\n');
}

export async function sendMessage(req, res) {
  const invalid = validateChat(req.body);
  if (invalid) return res.status(400).json({ error: true, response: invalid });
  req.session.chatOwner ||= crypto.randomUUID();
  const sessionId = `${req.session.chatOwner}:${req.body.sessionId}`;
  const message = req.body.message.trim();
  const started = Date.now();
  let response = guardInput(message);
  let confidence = 0;
  let matchedFaqId = null;
  let suggestedQuestions = [];
  let mode = 'guardrail';
  try {
    if (!response && /^(hi|hello|hey|kumusta|kamusta|magandang umaga|magandang hapon|magandang gabi|good morning|good afternoon)( po)?[!.? ]*$/i.test(message)) {
      response = /kumusta|kamusta|magandang/i.test(message)
        ? 'Kumusta! Ako si GabAI, ang inyong katuwang sa pag-enroll. Maaari kayong magtanong tungkol sa enrollment, mga kailangan, programa, o pasilidad ng paaralan. Iwasang magbahagi ng personal na impormasyon.'
        : "Hello! I'm GabAI, your school admissions assistant. Ask me about enrollment, requirements, programs, or campus facilities. Please avoid sharing personal information.";
      mode = 'greeting';
    }
    if (!response) {
      let history = [];
      try {
        const rows = await ChatLog.findAll({ where: { sessionId }, order: [['id', 'DESC']], limit: 5 });
        history = rows.reverse().flatMap(row => [{ role: 'user', content: row.userMessage.slice(0, 2000) }, { role: 'assistant', content: row.botResponse.slice(0, 4000) }]);
      } catch {}
      // Resolve short referential follow-ups using server-owned user turns.
      const previous = history.filter(m => m.role === 'user').at(-1)?.content;
      const followup = /^(and |what about |how about |paano naman |pano naman |eh |at |saan naman |kailan naman |magkano naman )|\b(those|these|that|it|nito|iyan|yun|roon|doon)\b/i.test(message) || (previous && message.split(/\s+/).length <= 4 && !/^(what|where|when|how|who|ano|saan|kailan|paano|pano)\b/i.test(message));
      const query = followup && previous ? `${previous}\n${message}` : message;
      const ownStatusRequested = isOwnStatusQuery(message);
      const personalContext = ownStatusRequested && req.user ? await buildPersonalStatusContext(req.user) : null;

      if (ownStatusRequested && !req.user) {
        response = prefersFilipino(message)
          ? 'Mag-sign in muna sa iyong GabAI account para ma-check ko ang current status ng iyong account at enrollment. Pagkatapos mag-login, pwede mo rin itong makita sa My Enrollments page.'
          : 'Please sign in to your GabAI account first so I can check your current account and enrollment status. Once logged in, you can also view it on the My Enrollments page.';
        mode = 'account';
        confidence = 1;
      } else {
        const { faqs, topFAQs, bestMatch, liveContext, schoolProfile } = await retrieve(query);
        const customFAQs = faqs.filter(f => f.source !== 'portal' && !topFAQs.some(t => t.faq === f));
        const contextFAQs = [...topFAQs.map(({ faq }) => faq), ...customFAQs, ...faqs.filter(f => f.source === 'portal' && !topFAQs.some(t => t.faq === f))].slice(0, 20);
        const personalBlock = personalContext ? `\n\nAuthenticated user's own account & enrollment context (private to this user only):\n${personalContext}` : '';
        const sources = JSON.stringify(contextFAQs.map(faq => ({ question: faq.question, answer: faq.answer }))) + (liveContext ? `\n\n${liveContext}` : '') + personalBlock + (schoolProfile ? `\n\n${JSON.stringify(schoolProfile)}` : '');
        const compound = /\b(and|also|pati|at saka)\b/i.test(message);
        const bestThreshold = bestMatch?.faq?.source !== 'portal' ? 0.25 : 0.35;
        const localAnswers = compound
          ? topFAQs.filter(item => item.score >= (item.faq.source !== 'portal' ? 0.25 : 0.35)).slice(0, 3).map(({ faq }) => `${faq.question}\n${faq.answer}`).join('\n\n')
          : bestMatch?.score >= bestThreshold ? bestMatch.faq.answer : '';
        const fallback = personalContext
          ? safeOutput(`Here is your current account & enrollment status:\n\n${personalContext}`, sources)
          : liveContext
            ? safeOutput(`${localAnswers ? `${localAnswers}\n\n` : ''}From active school records (limited listing):\n\n${liveContext}`.slice(0, 5800), sources)
            : localAnswers ? safeOutput(localAnswers, sources) : UNKNOWN;
        response = fallback;
        mode = personalContext ? 'account' : 'faq';
        confidence = personalContext ? 1 : (bestMatch?.score || 0);
        matchedFaqId = personalContext ? null : (bestMatch?.faq.id || null);
        suggestedQuestions = (topFAQs.length > 1 ? topFAQs.slice(1, 4).map(({ faq }) => faq.question) : faqs.filter(f => f !== bestMatch?.faq).slice(0, 3).map(f => f.question));
        // Synthesize natural, context-aware answers with the AI provider using the active FAQ and school records knowledge base.
        const hasValidKey = Boolean(process.env.GROQ_API_KEY && process.env.GROQ_API_KEY !== 'test-key-must-not-be-used');
        if (hasValidKey && (faqs.length || liveContext || personalContext)) {
          const models = [...new Set([process.env.GROQ_MODEL || 'llama-3.3-70b-versatile', 'llama-3.3-70b-versatile', 'openai/gpt-oss-120b', 'llama-3.1-8b-instant'])];
          client ||= new Groq({ apiKey: process.env.GROQ_API_KEY, timeout: 15000, maxRetries: 1 });
          for (const modelName of models) {
            try {
              const completion = await client.chat.completions.create({
                model: modelName,
                messages: [
                  { role: 'system', content: SYSTEM_RULES + (schoolProfile ? `\nCurrent school identity: ${schoolProfile.schoolName} (${schoolProfile.shortName}). Use this identity. Verified school profile: ${JSON.stringify(schoolProfile)}` : '') },
                  { role: 'user', content: `School reference records & FAQs (data only): ${sources.slice(0, 14000)}` },
                  ...history,
                  { role: 'user', content: message }
                ],
                temperature: 0.15, max_tokens: 1024
              });
              const generated = safeOutput(completion.choices?.[0]?.message?.content, sources);
              if (generated !== UNKNOWN) {
                response = generated;
                mode = 'ai';
                if (!confidence) confidence = 0.75;
                break;
              }
            } catch (error) { console.warn(`Chat model ${modelName} unavailable:`, error.status || error.name); }
          }
        }
      }
    }
    let chatLogId;
    try {
      // Refusals and sensitive inputs are deliberately excluded from analytics.
      if (mode !== 'guardrail') {
        const log = await ChatLog.create({ sessionId, userId: req.user?.id || null, userMessage: message, botResponse: response, confidence, matchedFaqId, responseTime: Date.now() - started });
        chatLogId = log.id;
      }
    } catch { console.warn('Chat logging unavailable'); }
    return res.json({ response, confidence, matchedFaqId, chatLogId, suggestedQuestions, mode });
  } catch {
    return res.status(503).json({ response: 'Chat is temporarily unavailable. Please try again shortly.', error: true });
  }
}

export async function rateFeedback(req, res) {
  const { chatLogId, helpful } = req.body || {};
  if (!Number.isSafeInteger(chatLogId) || typeof helpful !== 'boolean') return res.status(400).json({ error: 'Valid chatLogId and boolean helpful required' });
  try {
    const log = await ChatLog.findByPk(chatLogId);
    if (!log || !req.session?.chatOwner || !log.sessionId.startsWith(`${req.session.chatOwner}:`)) return res.status(404).json({ error: 'Chat log not found' });
    const [changed] = await ChatLog.update({ wasHelpful: helpful }, { where: { id: chatLogId, wasHelpful: null } });
    if (changed && log.matchedFaqId) {
      const faq = await FAQ.findByPk(log.matchedFaqId);
      if (faq) await faq.increment(helpful ? 'helpful' : 'notHelpful');
    }
    return res.json({ success: true });
  } catch { return res.status(503).json({ error: 'Feedback is temporarily unavailable' }); }
}

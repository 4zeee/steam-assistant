// Optional email delivery for feedback, via SMTP (Gmail, Outlook, Resend,
// SendGrid, etc. — anything that speaks SMTP). Configured entirely by env vars;
// when unset, feedback is only written to the local log.
import nodemailer from "nodemailer";

const env = () => ({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT) || 587,
  user: process.env.SMTP_USER,
  pass: process.env.SMTP_PASS,
  to: process.env.FEEDBACK_TO,
  from: process.env.FEEDBACK_FROM || process.env.SMTP_USER,
});

export const mailConfigured = () => {
  const e = env();
  return Boolean(e.host && e.user && e.pass && e.to);
};

let transporter = null;
function getTransporter() {
  if (transporter) return transporter;
  const e = env();
  transporter = nodemailer.createTransport({
    host: e.host,
    port: e.port,
    secure: process.env.SMTP_SECURE === "true" || e.port === 465,
    auth: { user: e.user, pass: e.pass },
  });
  return transporter;
}

// Strip CR/LF so user-supplied values can't be smuggled into email headers.
const oneLine = (s) => String(s || "").replace(/[\r\n]+/g, " ").trim();
const validEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || ""));

// Throttle outbound emails to avoid hammering the SMTP server under load.
let lastEmailSentAt = 0;
const EMAIL_THROTTLE_MS = 2_000; // 1 email per 2 seconds

export async function sendFeedbackEmail({ category, message, email }) {
  const now = Date.now();
  if (now - lastEmailSentAt < EMAIL_THROTTLE_MS) return; // silently skip under load
  lastEmailSentAt = now;

  const e = env();
  const cat = oneLine(category).slice(0, 40) || "general";
  const replyTo = validEmail(email) ? email : undefined;
  return getTransporter().sendMail({
    from: e.from,
    to: e.to,
    replyTo,
    subject: `[Ludus] ${cat} feedback`,
    text: `Category: ${cat}\nFrom: ${replyTo || "(anonymous)"}\n\n${String(message || "").slice(0, 5000)}`,
  });
}

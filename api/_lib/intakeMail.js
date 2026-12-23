/**
 * Every intake email, in one place. RULE: a name and a login link, nothing else. Never an answer,
 * never which problem, never the signed waiver.
 */
import { Resend } from 'resend';

const SITE = 'https://counselinghomework.com';
export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const oneLine = (s) => String(s || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 120);

const page = (greetName, lines, button, href) => `
  <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
    <p>Hi${greetName ? ` ${escapeHtml(greetName)}` : ''},</p>
    ${lines.map((l) => `<p>${l}</p>`).join('\n    ')}
    <p style="margin: 1.5rem 0;">
      <a href="${href}" style="background:#2c5282;color:#fff;padding:12px 24px;border-radius:6px;text-decoration:none;display:inline-block;">${button}</a>
    </p>
    <p style="color:#718096;font-size:14px;">You'll be asked to sign in. For privacy, nothing about the forms is in this email.</p>
  </div>`;

const forCounselor = (subject, line) => ({ personName, counselorName, counseleeDocId }) => {
  const who = oneLine(personName) || 'Your counselee';
  return {
    subject: subject(who),
    html: page(oneLine(counselorName), [line(escapeHtml(who))], 'Open their page', `${SITE}/?counselee=${encodeURIComponent(counseleeDocId)}`),
  };
};
const forPerson = (subject, line) => ({ personName, counselorName }) => ({
  subject,
  html: page(oneLine(personName), [line(escapeHtml(oneLine(counselorName) || 'Your counselor')), 'It saves as you go, so you can stop and come back anytime.'], 'Open my forms', `${SITE}/intake`),
});

export const MAIL = {
  // to the counselor
  firstLogin: forCounselor((w) => `${w} signed in for the first time`, (w) => `<strong>${w}</strong> has signed in to Counseling Homework for the first time.`),
  accepted: forCounselor((w) => `${w} accepted your invite`, (w) => `<strong>${w}</strong> already had an account, and has accepted your invite.`),
  done: forCounselor((w) => `${w} finished their forms`, (w) => `<strong>${w}</strong> has finished everything you sent.`),
  headsUp: forCounselor((w) => `${w} hasn't finished their forms yet`, (w) => `It has been a week and <strong>${w}</strong> hasn't finished the forms you sent. You may want to check in.`),
  // to the person
  sent: forPerson('Forms from your counselor', (c) => `<strong>${c}</strong> has some forms for you to fill out before you meet.`),
  remind: forPerson('A reminder about your counseling forms', (c) => `Just a reminder that the forms from <strong>${c}</strong> aren't finished yet.`),
};

/** The one way intake mail leaves. Throws if it did not go, so the caller can let it be retried. */
export async function sendIntakeMail(kind, to, data) {
  if (!process.env.RESEND_API_KEY) throw new Error('Email is not set up');
  const { subject, html } = MAIL[kind](data);
  const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
    from: 'GCC Counseling <noreply@counselinghomework.com>', to, subject, html,
  });
  if (error) throw new Error(error.message || 'Email was not accepted');
}

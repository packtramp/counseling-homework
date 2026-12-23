import React from 'react';
import { useNavigate } from 'react-router-dom';

export default function HelpPage() {
  const navigate = useNavigate();
  const handleBack = () => {
    navigate(-1);
  };

  const sectionStyle = { marginBottom: 32 };
  const h2Style = { fontSize: '1.2rem', color: '#2c5282', borderBottom: '2px solid #e2e8f0', paddingBottom: 6, marginBottom: 12 };
  const h3Style = { fontSize: '1rem', color: '#2d3748', marginBottom: 6, marginTop: 16 };
  const pStyle = { margin: '6px 0', fontSize: '0.92rem' };
  const ulStyle = { margin: '6px 0 12px', paddingLeft: 20, fontSize: '0.92rem' };

  return (
    <div style={{ maxWidth: 720, margin: '0 auto', padding: '24px 16px', fontFamily: 'inherit', lineHeight: 1.6, color: '#2d3748' }}>
      <button
        onClick={handleBack}
        style={{ background: 'none', border: 'none', color: '#3182ce', cursor: 'pointer', fontSize: '0.95rem', marginBottom: 16, padding: 0 }}
      >
        &larr; Back
      </button>

      <div style={{ background: '#ebf8ff', border: '1px solid #bee3f8', borderRadius: 8, padding: '12px 16px', marginBottom: 16, fontSize: '0.85rem', color: '#2b6cb0', lineHeight: 1.5 }}>
        <strong>Beta Notice:</strong> This app is currently in beta. Please do not enter any personal information you would not want others to discover. The app is in active development and data may not be fully secure. We are continuously testing and improving security as we go.
      </div>

      <h1 style={{ fontSize: '1.5rem', marginBottom: 4 }}>Help &amp; How It Works</h1>
      <p style={{ color: '#718096', fontSize: '0.85rem', marginTop: 0 }}>Everything you need to know about Counseling Homework</p>

      {/* Getting Started */}
      <div style={sectionStyle}>
        <h2 style={h2Style}>Getting Started</h2>
        <p style={pStyle}>
          Counseling Homework is a simple app for tracking homework assigned by your biblical counselor. Open the app, see what's due, tap to complete it, done.
        </p>
        <p style={pStyle}>
          When you first sign up, your counselor can add you as a counselee, or you can use the app independently to track your own growth. You can also invite friends as <strong>accountability partners</strong> to see your progress and encourage you along the way.
        </p>
      </div>

      {/* Adding Homework & Goals */}
      <div style={sectionStyle}>
        <h2 style={h2Style}>Adding Homework &amp; Goals</h2>
        <p style={pStyle}>
          You don't have to wait for a counselor to assign homework — you can add your own goals and tasks at any time.
        </p>

        <h3 style={h3Style}>How to Add Homework</h3>
        <ol style={ulStyle}>
          <li>From your dashboard, scroll to the <strong>Homework</strong> section</li>
          <li>Tap <strong>"+ Add Homework"</strong></li>
          <li>Enter a title (e.g., "Read Psalm 1 daily" or "Memorize Romans 8:1")</li>
          <li>Choose the type: <strong>Recurring Task</strong> or <strong>Memorization</strong></li>
          <li>Set the frequency — how often you need to do it:
            <ul style={{ marginTop: 4 }}>
              <li><strong>Daily</strong> — Every day</li>
              <li><strong>X times per week</strong> — A set number of times each week (e.g., 3x/week)</li>
            </ul>
          </li>
          <li>Set a due date (when the assignment ends)</li>
          <li>Tap <strong>Save</strong> — it appears on your dashboard immediately</li>
        </ol>
        <p style={pStyle}>
          Each day, just tap the <strong>checkbox</strong> next to a homework item to mark it done. The app tracks your completions and shows your progress toward weekly targets.
        </p>

        <h3 style={h3Style}>Forms From Your Counselor</h3>
        <p style={pStyle}>
          Before you meet, your counselor may send you a consent form to sign and some questions about you. When there&apos;s something to fill out, you&apos;ll see <strong>"Your counselor sent you forms"</strong> at the top of your dashboard. It saves as you go, so you can stop and come back. Only you and your counselor can see your answers, and your counselor sees them once you submit. You can keep doing homework while the forms are unfinished.
        </p>
        <p style={pStyle}>
          <strong>Counselors:</strong> tick Waiver, Full PDI or Short PDI when you add a counselee, or later from the <strong>Forms</strong> line on their page. The Full PDI is the whole questionnaire (6 steps, about 10 minutes). The Short PDI is just their name, phone and email, what the problem is, what they&apos;ve done about it and what they want from you, plus an optional checklist (about 3 minutes). You can send the Full one later and their short answers will already be filled in. Tap that line to see what&apos;s sent, started or done, and to open or print a finished form. You&apos;ll get an email the first time they sign in and one when everything you sent is finished. If they already had an account, their forms are emailed to them once they accept your invite.
        </p>

        <h3 style={h3Style}>If You Have a Counselor</h3>
        <p style={pStyle}>
          Your counselor can also assign homework to you. These items show up on your dashboard automatically. You can complete counselor-assigned homework the same way — just tap to check it off.
        </p>
      </div>

      {/* Navigation */}
      <div style={sectionStyle}>
        <h2 style={h2Style}>Navigation</h2>
        <p style={pStyle}>
          The app uses a <strong>bottom navigation bar</strong> with five tabs:
        </p>
        <ul style={ulStyle}>
          <li><strong>Heart Journals</strong> — Create and view Heart Journals</li>
          <li><strong>Think Lists</strong> — View and review your Think Lists</li>
          <li><strong>Home</strong> (center) — Your main dashboard. Tap again to return from any sub-view.</li>
          <li><strong>Journaling</strong> — Free-form journal entries</li>
          <li><strong>Settings</strong> — Account settings, reminders, and support</li>
        </ul>
      </div>

      {/* Your Dashboard */}
      <div style={sectionStyle}>
        <h2 style={h2Style}>Your Dashboard</h2>
        <p style={pStyle}>
          Your dashboard is your home base. At the top you'll see your name, your streaks, and any encouragement you've received. Below that are your homework items, journals, and think lists.
        </p>

        <h3 style={h3Style}>Homework Items</h3>
        <p style={pStyle}>
          Homework can be assigned by your counselor or created by you. Each item has a schedule (daily, X times per week, etc.) and a due date. Tap the checkbox to mark it complete for the day.
        </p>
        <ul style={ulStyle}>
          <li><strong>Recurring tasks</strong> — Things to do daily or X times per week (e.g., "Read Romans 8 daily")</li>
          <li><strong>Memorization</strong> — Scripture memory assignments to check off as you practice</li>
        </ul>
        <p style={pStyle}>
          Some homework items are linked to journals or think lists. These show a small icon next to the title — tap the item to jump directly to the linked journal or think list.
        </p>

        <h3 style={h3Style}>Heart Journals</h3>
        <p style={pStyle}>
          Heart Journals help you process emotions and situations biblically. When something triggers a strong reaction, open a Heart Journal to walk through what happened, what you felt, what you thought, and what Scripture says about it.
        </p>

        <h3 style={h3Style}>Think Lists</h3>
        <p style={pStyle}>
          Think Lists are collections of truth statements to review throughout your day. Your counselor (or you) can create lists of biblical truths to meditate on. The app reminds you to review them at times you choose.
        </p>

        <h3 style={h3Style}>Journals</h3>
        <p style={pStyle}>
          Free-form journaling space to help you journal regularly on things like thankfulness or God's mercy — to help you change habits and low views of God and His sovereign hand. Your counselor can see these to understand how you're doing between sessions.
        </p>
      </div>

      {/* Streaks */}
      <div style={sectionStyle}>
        <h2 style={h2Style}>Streaks</h2>
        <p style={pStyle}>
          You'll see two numbers next to your name: <strong>streak</strong> and <strong>days</strong>. They measure different things.
        </p>

        <h3 style={h3Style}>Streak (day streak)</h3>
        <p style={pStyle}>
          The goal of the streak is to track <strong>daily activity in God's Word</strong> — not necessarily completeness. It's about showing up each day, not being perfect. Your streak counts how many days in a row you've kept showing up. Rest days don't add to it, but they don't necessarily end it either.
        </p>
        <ul style={ulStyle}>
          <li><strong>Check off at least 1 item</strong> — Your streak goes up by one</li>
          <li><strong>Skip a day, but still on track</strong> — If you take a day off but you still have enough days left in the week to meet all your targets, your streak <strong>holds</strong>. It doesn't go up, but it doesn't reset.</li>
          <li><strong>Miss a week's target</strong> — On the day it becomes <strong>mathematically impossible</strong> for an item to hit its weekly target, your streak resets to zero. This happens <strong>once</strong> per missed week — the reset lands on the day the item became unreachable, and then your streak starts climbing again the very next day you do something. One blown item doesn't keep punishing you all week.</li>
          <li><strong>"I forgot yesterday" heals it</strong> — If you actually did the work and just forgot to log it, backfilling yesterday recalculates everything, including your streak.</li>
          <li><strong>Vacation freezes it</strong> — While vacation mode is on, your streak won't grow, but it won't reset either.</li>
        </ul>
        <p style={pStyle}>
          <strong>Example:</strong> You have a "5 times per week" item. By Thursday you've already done all 5. Friday and Saturday you rest — your streak holds (it doesn't go up, but it doesn't reset). On Sunday you check something off and it goes up again.
        </p>
        <p style={pStyle}>
          <strong>Overachievers:</strong> Already hit your weekly target? You can still check it off again for extra credit (6/5, 7/5, etc.) — and your streak will increase for that day.
        </p>
        <p style={pStyle}>
          <strong>Important:</strong> Your streak tracks whether you <em>showed up</em>, not whether every single item is on track. After a reset day has passed, it's possible to have a growing streak while an item still shows "behind" — the streak rewards daily effort, while the behind status looks at each item's week individually.
        </p>

        <h3 style={h3Style}>Days (total days)</h3>
        <p style={pStyle}>
          Your <strong>days</strong> number is a lifetime count of every day you've completed at least one thing — across all your homework, past and present. It only goes up. It <strong>never resets</strong>, no matter what. Think of it as your total track record of showing up, even through hard seasons.
        </p>
        <p style={pStyle}>
          <em>Note: streak and days measure different things, so the numbers won't always match up. That's normal — streak counts consecutive momentum, days counts lifetime faithfulness.</em>
        </p>
      </div>

      {/* Accountability Partners */}
      <div style={sectionStyle}>
        <h2 style={h2Style}>Accountability Partners</h2>
        <p style={pStyle}>
          Accountability Partners (APs) are people who can see your homework progress and encourage you. This is a two-way relationship — both people can see each other's data.
        </p>

        <h3 style={h3Style}>Adding an AP</h3>
        <ul style={ulStyle}>
          <li>Open the <strong>Accountability Partners</strong> section on your dashboard</li>
          <li>Search for someone by name or email</li>
          <li>If they already have an account, send a <strong>partner request</strong></li>
          <li>If they don't have an account, send an <strong>invite</strong> — they'll get an email to sign up</li>
          <li>Once they accept, you'll both appear on each other's dashboards</li>
        </ul>

        <h3 style={h3Style}>What Your AP Sees</h3>
        <p style={pStyle}>
          Your AP can see your homework list, whether you've completed items, your streaks, your journals, and your think lists. They <strong>cannot</strong> edit your homework — it's read-only for them.
        </p>

        <h3 style={h3Style}>AP Tiles</h3>
        <p style={pStyle}>
          Each AP appears as a color-coded tile on your dashboard. The color and label tell you where they stand:
        </p>
        <ul style={ulStyle}>
          <li><strong style={{ color: '#38a169' }}>Green — "On track"</strong> — They've completed their homework for today</li>
          <li><strong style={{ color: '#d69e2e' }}>Yellow — "Required today"</strong> — They need to complete something today or they'll fall behind this week</li>
          <li><strong style={{ color: '#718096' }}>Gray — "No activity today"</strong> — They haven't done anything today, but still have buffer days to catch up this week</li>
          <li><strong style={{ color: '#e53e3e' }}>Red — "Behind"</strong> — They've missed enough that they can't catch up this week even with max effort</li>
        </ul>
        <p style={pStyle}>
          Each tile also shows two circles:
        </p>
        <ul style={ulStyle}>
          <li><strong style={{ color: '#38a169' }}>Green circle ("streak")</strong> — Their <strong>day streak</strong> (consecutive days showing up; resets once on the day an item's week becomes unreachable, then climbs again)</li>
          <li><strong style={{ color: '#2b6cb0' }}>Blue circle ("days")</strong> — Their <strong>total days</strong> (lifetime count of days with at least one completion — never resets)</li>
        </ul>
        <p style={pStyle}>
          A gray circle with "0" means their streak has reset. See the <strong>Streaks</strong> section above for how the streak and days numbers grow and reset.
        </p>
      </div>

      {/* Encouragement System */}
      <div style={sectionStyle}>
        <h2 style={h2Style}>Encouragement (Cheers, Nudges, Messages)</h2>
        <p style={pStyle}>
          You can encourage your APs and counselees using three actions, found at the bottom of each person's tile:
        </p>
        <ul style={ulStyle}>
          <li><strong>👍 Cheer</strong> — A thumbs-up to recognize their hard work</li>
          <li><strong>👊 Nudge</strong> — A friendly fist bump to encourage them to stay on track</li>
          <li><strong>💬 Message</strong> — A short personal message (up to 500 characters)</li>
        </ul>
        <p style={pStyle}>
          Each action sends an <strong>immediate email</strong> to the recipient. You can send one of each type per person per day.
        </p>
        <p style={pStyle}>
          You can see your own received cheers, nudges, and messages on your dashboard greeting area. Only <strong>you</strong> see your own counts — other people can't see how many you've received.
        </p>
      </div>

      {/* Prayer Requests */}
      <div style={sectionStyle}>
        <h2 style={h2Style}>Prayer Requests</h2>
        <p style={pStyle}>
          Share prayer needs with your accountability partners and counselor. You'll find the <strong>Prayer Requests</strong> tile on the right side of your dashboard, below your journals.
        </p>
        <ul style={ulStyle}>
          <li><strong>Adding a request:</strong> Click the 🙏+ button, type your prayer request (up to 500 characters), and set an end date (defaults to 1 week out). When you submit, all your APs and your counselor will receive an email.</li>
          <li><strong>End date:</strong> Prayer requests automatically disappear after the end date. This keeps requests fresh and relevant. You can always add a new one or extend an existing one.</li>
          <li><strong>"Prayed" button:</strong> When someone sees your prayer request, they can click the 🙏 button to let you know they prayed for you. You'll receive an email (max 1 per person per day).</li>
          <li><strong>Prayer counter:</strong> The 🙏 counter on your dashboard shows how many times others have prayed for your requests. Click it to see who prayed and when.</li>
          <li><strong>Editing:</strong> You can edit your own prayer requests to update the text, change the end date, or add an outcome describing how God answered.</li>
          <li><strong>Deleting:</strong> You can delete a prayer request at any time. This removes it from everyone's view.</li>
        </ul>
        <p style={pStyle}>
          Your counselor's prayer requests are private and not visible to counselees. Prayer requests only flow upward to your support network.
        </p>
      </div>

      {/* Email Reminders */}
      <div style={sectionStyle}>
        <h2 style={h2Style}>Email Reminders</h2>
        <p style={pStyle}>
          The app can send you up to 3 email reminders per day to help you stay on track with your homework. You control the schedule in <strong>Account Settings &gt; Reminders</strong>. Reminders never send between midnight and 3 AM — the earliest slot that fires is 3:00 AM.
        </p>
        <ul style={ulStyle}>
          <li><strong>Reminder 1</strong> — Your daily overview showing all homework and progress</li>
          <li><strong>Reminders 2 &amp; 3</strong> — Only sent if you have items that are behind or critical</li>
        </ul>
        <p style={pStyle}>
          You pick the times for each reminder slot (e.g., 9 AM, 3 PM, 8 PM). If you're all caught up, the later reminders won't bother you.
        </p>
      </div>

      {/* For Counselors */}
      <div style={sectionStyle}>
        <h2 style={h2Style}>For Counselors</h2>
        <p style={pStyle}>
          If you're a counselor, you'll see a <strong>"My Counselees"</strong> section on your dashboard (in the ME tab) in addition to your own homework area.
        </p>

        <h3 style={h3Style}>Adding Counselees</h3>
        <ul style={ulStyle}>
          <li>Click <strong>"+ Add Counselee"</strong> in the My Counselees section</li>
          <li>Enter their name and email — they'll receive an invite to create their account</li>
          <li><strong>Already have an account?</strong> When you type their email the app recognizes it: no password needed, the button changes to <strong>Send</strong>. They'll see a request on their dashboard; once they tap <strong>Accept</strong>, their current homework (with its history) comes over to you and you can edit it. Until then their card says "Waiting for them to accept"</li>
          <li>You can also add counselees without an email (offline tracking) and activate their login later</li>
        </ul>

        <h3 style={h3Style}>Managing Homework</h3>
        <ul style={ulStyle}>
          <li>Click on a counselee to open their detail view</li>
          <li>Assign recurring tasks, memorization, think lists, and more</li>
          <li>Set frequency (daily, X/week) and due dates</li>
          <li>View their completion history and streaks</li>
          <li>Edit or remove homework items as needed</li>
        </ul>

        <h3 style={h3Style}>Session Notes</h3>
        <p style={pStyle}>
          Record notes from each counseling session. Both you and your counselee can add notes — helpful for tracking discussion points, action items, and progress over time.
        </p>
        <p style={pStyle}>
          <strong>End session:</strong> open a session and tap <strong>End session</strong> when you finish. It stamps the current date and time as the end (and fills the length if you left it blank) and logs it in the activity history. The end time stays editable &mdash; change it in the <strong>Ended</strong> box or clear it with &times;. Read-only partners see the end time but can&apos;t change it.
        </p>

        <h3 style={h3Style}>Partners (Read Only)</h3>
        <p style={pStyle}>
          Let someone walking alongside a counselee (for example, their community group leader) <strong>read along</strong>. Open the counselee and tap <strong>+ Partner</strong> under their contact info, enter the partner&apos;s email, then <strong>Find</strong>:
        </p>
        <ul style={ulStyle}>
          <li><strong>They have an account:</strong> tap <strong>Add partner</strong>. They see it right away.</li>
          <li><strong>No account yet:</strong> tap <strong>Send invite</strong>. They get the sign-up email; once they sign up (and you approve the account), tap <strong>Link now</strong> on their row.</li>
          <li><strong>Notes</strong> box: on = they can read your notes for each session. Off = homework and session dates only. Change it any time.</li>
          <li><strong>&times;</strong> removes them; they lose access immediately.</li>
        </ul>
        <p style={pStyle}>
          A partner sees the counselee&apos;s homework and progress and the session list, <strong>read only</strong> (a &ldquo;Read only &mdash; partner&rdquo; tile on their dashboard). They never see your Overall Summary &amp; Goals, journals, heart journals, contact info, and can&apos;t check anything off, edit or message from there. The counselee doesn&apos;t need a login.
        </p>

        <h3 style={h3Style}>Daily Summary Email</h3>
        <p style={pStyle}>
          Each evening at 11 PM, you receive a summary email listing all your active counselees with their status: on track, behind, or complete. This helps you know who might need extra follow-up.
        </p>

        <h3 style={h3Style}>Graduating Counselees</h3>
        <p style={pStyle}>
          When a counselee completes their counseling program, you can <strong>graduate</strong> them. Graduated counselees move to a separate tab and stop receiving reminders, but their data is preserved. You can reactivate them at any time.
        </p>
      </div>

      {/* Requesting a Counselee Account */}
      <div style={sectionStyle}>
        <h2 style={h2Style}>Getting a Counselee Account</h2>
        <p style={pStyle}>
          If you're seeking biblical counseling and want to use this app:
        </p>
        <ul style={ulStyle}>
          <li>Ask your counselor if they use Counseling Homework</li>
          <li>Your counselor will send you an invite email with a link to create your account</li>
          <li>Once you sign up, you'll be automatically linked to your counselor</li>
          <li>You can also sign up on your own and use the app independently for personal growth — no counselor required</li>
          <li>Already using the app on your own? Your counselor can send you a request. Tap <strong>Accept</strong> and your current homework and its history move under your counselor, who can then edit it</li>
        </ul>
      </div>

      {/* Vacation Mode */}
      <div style={sectionStyle}>
        <h2 style={h2Style}>Vacation Mode</h2>
        <p style={pStyle}>
          Going on a trip or need a break? Turn on <strong>Vacation Mode</strong> in Settings to pause your homework tracking.
        </p>
        <ul style={ulStyle}>
          <li><strong>What it does:</strong> Homework is automatically marked complete each day while you're away. Your streaks are frozen (they won't grow, but they won't reset either).</li>
          <li><strong>Email reminders:</strong> Paused — you won't receive any reminder emails while on vacation.</li>
          <li><strong>AP tiles:</strong> Your accountability partners will see a blue "Vacation" badge on your tile so they know you're away.</li>
          <li><strong>Turning it off:</strong> When you return, turn off Vacation Mode in Settings. Your homework picks up right where you left off.</li>
        </ul>
      </div>

      {/* Account Settings */}
      <div style={sectionStyle}>
        <h2 style={h2Style}>Account Settings</h2>
        <p style={pStyle}>
          Access Account Settings by tapping the <strong>Settings</strong> icon (gear) in the bottom navigation bar. From there you can:
        </p>
        <ul style={ulStyle}>
          <li>Update your name and profile photo</li>
          <li>Change your email or phone number</li>
          <li>Configure your reminder schedule (times and days)</li>
          <li><strong>Update the app</strong> — Settings &gt; About &gt; "Get latest version" forces the app to fetch the newest release. Use it if your screen ever looks outdated or misaligned.</li>
          <li>Turn email reminders on or off</li>
          <li>Toggle Vacation Mode on or off</li>
          <li>Send feedback or report issues</li>
        </ul>

        <h3 style={h3Style}>Your Activity History</h3>
        <p style={pStyle}>
          Every homework check-off is logged with a timestamp. Your counselor (and you) can view your activity history to see exactly what was completed and when. This log is permanent — nothing is ever deleted, so progress can always be reviewed and streaks can be verified.
        </p>
      </div>

      {/* Contact */}
      <div style={sectionStyle}>
        <h2 style={h2Style}>Need More Help?</h2>
        <p style={pStyle}>
          If you have questions or run into issues, contact your counselor directly or email <a href="mailto:roby@dorsettgroup.com" style={{ color: '#3182ce' }}>roby@dorsettgroup.com</a>.
        </p>
      </div>

      <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: 12, marginTop: 32, textAlign: 'center', color: '#a0aec0', fontSize: '0.8rem' }}>
        Counseling Homework &copy; {new Date().getFullYear()}
      </div>
    </div>
  );
}

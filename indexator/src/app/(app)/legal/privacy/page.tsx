import type { Metadata } from "next";
import Link from "next/link";

import { Longform, LongformSection, TemplateNotice, type TocItem } from "@/components/content";

import { LEGAL_UPDATED } from "../updated";

export const metadata: Metadata = {
  title: "Privacy notice",
  description:
    "What Indexator stores about you, the cookies it uses, who can see what, and how to delete your account.",
  alternates: { canonical: "/legal/privacy" },
};

const TOC: readonly TocItem[] = [
  { id: "summary", label: "In short" },
  { id: "what-we-store", label: "What is stored" },
  { id: "visibility", label: "Who can see what" },
  { id: "cookies", label: "Cookies" },
  { id: "emails", label: "Emails" },
  { id: "third-parties", label: "Other services" },
  { id: "retention", label: "Keeping and deleting" },
  { id: "your-rights", label: "Your choices" },
];

export default function PrivacyPage() {
  return (
    <Longform
      eyebrow="Legal"
      title="Privacy notice"
      description="What Indexator keeps about you, why, and how you control it."
      toc={TOC}
      notice={<TemplateNotice updated={LEGAL_UPDATED} />}
    >
      <LongformSection id="summary" title="In short">
        <ul>
          <li>Indexator stores what it needs to run your account and show what you build.</li>
          <li>
            It uses no advertising or analytics trackers, and it does not sell or rent personal
            data.
          </li>
          <li>
            The only cookies are the ones that keep you signed in, remember your theme, and carry a
            sign-in with Google or GitHub to completion.
          </li>
          <li>You can delete your account, and what it contains, at any time in Settings.</li>
        </ul>
      </LongformSection>

      <LongformSection id="what-we-store" title="What is stored">
        <h3>Your account</h3>
        <ul>
          <li>Email address, username, display name, and optionally a bio.</li>
          <li>
            Your password, stored only as a salted scrypt hash, never in readable form. If you sign
            in with Google or GitHub, the account identifier that provider gives Indexator, not your
            password there.
          </li>
          <li>
            Preferences: theme, default return type, display currency, notification settings, the
            topics you are interested in, and whether your profile is private.
          </li>
        </ul>
        <h3>What you create and do</h3>
        <ul>
          <li>Your indices, drafts, their versions and the companies and weights in them.</li>
          <li>
            The indices and people you follow, the indices you like and save, your collections and
            your comments.
          </li>
          <li>Notifications addressed to you, and whether you have read them.</li>
        </ul>
        <h3>To keep the service secure</h3>
        <ul>
          <li>
            Signed-in sessions: a hashed session token, when it expires, and the browser&rsquo;s
            user-agent string, so sessions can be recognised.
          </li>
          <li>
            Short-lived counters that limit repeated sign-in, sign-up and password-reset attempts.
            They are keyed by IP address, or by a hash of the email address, and only count attempts
            within a short time window.
          </li>
          <li>
            One-time password-reset tokens, stored hashed, which expire after a short time or once
            used.
          </li>
        </ul>
        <p>
          Page views of an index are counted per day as a single number, to rank what is trending.
          They are not linked to you.
        </p>
      </LongformSection>

      <LongformSection id="visibility" title="Who can see what">
        <ul>
          <li>
            <strong>Public:</strong> your username, display name, avatar and bio, your published
            public indices, your comments, and — unless your profile is private — your followers,
            who you follow and the indices you follow.
          </li>
          <li>
            <strong>Only you:</strong> your email address, private indices and drafts, saved
            indices, collections you have not made public, notifications and preferences.
          </li>
        </ul>
        <p>
          A private index is treated as if it did not exist for anyone else: it does not appear in
          search, lists, counts, previews or exports.
        </p>
      </LongformSection>

      <LongformSection id="cookies" title="Cookies">
        <p>Indexator sets only functional cookies, which the service needs to work:</p>
        <ul>
          <li>
            <strong>Session</strong> — keeps you signed in. It holds a random token, cannot be read
            by scripts on the page, and lasts up to 30 days or until you sign out.
          </li>
          <li>
            <strong>Theme</strong> — remembers whether you chose the light, dark or system theme, so
            the page does not flash the wrong colours.
          </li>
          <li>
            <strong>Sign-in with Google or GitHub</strong> — three short-lived cookies that protect
            the round trip to the provider and remember where to return you. They expire after ten
            minutes.
          </li>
        </ul>
        <p>No cookies are used for advertising, analytics or tracking across sites.</p>
      </LongformSection>

      <LongformSection id="emails" title="Emails">
        <p>
          Your email address is used to sign you in and to send messages you ask for, such as a
          password-reset link. It is not shown to other users and is not used for marketing.
        </p>
      </LongformSection>

      <LongformSection id="third-parties" title="Other services">
        <p>
          If you choose to sign in with Google or GitHub, that provider tells Indexator who you are
          and processes the sign-in under its own privacy policy. Market data providers receive
          requests for company prices, never information about you. The service is hosted by an
          infrastructure provider that stores the data on Indexator&rsquo;s behalf.
        </p>
      </LongformSection>

      <LongformSection id="retention" title="Keeping and deleting">
        <p>
          Your data is kept while your account exists. You can delete your account in{" "}
          <Link href="/settings" className="link">
            Settings
          </Link>
          . Deleting it permanently removes your profile, sessions, indices and drafts, follows,
          likes, saves, collections, comments and notifications. Copies of your public indices that
          other people made before you deleted yours remain theirs, without a link to you. The
          shared demo account cannot be deleted.
        </p>
      </LongformSection>

      <LongformSection id="your-rights" title="Your choices">
        <ul>
          <li>Change your profile details, preferences and notification settings in Settings.</li>
          <li>Make your profile private, or any of your indices private, at any time.</li>
          <li>Download the composition and history of any index you can see as CSV.</li>
          <li>Delete your account and everything in it.</li>
        </ul>
        <p>
          Depending on where you live, you may have further rights over your personal data, such as
          access or correction. The operator&rsquo;s contact details for such requests must be added
          to this notice before the service launches publicly.
        </p>
      </LongformSection>
    </Longform>
  );
}

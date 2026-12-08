import type { Metadata } from "next";
import { LegalPage, PRIVACY_EMAIL } from "../_legal/LegalPage";

export const metadata: Metadata = { title: "Delete your account · RoadAid" };

export default function DeleteAccount() {
  return (
    <LegalPage title="Delete your RoadAid account" updated="8 December 2026">
      <h2>In the app</h2>
      <ul>
        <li><strong>Customers:</strong> open RoadAid, go to Help, and tap <em>Delete my account</em>.</li>
        <li><strong>Providers:</strong> open your account page and tap <em>Delete my account</em>.</li>
      </ul>
      <p>Finish or cancel any request in progress first. The account is deleted straight away.</p>

      <h2>Without the app</h2>
      <p>Email <a className="font-bold underline" href={`mailto:${PRIVACY_EMAIL}?subject=Delete%20my%20RoadAid%20account`}>{PRIVACY_EMAIL}</a> with the subject &ldquo;Delete my RoadAid account&rdquo; from any address, giving the phone number on the account. We will confirm by SMS to that number and delete the account within 7 days.</p>

      <h2>What is deleted</h2>
      <ul>
        <li>Your name, phone number, PIN, saved vehicles, notifications and remembered phones.</li>
        <li>For providers: documents, bank details, business details and location history.</li>
      </ul>

      <h2>What is kept</h2>
      <p>Records of completed requests, payments, provider earnings and support cases are kept for as long as accounting and tax law requires, with your name and contact details removed.</p>
    </LegalPage>
  );
}

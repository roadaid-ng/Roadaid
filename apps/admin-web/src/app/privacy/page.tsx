import type { Metadata } from "next";
import { COMPANY_LEGAL_NAME, COMPANY_RC_NUMBER } from "@roadaid/shared";
import { LegalPage, PRIVACY_EMAIL } from "../_legal/LegalPage";

export const metadata: Metadata = { title: "Privacy policy · RoadAid" };

export default function PrivacyPolicy() {
  return (
    <LegalPage title="Privacy policy" updated="2 January 2027">
      <p>RoadAid connects drivers in Abuja with verified providers for emergency fuel delivery, towing and vehicle lockout help. This policy explains what the RoadAid app and website collect, why, and your rights under the Nigeria Data Protection Act 2023.</p>
      <p>RoadAid is operated by {COMPANY_LEGAL_NAME}, a company registered in Nigeria (RC {COMPANY_RC_NUMBER}), which is responsible for your personal data.</p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>Account details:</strong> your phone number, name and, if you set one, a PIN (stored only as a secure hash).</li>
        <li><strong>Location:</strong> customers share the pickup location of a request. Providers share their location while they are online, including when the phone is locked or the app is in the background, so we can offer them nearby jobs and show the customer their arrival. Location sharing stops when a provider goes offline.</li>
        <li><strong>Requests:</strong> the service, vehicle details, pickup address and notes, price, status, ratings and reviews.</li>
        <li><strong>Provider verification:</strong> identity and vehicle documents, equipment photos and business details.</li>
        <li><strong>Payments:</strong> customers pay the provider directly in cash. We record the price and whether a job was paid. The app does not ask for or store card details.</li>
        <li><strong>Device:</strong> a push-notification token, so we can tell you about your request or new jobs.</li>
        <li><strong>Maps:</strong> the maps in the app are provided by Google. Google Maps also receives device and app identifiers and information about how the map is used, how well it runs and any crashes, and handles it under the <a className="font-bold underline" href="https://policies.google.com/privacy">Google Privacy Policy</a>.</li>
        <li><strong>Support messages</strong> you send us.</li>
        <li><strong>Waitlist:</strong> if you join the &ldquo;Not in Abuja?&rdquo; waitlist on roadaid.ng, your WhatsApp number and city.</li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>To sign you in and keep your account secure.</li>
        <li>To find a nearby provider, share the provider&apos;s live location and arrival time with the customer, and let both sides call each other during an active job. Phone numbers are shown only while the job is active.</li>
        <li>To verify providers, keep a record of payments and calculate the commission providers owe RoadAid.</li>
        <li>To handle support cases, disputes and fraud, and to meet legal and tax obligations.</li>
        <li>If you turn on &ldquo;RoadAid news and offers&rdquo; in the app, to send you occasional RoadAid updates by notification, at most once a week. It is off unless you turn it on, and you can turn it off at any time.</li>
        <li>If you join the waitlist, only to message you on WhatsApp when RoadAid launches in your city. Ask us and we will remove your number.</li>
      </ul>
      <p>We do not sell your data or share it with advertisers.</p>

      <h2>Who we share it with</h2>
      <ul>
        <li>The customer or provider on your job, as described above.</li>
        <li>Service providers who run parts of RoadAid for us: Termii (SMS codes), Google Maps Platform (maps, addresses and travel times), Expo and Firebase (push notifications), and our hosting and storage providers.</li>
        <li>Authorities, where the law requires it.</li>
      </ul>

      <h2>How long we keep it</h2>
      <p>Provider location history is kept for 30 days. Account details are kept until you delete your account. Records of completed requests and payments are kept for as long as accounting and tax law requires, without your name or contact details once your account is deleted.</p>

      <h2>Your rights</h2>
      <p>You can see and correct your details in the app, ask for a copy of your data, object to its use, or delete your account. To delete your account, follow the steps on our <a className="font-bold underline" href="/delete-account">account deletion page</a>. For anything else, email <a className="font-bold underline" href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>. You can also complain to the Nigeria Data Protection Commission.</p>

      <h2>Security</h2>
      <p>Data is sent over encrypted connections. Sign-in tokens are kept in your phone&apos;s secure storage. Provider documents are private and shown to RoadAid staff only through short-lived links.</p>

      <h2>Children</h2>
      <p>RoadAid is not for people under 18.</p>

      <h2>Changes</h2>
      <p>If we change what we collect, we will update this page and ask for your agreement again in the app.</p>
    </LegalPage>
  );
}

# Upcoming features

Ideas to come back to. Nothing here is approved or built. Before building one, the client confirms it and
`SPEC.md` is updated first.

## 1. Provider face photo (suggested: before the store builds, Phase 8)

**Why:** a stranded customer should be able to check who is arriving.

**Today:** providers upload an ID document but no face photo. The customer's trip screen already has a place for the
picture, and `PROFILE_PHOTO` already exists as a document type, but nothing asks for it or fills the picture.

**Suggested:**
- Required for new providers during sign-up. An admin compares it with the ID before approval.
- Shown only to the customer on that provider's job.
- A changed photo is checked again before customers see it.
- Deleted with the account.

**To decide:** what happens to providers already approved without a photo, and whether the photo is taken with the
camera (needs a new permission) or chosen from the phone.

**Also needed:** add photos to the privacy policy, Google's Data safety form and Apple's privacy answers.

## 2. Change my password in the admin portal (suggested: soon)

**Today:** no one can change their own password. Another super admin can reset it under Admin users. Changing the
bootstrap password in the server settings does nothing once the first account exists.

**Suggested:** a "Change my password" button that asks for the current password, signs out the person's other
sessions and is written to the audit log.

## 3. Admin staff profiles with a picture (suggested: after launch)

**Today:** staff have a name, email, phone number and role, but cannot edit their own details or add a picture.

**Suggested:** a "My profile" page for name, phone number and picture. The role stays with super admins. No effect on
Google or Apple, because the portal is not part of the app.

## 4. Customer pictures (suggested: do not build)

Providers do not need them, and they are more personal data to protect and declare to the stores.

## 5. Move uploaded documents to Cloudflare R2 (client decision, 31 Dec 2026: after launch)

**Today:** provider documents are kept in Supabase on its free plan, which pauses after about a week of low activity.
While it is paused, uploads and document previews fail. It happened on 31 Dec 2026.

**Until the move:** open the Supabase dashboard at least once a week, and before each store submission.

**Needed:** build the S3 connection (`STORAGE_DRIVER=s3` is accepted by the settings but not built), a private bucket,
its keys on the server, and a copy of the existing documents. Keep the Supabase project until the copy is checked.

## 6. Customers raise the fee when nobody accepts (client, 2 Jan 2027: not now)

**Why not now:** on Bolt and Uber, drivers learn to ignore jobs until the fare goes up. RoadAid responders could do the same.

**If it comes back:**
- Show it only after responders were asked and none accepted. It does not help when nobody is online.
- Limit how much can be added, and decide whether RoadAid takes commission on the extra.
- Watch for responders who keep declining and then take the same job at a higher price.
- Change `SPEC.md` first: the price is locked once a request is sent, and surge pricing is out of scope.

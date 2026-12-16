# Clinic Launch Checklist

Work through this checklist before you invite veterinary centers and dog owners.
Do each item and mark it done. A launch without these items risks legal problems
and lost trust. See `docs/DEPLOYMENT.md` for the technical steps.

## 1. Domain and DNS

- [ ] Choose the final domain name (for example `hector.example.com`).
- [ ] Point the A record to the server IP.
- [ ] Check: `https://hector.example.com/health` shows `"status": "ok"`.
- [ ] Check the TLS certificate: the browser shows a closed padlock.
- [ ] Set `HECTOR_ENVIRONMENT=production` in `.env.prod`.

## 2. Email deliverability (SPF, DKIM, DMARC)

System emails must arrive in the inbox, not in spam.

- [ ] Register with a transactional email provider (Postmark, Mailgun, Brevo).
- [ ] Set `HECTOR_SMTP_*` values in `.env.prod` (see `docs/DEPLOYMENT.md`).
- [ ] Add the SPF record for your sending domain (provider gives the value).
- [ ] Add the DKIM record (provider gives the key).
- [ ] Add a DMARC record, for example `p=quarantine` first, `p=reject` later.
- [ ] Test: send a password-reset email to Gmail, Outlook, and web.de.
      Check that all three arrive in the inbox.

## 3. German / EU legal requirements

Get a lawyer or a legal-template service (for example a "Impressum-Generator",
"Datenschutz-Generator") for the exact texts. This list is not legal advice.

- [ ] **Impressum** (TMG/§5 DDG): operator name, address, contact, responsible
      person. Show it in the footer.
- [ ] **Datenschutzerklärung (GDPR/DSGVO)**: what data you collect, why, how
      long, who receives it. Link it in the footer.
- [ ] **Terms of use (AGB / Nutzungsbedingungen)**: rules for clinics and dog
      owners. Include the right to delete accounts.
- [ ] **Veterinary medical disclaimer**: Hector is a coordination platform,
      not a medical service. It does not give medical advice. The clinic alone
      decides about the suitability of a donor dog. State this clearly.
- [ ] **Cookie / tracking statement**: Hector needs no marketing cookies.
      Say what the platform does (session cookies only).
- [ ] **Data processing agreements (AV-Verträge)** with every processor
      (hosting provider, email provider).
- [ ] **EU hosting**: if you advertise GDPR compliance, host data in the EU
      and check where the email provider stores data.
- [ ] **TLF/TDG check for user-generated content**: show clinic names and
      profiles only after you reviewed them (admin approval already enforces
      this for clinics).

## 4. Test clinic onboarding (dry run)

- [ ] Register a test clinic with a staff account.
- [ ] Log in as admin and approve the clinic in the admin area.
- [ ] Check the clinic profile: logo, address, phone, opening hours are shown
      correctly on the public clinic page.
- [ ] Register a second test clinic and reject it. Check that the rejection
      email arrives and the clinic stays hidden.
- [ ] Test the full journey with the test clinic: create a request, search,
      respond, complete.
- [ ] Check all emails for the test clinic: correct greeting, correct links,
      correct clinic name.

## 5. Test dog owner journey

- [ ] Register a test owner account.
- [ ] Add a test dog with a photo. Check the photo upload and thumbnail.
- [ ] Set the dog to available and check the location/profile UI.
- [ ] Search for open requests as the owner. Check sort and filter.
- [ ] Respond to a request. Check the notification email.
- [ ] Log out on all devices. Check the session is gone everywhere.
- [ ] Test on a phone: every button is large enough, no horizontal scroll.

## 6. Admin operations

- [ ] Bootstrap the first admin (see `docs/DEPLOYMENT.md`).
- [ ] Change the default admin password.
- [ ] Check the Admin Audit Log UI: all admin actions appear with user, time,
      and target.
- [ ] Check the request search (T-1006): search by text, sort by date and
      status, filter by status.
- [ ] Check platform stats with a date range.
- [ ] Write down who has admin access. Remove test accounts before launch.

## 7. Monitoring and alerts

- [ ] Set up uptime monitoring (for example UptimeRobot, Better Stack) on
      `https://hector.example.com/health`.
- [ ] Set an alert to reach you by SMS or push, not only email.
- [ ] Set up server monitoring: disk, memory, CPU (for example Netdata,
      Grafana, or the VPS dashboard).
- [ ] Check disk space: the media volume grows with each dog photo.
- [ ] Check the Caddy certificate renewal: see `logs caddy` for renew events
      after 30 days.
- [ ] Note the container restart policy is `unless-stopped`: after a server
      reboot, the stack starts on its own. Test one reboot.

## 8. Backup restore test

A backup that was never restored is not a backup.

- [ ] Run the `pg_dump` backup from `docs/DEPLOYMENT.md`.
- [ ] Restore the dump into a fresh database (local or staging).
- [ ] Check the restored data: users, dogs, requests are there.
- [ ] Restore the media volume on a test machine.
- [ ] Check a dog photo file opens after restore.
- [ ] Automate the daily backup with cron and copy files off the server.
- [ ] Write down the restore steps and the time they take.

## 9. Go-live

- [ ] All items above are done.
- [ ] Clean the `email_log` table of test entries.
- [ ] Remove test accounts, test dogs, and test clinics.
- [ ] Announce the launch date to the first clinics.
- [ ] Plan the first week: check logs daily, answer clinic questions fast.

# Step 1 milestone notes

## Week 1

- Added persistent workspace accounts, sessions, synthetic data and scenario history.
- Seeded Aster Mobility Test and Birch Mobility Test, with separate configurable administrator credentials.
- Added Admin, Analyst and Viewer permissions and organisation checks to all workspace endpoints.
- Added visible loading, empty and error states. The public demo still provides immediate access to the original graph and simulator.
- Added an HTTP test that attempts cross-organisation reads, edits, imports and queries, then checks the target tenant remains intact.

## Week 2

- Added expiring, single-use invitations with test-email delivery when configured and a copyable local test link.
- Added administration for organisation settings, member roles, quality thresholds and audit history.
- Added synthetic JSON record editing and import, analyst proposals and admin quarantine decisions.
- Added tests for role restrictions, single-use invitations, quarantine approval, audit entries and persistence across restart.

The EU sanctions connector, CSV/Excel mapping, partner REST/webhooks and digital twin are scheduled for Step 2 after review.

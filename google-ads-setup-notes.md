# Google Ads Setup Notes for INITIUM

## Account to use
- Use **tassolfc@gmail.com** for Google Ads.
- Do **not** link this account to **tassocpc@gmail.com** in any way.
- Use a different payment method, billing name, and avoid the same device/IP if possible.

## Do not advertise these pages yet
- `/testimonials.html` — currently has no real client reviews. Only use as a landing page after real testimonials are added to `data/testimonials.json`.
- Any page that lacks a clear service offer or contact method.

## Safe landing pages for ads
- `/best-property-agent-singapore.html`
- `/sell-hdb-fast-singapore.html`
- `/new-launch-near-mrt.html`
- `/condo-buyer-checklist.html`
- `/new-launches.html`
- `/services.html`

## As Featured In section
- Hidden by default. It only appears after you add live directory URLs to `/data/featured-in.json`.
- Do not claim media features in ad copy until the section is live.

## Privacy policy updates done
- Mentions collection of name, email, phone
- Explains WhatsApp follow-up use
- Explicitly states no sale of data
- Includes data retention period

## Conversion tracking
- GA4 active: `G-GKMX8FTFYQ`
- Meta Pixel active: `3575884879228770`
- Google Ads conversion ID/label: still placeholder in `tracking-config.json`. Add when you create conversion actions in Google Ads.

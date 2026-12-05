# Sign-in screen

Added by the owner on 2026-12-05 evening, after the brief was merged. Build it
in **M3** (desk shell), or as its own small PR right after M3 if M3 is already
merged. Mockup: [sign-in.html](mockups/sign-in.html), renders
[desk](mockups/png/sign-in.png) and [phone](mockups/png/sign-in-phone.png).

The owner's reference was a full-bleed photograph with a headline on the left
and a frosted-glass sign-in card on the right, with "a different background".
The background chosen is a real welding robot photograph, because this is a
tool for a body shop and a stock gradient says nothing about that.

## Layout

- Full-bleed background: `assets/photos/fanuc-welding-robot.jpg`, copied into
  the web app's public folder with the other demo photos (PLAN section 7), with
  a dark left-to-right gradient over it so the headline reads on any photo
  (`rgba(11,18,32,.92)` → `.35`). On phones the overlay is uniform `.8`.
- Left: the F mark in white with the blue bar `#60A5FA`, the product name
  `แจ้งซ่อมล่วงหน้า`, a one-line description, a headline, and three chips that
  each state something the system actually does (citations, the shift lead
  confirms, an engineer approves). No claim the system cannot back.
- Right: the card, 400 px, `rgba(15,23,42,.55)` with `backdrop-filter: blur(18px)`
  and a 1 px white 22% border. The dark tint is what keeps white text at AA
  contrast whatever part of the photo is behind it; do not make the card more
  transparent than this.
- Bottom left: the photo credit, small ("ภาพตัวอย่าง: … CC BY 3.0"). The licence
  requires it.

## What the card contains, and what it must not

Keep exactly what the current form does (`web/app/sign-in/`): username,
password, submit, the unreachable-API callout, the error messages and the
lockout behaviour from ADR-024. Restyle only.

- Add a show/hide toggle on the password field (`aria-label`, `aria-pressed`).
- "ลืมรหัสผ่าน" is a sentence, not a link: accounts are issued by a shift lead
  or engineer and there is no reset flow. Do not add one.
- **No social or SSO buttons**, no "create an account", no "remember me": the
  app has none of these, and ADR-024 forbids a guest path. The reference had
  them; they are left out on purpose.
- The synthetic-data label stays on this screen too (PLAN rule 9).

## Checks

- axe clean, including colour contrast on the card over the photo.
- The sign-in e2e still passes; the unreachable state renders inside the card.
- Works without JavaScript for the form itself (server action), as today.
- `prefers-reduced-transparency` or no `backdrop-filter` support: fall back to
  a solid `#0F172A` card.
- The photo is served from the app, not the internet (PLAN section 7.4).

# Calendar extras (phase 7) — design

Date: 2026-12-04. Plan: `docs/superpowers/plans/2026-12-03-podtrends-parity-plan.md` §Giai đoạn 7.

## 1. "Làm ngay" box

A box at the top of `/calendar` answering "what should I be working on today?". It groups the events by the phase
they are in now:

| Box group | Phases |
| --- | --- |
| Thiết kế | design |
| Lên sản phẩm | launch |
| Đẩy mạnh | push + cutoff |
| Cao điểm | peak |

- Each group shows a count, plus the event names linking to their cards.
- Upcoming and past events are left out.
- Frontend only, from the existing `/api/calendar` data.

## 2. Views

A segmented control switches between three views:

- **Danh sách:** today's page, the 60-day strip followed by the cards.
- **Lưới tháng:** 12 month boxes starting from the current month. Each box lists the events that start in that month,
  with the date, a phase dot and the type. Clicking an event goes to its card in Danh sách.
  - Layout: 3 columns on desktop, 1 column on mobile.
- **Lộ trình quý:** the existing `HorizonStrip` over 91 days instead of 60, with every event in the window.

The view is kept in `?view=`. The API horizon follows the view: 365 days for the month grid, at least 120 days
otherwise.

## 3. Handoff

When an event is at its peak or done, the seller should already be on the next one.

- Pure function `next_up(occurrences, occ)` in `analysis/us_calendar.py`. It returns the first later occurrence whose
  start is after this event's end.
  - Awareness months are skipped, since they are side themes, not a buying moment.
- The API adds `next_up: {key, name, start, phase, phase_label} | null` to events in peak, cutoff or after.
  - It looks 180 days past the requested horizon, so the next event is found even when it falls outside the window.
- **UI:**
  - Each such card shows "Tiếp theo: chuẩn bị <name> (<phase>, còn N ngày)", linking to it.
  - The "Làm ngay" peak group repeats the handoff.

## 4. Awareness months

These are added to `config/us_calendar.yaml`. All are generic themes with no brand terms.

| Event | When |
| --- | --- |
| American Heart Month | February |
| Mental Health Awareness Month | May |
| Military Appreciation Month | May |
| Alzheimer's & Brain Awareness Month | June |
| Childhood Cancer Awareness Month | September |
| Suicide Prevention Awareness Month | September |
| Down Syndrome Awareness Month | October |
| Bullying Prevention Month | October |
| Diabetes Awareness Month | November |

## Tests

- `next_up`: skips awareness events, wraps into the next year, returns None at the end.
- API: `next_up` is present only for peak, cutoff and after events.
- Calendar config: still loads, and the new keys are unique.

# Manual smoke: guest upload policy

Run against a dev server with a seeded or created event. Record pass/fail and notes.

## Guest routes


| Branch                | Steps                                                                                                                               | Expected                                                                                           |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| **Open**              | Event has uploads on, no expiry (or future), no cap hit, no passcode. Open `/upload/[eventId]` or flow from `/upload-event-photos`. | Upload form works; successful upload increments count.                                             |
| **Disabled**          | Turn **Guest uploads** off (organizer or admin). Open guest upload URL.                                                             | UI shows disabled / blocked; `POST /api/events/[id]/uploads` returns 403, `code: upload_disabled`. |
| **Expired**           | Set **Expires** to past. Refresh guest page.                                                                                        | Blocked UI; API 403, `upload_expired`.                                                             |
| **Limit reached**     | Set **Max files** to current upload count (or upload until cap).                                                                    | Blocked UI; API 429, `upload_limit_reached`.                                                       |
| **Passcode required** | Enable passcode, set a known value. Open guest page without entering passcode; submit.                                              | API 403, `upload_passcode_required` (or UI blocks before submit).                                  |
| **Passcode wrong**    | Submit with wrong passcode.                                                                                                         | API 403, `upload_passcode_invalid`.                                                                |
| **Passcode OK**       | Submit with correct passcode.                                                                                                       | 200/ success path.                                                                                 |


## Organizer / admin


| Branch                  | Steps                                                  | Expected                                                     |
| ----------------------- | ------------------------------------------------------ | ------------------------------------------------------------ |
| **Save policy**         | Toggle guest uploads, set expiry, cap, passcode; save. | Persists; guest UI and badges reflect changes.               |
| **Clear policy**        | Clear expiry / cap / passcode (null/empty per UI).     | Guest behaves as open (no cap/expiry/passcode) when enabled. |
| **Badge: expires soon** | Expiry within ~48 hours.                               | Organizer list shows “Expires soon” (or equivalent).         |


## API-only quick checks (optional)

Use multipart `POST /api/events/[id]/uploads` with `files` and optional `passcode`:

- No `uploadLinksEnabled` → `upload_disabled`
- Past `uploadExpiresAt` → `upload_expired`
- Over cap → `upload_limit_reached` (429)
- Passcode required, omit passcode → `upload_passcode_required`
- Wrong passcode → `upload_passcode_invalid`

## Checklist (tick when done)

- Open
- Disabled
- Expired
- Limit reached
- Passcode required
- Passcode invalid
- Passcode success
- Organizer save + clear
- Expires soon badge


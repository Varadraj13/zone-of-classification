# PRD: Zone of Classification — Photographic Attention Classifier

## Problem Statement

Photographers — casual and serious alike — accumulate hundreds of photos without understanding *why* they take certain shots. There is no tool that helps a person reflect on the subconscious visual impulses driving their camera use. Without this reflection, their photographic practice stays opaque to them: they cannot identify patterns, grow intentionally, or understand what their eye is actually drawn to versus what they consciously frame.

## Solution

Zone of Classification is a web app that guides a photographer through a structured introspective session. They upload a batch of photos, classify each as INTENTIONAL (deliberate, composed) or UNINTENTIONAL (pulled by something subconscious), then write a short reason for each unintentional shot. The app feeds these photos and written reasons to an AI model which synthesizes a personalized "visual grammar" — a precise description of the underlying visual language the photographer unconsciously speaks.

## User Stories

1. As a photographer, I want to create a new session automatically when I visit the site, so that my data is isolated and I can start immediately without signing up.
2. As a photographer, I want to drag and drop or click to upload up to 40 photos at once, so that I can quickly load a representative batch from a shoot or camera roll.
3. As a photographer, I want to see upload progress for each photo as it transfers, so that I know the batch is ready before I begin classifying.
4. As a photographer, I want to see a count of how many photos I have uploaded versus the 40-photo limit, so that I can gauge how many more I can add.
5. As a photographer, I want to click "CLASSIFY YOUR PHOTOS" only after all uploads complete, so that I never classify a photo that hasn't finished uploading.
6. As a photographer, I want to view each photo full-screen one at a time during classification, so that I can make a considered judgment without distraction.
7. As a photographer, I want to label each photo INTENTIONAL or UNINTENTIONAL with a single button press or keyboard shortcut (arrow keys), so that the classification flow is fast and frictionless.
8. As a photographer, I want to see a photo counter (e.g. "3 / 14") during classification, so that I know how far along I am.
9. As a photographer, I want to be taken automatically to the next stage after classifying the last photo, so that the experience feels seamless.
10. As a photographer, I want to be shown only my UNINTENTIONAL photos in the answers stage, so that I am asked to reflect specifically on the subconscious shots.
11. As a photographer, I want to be asked "why did you take this photo?" for each unintentional shot, so that I articulate my instinctive motivations in my own words.
12. As a photographer, I want to submit my answer by pressing Enter or clicking NEXT, so that the answer flow is as fast as typing.
13. As a photographer, I want to be taken to my archive automatically after answering all unintentional photos, so that I can immediately see the full picture.
14. As a photographer, I want to see my photos split into INTENTIONAL and UNINTENTIONAL columns in the archive, so that I can visually compare the two groups at a glance.
15. As a photographer, I want the INTENTIONAL column to be collapsible/expandable, so that I can focus on the unintentional shots without removing intentional ones entirely.
16. As a photographer, I want to see each unintentional photo paired with my written answer beneath it, so that I can review my own stated motivations in context.
17. As a photographer, I want to trigger an AI analysis of my unintentional photos by clicking "ANALYZE MY VISUAL GRAMMAR", so that I receive a synthesized description of my photographic tendencies.
18. As a photographer, I want the AI analysis to produce a single precise sentence capturing my overall visual grammar, so that I walk away with a clear, memorable articulation.
19. As a photographer, I want the AI analysis to surface multiple named qualities (each with a short description) that recur across my unintentional shots, so that I can understand the specific dimensions of my visual language.
20. As a photographer, I want the AI to weight my written reasons alongside the visual content of each photo, so that the analysis reflects my own stated motivations rather than purely computer vision.
21. As a photographer, I want the analysis result to appear in place on the archive page without a page reload, so that the transition from waiting to result feels immediate.
22. As a photographer, I want the UI to show "analyzing..." while the AI is working, so that I am not left wondering if my click registered.

## Implementation Decisions

### Modules Built

**Session Module**
- Anonymous sessions created server-side via `POST /api/session`
- Each session gets a UUID from Supabase; no authentication required
- Session ID is passed as a query param through the entire multi-page flow

**Photo Upload Module**
- `POST /api/photos/upload` accepts multipart form data: file, sessionId, uploadOrder
- Files are stored in Supabase Storage under a per-session path (`sessionId/uuid.ext`)
- DB record created in `photos` table with storage path, original filename, upload order, and optional classification
- Upload order is tracked so photos are always displayed in the order they were added
- Max 40 photos per session enforced client-side

**Classification Module**
- `PATCH /api/photos/classify` accepts photoId and classification (`intentional` | `unintentional`)
- Classification is stored directly on the photo record
- Keyboard shortcuts (ArrowLeft = intentional, ArrowRight = unintentional) handled via `keydown` listener scoped to the classify stage

**Answer Collection Module**
- `PATCH /api/photos/answer` accepts photoId and a free-text answer string
- Only unintentional photos are shown in the answers stage (filtered client-side after fetching session photos)
- Answers are stored on the photo record and surfaced in both the archive view and the AI analysis

**Session Photos Module**
- `GET /api/session/[sessionId]/photos` returns all photos for a session ordered by upload_order
- Supabase signed URLs (1-hour TTL) are generated server-side for each photo before returning

**Visual Grammar Analysis Module**
- `POST /api/analyze` fetches all unintentional photos, downloads each image, compresses to max 1024px / JPEG 80 via `sharp`, and encodes as base64
- Sends a multi-content message to Claude (claude-sonnet-4-6): one image block per photo plus a text block of the photographer's written answers
- System prompt instructs the model to find shared visual grammar across photos, NOT describe individual images
- Response is expected as raw JSON (`visual_grammar` string + `qualities` array); markdown code fences are stripped defensively
- Result is saved to a `grammar_results` table via the Supabase admin client (bypasses RLS)

**Supabase Client Layer**
- Three client variants: `server` (SSR, cookie-aware, for API routes), `client` (browser-side), `admin` (service-role key, bypasses RLS — used only for writing grammar results)

### Schema
- `sessions` table: `id` (UUID PK)
- `photos` table: `id`, `session_id` (FK), `storage_path`, `original_filename`, `classification`, `upload_order`, `answer`
- `grammar_results` table: `id`, `session_id` (FK), `visual_grammar` (text), `qualities` (JSONB)

### Architectural Decisions
- No user authentication — sessions are anonymous by design; the experience is introspective, not social
- Image compression happens server-side before sending to Claude to stay within API payload limits
- The classify and answers stages are implemented as two phases within a single page (`/classify`) using local state, avoiding an extra navigation step
- All pages use a consistent dark monospace aesthetic (`#0f0f0f`, `font-mono`, all-caps labels, border-based buttons)

## Testing Decisions

**What makes a good test here:** Tests should assert observable API behavior — correct HTTP status codes, correct response shapes, correct DB side effects — not implementation details like which Supabase method was called internally.

**Modules with test coverage:**
- `POST /api/session` — verifies session creation returns a valid sessionId
- `POST /api/photos/upload` — verifies storage upload and DB insert, validates file type and sessionId requirements
- `PATCH /api/photos/classify` — verifies classification values are constrained to the two allowed strings
- `PATCH /api/photos/answer` — verifies answer is persisted against the correct photo
- `GET /api/session/[sessionId]/photos` — verifies photos are returned with signed URLs in upload order
- `POST /api/analyze` — verifies AI call is made with the correct photos and answers, and result is saved
- `lib/supabase` (server, client, admin) — verifies each client is constructed with correct env vars and cookie behavior

**Prior art:** Existing test files at `app/api/*/route.test.ts` and `lib/supabase/*.test.ts` use Jest + `ts-jest`. API route tests mock Supabase clients and assert on response JSON.

**Frontend pages** (`/`, `/classify`, `/answers`, `/archive`) have test stubs but are not the primary testing focus — UI behavior is verified through the underlying API contracts.

## Out of Scope

- User authentication or accounts — sessions are intentionally ephemeral and anonymous
- Sharing or exporting results — the experience is private and self-directed
- Multiple AI models or configurable prompts — the system prompt and model are fixed
- Photo deletion or re-ordering after upload
- Re-classification after the classify stage is complete
- Pagination or infinite scroll for large archives
- Mobile-optimized upload (camera capture on phone)
- Persisting grammar results across sessions or building a longitudinal profile

## Further Notes

- The name "Zone of Classification" is a direct reference to the photographic concept of attention and intention — the app is as much a reflective tool as a technical one
- The AI prompt deliberately asks for *shared* grammar across photos, not per-image description, which produces more psychologically resonant results
- Image compression via `sharp` is critical: without it, large camera JPEGs would exceed Anthropic's API payload limits when sending multiple images in one request

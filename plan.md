# Abandoned/UrbEx Spot Directory — Project Plan

A crowd-sourced catalog of abandoned buildings, ruins, viewpoints, and hidden-gem spots.
Target: Standard → Full-featured (accounts, submissions, ratings/comments, moderation, maps, media galleries).

---

## 1. Tech Stack

| Layer | Choice | Notes |
|---|---|---|
| Framework | Next.js 15 (App Router) + TypeScript | Server Components + Server Actions, route handlers for public API |
| Database | MongoDB Atlas | Geospatial queries via 2dsphere index |
| ODM | Mongoose | Schema validation, middleware for moderation hooks |
| Auth | Auth.js (NextAuth v5) | Credentials + OAuth (Google), JWT session, role field (user/moderator/admin) |
| Media storage | Cloudinary or UploadThing | Image transforms, on-upload moderation hook (NSFW scan optional) |
| Maps | MapLibre GL JS + MapTiler (or Leaflet + OpenStreetMap tiles) | Avoid Google Maps cost at scale; supports clustering |
| Styling/UI | Tailwind CSS + shadcn/ui | Fast, consistent, accessible components |
| State/data fetching | React Server Components + swr or tanstack-query | For client interactivity (filters, map) |
| Validation | Zod | Shared schemas between client forms and server actions |
| Rate limiting / abuse | Upstash Redis | Rate limit submissions, comments |
| Deployment | Vercel (app) + MongoDB Atlas (DB) + Cloudinary (media) | |
| Background jobs | Vercel Cron / Inngest | For expiring reports, digesting weekly new spots, geocoding cleanup |
| Analytics | PostHog or Vercel Analytics | Track popular spots, search terms |

**Open decision — MongoDB vs. Postgres+PostGIS:** Mongo was chosen here for flexible schema and faster iteration on a young domain model (Spot fields, media arrays, moderation states will likely shift early on). Postgres+PostGIS is a legitimate alternative — it gives first-class geospatial querying *and* relational integrity, which suits the moderation/reporting workflows (foreign keys, joins across Spot/Report/User) better than Mongo's document model. Worth revisiting once the schema stabilizes post-MVP rather than treating Mongo as a permanently settled choice.

---

## 2. Core Domain Concepts

- **Spot** — a single location entry (abandoned hospital, viewpoint, etc.)
- **Submission** — a proposed new Spot or edit, pending moderation
- **User** — account with role and reputation
- **Comment / Rating** — attached to a Spot
- **Report/Flag** — user-submitted flag on a Spot or comment (safety, legal, spam)
- **Collection** (stretch) — user-curated list of spots ("Best abandoned malls in TX")

### Key domain nuance specific to this app

UrbEx spots are often legally gray or trespass-adjacent, and precise coordinates can lead to vandalism or safety issues. Plan for this from day one:

- **Location precision control:** store exact coordinates, but display a fuzzed/rounded location publicly (e.g., ~200m jitter or snapped to nearest area) unless a spot is explicitly public land.
- **Access/legal status field:** `public`, `private-no-trespass`, `abandoned-ambiguous`, `permission-required` — shown prominently on each listing with a disclaimer.
- **Report reasons** should include "unsafe," "no longer accessible/demolished," "private property dispute," not just spam.
- **Terms of Service / liability disclaimer** is a must — flag it now as a real launch requirement.

---

## 3. Data Models (Mongoose Schemas)

```ts
// User
{
  _id, name, email, image,
  role: 'user' | 'moderator' | 'admin',
  reputation: number,
  createdAt
}

// Spot
{
  _id,
  title: string,
  slug: string,
  description: string,
  category: 'abandoned-building' | 'ruins' | 'viewpoint' | 'hidden-gem' | 'other',
  tags: string[],
  location: {
    type: 'Point',
    coordinates: [lng, lat]   // exact, admin-only visibility
  },
  publicLocation: {
    type: 'Point',
    coordinates: [lng, lat]   // fuzzed, shown to public
  },
  accessStatus: 'public' | 'private-no-trespass' | 'ambiguous' | 'permission-required',
  difficulty: 'easy' | 'moderate' | 'risky',
  media: [{ url, type: 'image'|'video', caption, uploadedBy }],
  submittedBy: ObjectId(User),
  status: 'pending' | 'approved' | 'rejected' | 'archived',
  moderatedBy: ObjectId(User) | null,
  avgRating: number,
  ratingCount: number,
  viewCount: number,
  createdAt, updatedAt
}

// Comment
{
  _id, spotId, userId, body, parentId (for replies), createdAt, status: 'visible'|'hidden'
}

// Rating
{
  _id, spotId, userId, value (1-5), createdAt
}
// unique index on (spotId, userId) — one rating per user per spot

// Report
{
  _id, targetType: 'spot'|'comment', targetId, reason, details, reportedBy, status: 'open'|'resolved', createdAt
}
```

**Indexes to create:**

- `Spot.publicLocation`: 2dsphere (map queries, "near me")
- `Spot.slug`: unique
- `Spot.status` + `category`: compound, for listing pages
- Text index on `title` + `description` + `tags` for search (or swap in Atlas Search / Algolia if search gets serious)

---

## 4. Feature Roadmap

### Phase 1 — MVP (core loop)

- Browse spots: list + map view, filter by category/tag/access-status
- Spot detail page (gallery, description, map pin, legal-status badge)
- Auth (sign up/in, Google OAuth)
- Submit a new spot (form → goes to pending)
- Basic admin/moderator queue: approve/reject submissions

> **Optional further MVP trim (solo/small team first launch):** even Phase 1 can be trimmed — e.g., ship with email/credentials-only auth first and add Google OAuth after, if speed-to-launch matters more than sign-up friction. This is optional, not a change to the phases above.

### Phase 2 — Standard (community layer)

- Ratings (1–5 stars) + comments/replies
- User profile pages (their submissions, saved spots)
- "Save/bookmark" a spot
- Search (text + filters combined)
- Report/flag button on spots and comments
- Email notifications (submission approved/rejected) via Resend

### Phase 3 — Full-featured

- Moderation dashboard: queue with diff view for edits, bulk actions, ban/mute users, report inbox
- Map clustering + "spots near me" (geolocation)
- Media galleries with lightbox, multiple images per spot, upload moderation
- Collections/lists (user-curated)
- Reputation system (unlocks: skip-queue for trusted users, badge display)
- Public API / RSS for new approved spots (optional, rate-limited)

---

## 5. App Structure (Next.js App Router)

```
app/
  (public)/
    page.tsx                    # Home: featured spots + map
    spots/
      page.tsx                  # Browse/search/filter
      [slug]/page.tsx           # Spot detail
    map/page.tsx                # Full map explorer
    submit/page.tsx             # Submit new spot (auth required)
    users/[id]/page.tsx         # Public profile
  (auth)/
    sign-in/page.tsx
    sign-up/page.tsx
  (dashboard)/
    dashboard/page.tsx          # My submissions, saved spots
    moderation/
      page.tsx                  # Queue (moderator/admin only)
      reports/page.tsx
  api/
    auth/[...nextauth]/route.ts
    spots/route.ts              # GET (list, filtered), POST (submit)
    spots/[id]/route.ts         # GET, PATCH, DELETE
    spots/[id]/comments/route.ts
    spots/[id]/rating/route.ts
    reports/route.ts
    upload/route.ts             # signed upload URL for Cloudinary
lib/
  db/connect.ts
  models/ (User.ts, Spot.ts, Comment.ts, Rating.ts, Report.ts)
  auth.ts                       # Auth.js config
  validators/ (zod schemas)
  geo.ts                        # coordinate fuzzing utility
  rate-limit.ts
components/
  map/ (MapView, SpotMarker, ClusterLayer)
  spots/ (SpotCard, SpotForm, SpotGallery, RatingStars)
  moderation/ (QueueTable, DiffViewer)
  ui/ (shadcn components)
middleware.ts                   # route protection by role
```

Use **Server Actions** for mutations (submit spot, post comment, rate) where you don't need a public REST surface; reserve **route handlers** (`app/api/...`) for things that need to be called externally or via fetch from client components with revalidation control.

---

## 6. Moderation Workflow (important — this is the trust backbone)

1. User submits spot → status `pending`, exact + fuzzed coordinates generated server-side.
2. Moderator queue shows pending items with a map preview and all fields.
3. Approve → status `approved`, visible publicly, fuzzed coords shown; exact coords remain admin/mod-only forever (never sent to client for public users).
4. Reject → status `rejected`, optional reason sent to submitter.
5. Edits to existing approved spots go through the same queue as a "pending edit" diff, not a live overwrite.
6. Reports funnel into a separate reports collection reviewed on a dashboard tab; resolving a report can auto-archive a spot.

This queue-based approach is the biggest differentiator from a naive CRUD app — build it early, even in Phase 1, in a minimal form (a simple table with approve/reject buttons is enough to start).

---

## 7. Phase 4 — Advanced Features

These go beyond a standard directory. Picked specifically because they fit this niche (risk, secrecy, discovery, physical exploration) rather than generic app bloat.

### A. Safety & Trust (highest-value addition for this niche)

- **Safety Companion / Check-in mode:** before heading to a spot, user starts a session that shares live location with a chosen trusted contact (via link, not app-to-app) and auto-alerts if they don't check out within a set window. UrbEx has real physical risk (structural collapse, isolation, no signal) — this is the one "advanced" feature that meaningfully differentiates from a typical places app.
- **Parcel/land-ownership lookup:** integrate a GIS/parcel API (e.g., Regrid, or county-level open data where available) to auto-flag whether a submitted location sits on public vs. private land, feeding the `accessStatus` field instead of relying purely on self-report.
- **Risk scoring:** lightweight heuristic (or LLM-assisted) score per spot based on report history, structural-hazard keywords in description, and difficulty rating — surfaced as a badge ("High risk: reported structural hazards").

### B. AI-Assisted Content

- **Auto-tagging & description drafting:** on photo upload, call an image model to suggest category/tags (e.g., "industrial," "overgrown," "graffiti") and a draft description the submitter can edit — reduces friction for submissions.
- **Photo content moderation:** auto-scan uploads for NSFW/gore before they hit the public queue, so human moderators only review borderline cases.
- **Duplicate/near-duplicate detection:** on submission, compare new coordinates + image hashes against existing approved spots to prevent the same location being submitted repeatedly under different names.
- **"Similar spots" recommendations:** embedding-based similarity (category, tags, description) surfaced on spot detail pages ("Explorers who liked this also visited...").

### C. Exploration Tools

- **Trip/route planner:** let users string multiple spots into a day-trip route with driving/walking directions between them (using the map provider's directions API).
- **Offline mode (PWA):** cache map tiles and spot data for saved/planned spots so the app works with no signal — genuinely useful since abandoned sites are often in dead zones.
- **Weather & best-time overlay:** pull live weather/sunset-time data for a spot's location so explorers can time visits for lighting or avoid hazardous conditions (e.g., flooded basements after rain).

### D. Gamification & Social

- **Explorer profiles with badges/levels:** "Visited 10 spots," "First to document a location," "Trusted Contributor" (ties into the reputation system from Phase 3).
- **Follow system + activity feed:** follow explorers whose taste you like, see their new finds.
- **Leaderboards:** most spots documented, most helpful reports — opt-in, to avoid encouraging reckless competition around risky spots.

### E. Historical/Content Depth

- **Then-vs-now slider:** pair user-submitted current photos with historical photos (Wikipedia Commons, local archives) on a before/after slider for spots with documented history.
- **Auto-linked historical context:** pull a short summary from Wikipedia/Wikidata when a spot's name matches a known entity (e.g., a named abandoned hospital), shown as an optional "History" tab.
- **Audio guides:** user- or AI-generated short audio narration for notable spots, playable on-site via the PWA.

### Suggested prioritization within Phase 4

1. Safety Companion check-in (highest differentiation, moderate build effort)
2. Photo auto-moderation + auto-tagging (compounds nicely with existing upload pipeline)
3. Duplicate detection (protects data quality as the catalog grows)
4. Trip planner + offline PWA (big UX win for actual field use)
5. Gamification/social layer (drives retention once there's a critical mass of content)
6. Then-vs-now / historical content (nice-to-have, content-dependent, can be community-contributed later)

---

## 8. Non-Functional Considerations

- **Legal/liability:** Terms of Service, disclaimer on every spot page ("verify legality/safety yourself"), DMCA/takedown process for media.
- **Coordinate privacy:** never expose exact coordinates in any public API response or page source — filter server-side, not client-side.
- **Rate limiting:** submissions and comments per user/IP via Upstash Redis to deter spam/scraping.
- **SEO:** spot detail pages should be statically generated/ISR (revalidate on approval) since they're the main organic traffic driver.
- **Image handling:** strip EXIF geolocation data from the *original uploaded file* — before any resizing/CDN transform — since photos often carry precise GPS metadata that would defeat your coordinate-fuzzing. Note this is a separate protection from coordinate fuzzing: fuzzing hides the DB-stored location, EXIF stripping hides location leaked inside the image file itself. Both are required; neither substitutes for the other.
- **Accessibility:** map-heavy UIs need a list-view fallback for screen readers/keyboard nav.

### Cost / free-tier watchouts

Sanity-check these limits before committing to the stack, since they're cheap to note now and expensive to discover after launch: MongoDB Atlas M0 storage cap (512MB — media metadata plus growth can hit this faster than expected), Cloudinary/UploadThing free transform + storage quota, Upstash Redis free request quota, and MapTiler free tile-load quota. None of these block starting, but budget for an upgrade path once the catalog and traffic grow past MVP.

---

## 9. Suggested Build Order

1. Scaffold Next.js + TS + Tailwind + shadcn, MongoDB connection, Mongoose models
2. Auth.js setup with roles
3. Spot CRUD (server actions) + basic list/detail pages, no map yet
4. Submission form + minimal moderation queue (Phase 1 done)
5. Map integration (MapLibre) with fuzzed coordinates
6. Ratings + comments + reports
7. Media upload pipeline (Cloudinary + EXIF stripping)
8. Full moderation dashboard + reputation system
9. Search polish (Atlas Search) + collections (stretch)
10. Safety Companion check-in flow
11. Photo auto-tagging + moderation + duplicate detection
12. Trip planner + offline PWA support
13. Gamification/social layer + historical content features

---

## Open Decisions to Revisit

- **Database:** MongoDB (flexible schema, faster early iteration) vs. Postgres+PostGIS (stronger geospatial + relational integrity for moderation workflows) — revisit once the schema stabilizes.
- **Map provider:** MapLibre+MapTiler (cheaper, more setup) vs. Mapbox GL (nicer DX, pricier at scale)
- **Image moderation:** manual-only vs. adding an automated NSFW/content scan on upload
- **Search:** Mongo text index (free, adequate for MVP) vs. Atlas Search/Algolia (better relevance, costs more)

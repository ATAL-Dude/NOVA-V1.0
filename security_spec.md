# NOVA Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. Public visitors can read `pages/overview` and list `pages/overview/blocks` only where `published == true`.
2. Only verified Google users (`email_verified == true`) listed as `owner` or `member` in `/roles/{uid}` (or the bootstrapped verified owner email) may create, update, or delete Overview metadata or blocks.
3. No client can create or elevate their own `/roles/{uid}` document; only an `owner` can manage roles.
4. Every URL stored in `meta.url` or `meta.repoUrl` must begin with `http://` or `https://` (or be empty), blocking `javascript:`, `vbscript:`, and `data:` link injection.
5. Image uploads stored inline as a fallback must match raster `data:image/(jpeg|png|webp);base64,...` and remain strictly under `550000` bytes (never SVG/HTML).
6. Every document ID matches `^[a-zA-Z0-9_\-]+$` and has size `<= 128`.
7. `createdAt` and `updatedAt` timestamps must match `request.time`; `createdAt` is immutable on update.
8. PII (`email`) in `/roles/{uid}` is readable strictly by the user themselves or an `owner`, never publicly or via blanket signed-in reads.

## 2. The "Dirty Dozen" Payloads (All must return PERMISSION_DENIED)
1. **Unauthenticated block create**: `{ type: "text", content: "hack" }` with `auth: null`.
2. **Registered non-member block update**: valid payload with verified Google user not in `/roles`.
3. **Self-assigned owner role**: user writes `/roles/{ownUid}` with `{ role: "owner" }`.
4. **Shadow field injection**: block create with extra field `{ isAdmin: true }`.
5. **Email spoofing**: unverified token matching owner email (`email_verified: false`).
6. **Dangerous URL scheme**: link block with `meta.url: "javascript:alert(1)"`.
7. **SVG XSS image payload**: image block with `meta.imageUrl: "data:image/svg+xml;base64,..."`.
8. **ID poisoning**: block ID longer than 128 chars or containing spaces/slashes.
9. **Spoofed author UID**: block create with `authorUid: "someone_elses_uid"`.
10. **Forged timestamp**: block create with client `createdAt` != `request.time`.
11. **Oversized content**: block create with `content` > 20000 chars or image data URI > 550000 chars.
12. **PII scraping**: non-owner attempts `list` on `/roles` or `get` on another user's `/roles/{otherUid}`.

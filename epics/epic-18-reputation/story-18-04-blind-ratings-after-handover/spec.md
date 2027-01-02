# Story 18-04 — Les avis à l'aveugle après la remise

## User Value

After a handover, the reader rates the shop (stars, tags, a short public comment) and the shop rates the reader (tags only). Neither sees the other's before giving their own, so neither is a reprisal. Ratings are a separate signal: never part of the level of 18-01.

**Must land first:** nothing unmerged, and not 18-01.

## Requirements

- One rating per side and per order, within 7 days (7 × 24 h) of the handover, final once sent.
- Reader: 1 to 5 stars, any of « Bien emballé », « À l'heure », « Conforme à l'annonce », and an optional comment of 500 characters at most. Shop: at least one of « À l'heure », « Courtois », nothing else. « Comportement inacceptable » is no tag.
- Published when both have rated, else when the 7 days are over. Until then only its author sees it.
- One reader counts once per shop: their latest published rating, for the stars, the tags and the comment shown.
- A shop's stars and tag counts are shown from 3 different readers: smoothed mean (prior 4.0 × 5, one decimal). Under 3, comments show without stars.
- A reader sees the tags they received from 3 different shops on; nobody else sees them.
- Comments and answers pass 14-02's text guard. The shop answers a published comment once, publicly.
- A public rating is signed « Aïcha N. », and the form says so before sending.
- The owner can hide a comment (with its answer), with a reason kept in the journal. The stars stay.
- The shop's owner never rates their own order.

## Acceptance Criteria

- [x] 1. Given a handover, When Aïcha rates and Page 237 has not, Then nothing is public nor told to the shop until Page 237 rates or 7 days pass; When Page 237 rates, Then both are published at once.
- [x] 2. Given a shop with 2 raters, Then neither its page nor its comments show stars; Given 3, Then the smoothed mean shows: 5, 5 and 2 read « 4,0 sur 5 ».
- [x] 3. Given a comment or an answer with a phone number, a link, an email or HTML, When sent, Then it is refused and nothing is written.
- [x] 4. Given 7 days and one second after the handover, or an order not handed over, Then 409 `RATING_WINDOW_CLOSED`; Given a second rating for the same order and side, from another tab or a replay, Then 409 `RATING_ALREADY_SENT` and the first is unchanged.
- [x] 5. Given both sides rating at the same instant, Then both are kept and published.
- [x] 6. Given a reader with 4 orders at one shop, each rated, Then they count once, with the latest.
- [x] 7. Given a reader rated by 2 shops, Then they see no tag; by 3, Then the counts; no other person can read them.
- [x] 8. Given another reader's order, another shop's, or an unknown ref, Then 404, the same for each; a suspended shop, 403; the owner of the shop who bought from it, 409 `RATING_OWN_SHOP`.
- [x] 9. Given a published comment, When the shop answers twice, Then the second is 409 `RATING_ALREADY_ANSWERED`; a comment not published or another shop's, 404.
- [x] 10. Given the owner hides a comment, Then its text and answer leave every public page, the stars stay, one journal line is written; anyone else gets 404.
- [x] 11. Given a reader who deletes their account, Then their unpublished ratings and the tags they received are deleted; their published ones stay, signed « Compte supprimé ».
- [x] 12. Given an order wholly refunded by a dispute, Then its rating stays and counts, marked « Remboursement accordé ».
- [x] 13. Given every screen at 390 px and 1440 px, `/fr` and `/en`, Then shadcn components only, at least the height of the screen, drawn empty states.

## Edge Cases

- A dispute, open or decided, does not stop or extend the window.
- An ownerless seed shop cannot rate; the reader's rating waits for the 7 days.
- A suspended shop's page is a 404, its ratings with it; they come back with the shop.

## Out of Scope

Ranking by stars (18-03 uses levels); a reminder message; editing or withdrawing a rating; translating comments; photos; fraud signals on ratings (18-06); stars on search results or book pages; a shop reporting a comment.

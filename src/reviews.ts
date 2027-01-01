import { msg } from "./i18n";
import type { AiReview, Profile, ReviewTarget } from "./model";
import { spanError } from "./mediaCore";

export function validReviewTargets(p: Profile) {
  if (!p.aiReviews?.length) return true;
  const battles = new Set(p.battles.map((b) => b.id));
  const coops = new Set(p.coops?.map((c) => c.id));
  const media = new Map(p.media.map((m) => [m.id, m]));
  return p.aiReviews.every((r) => {
    const item = r.target === "media" ? media.get(r.targetId) : undefined;
    if (r.time !== undefined || r.end !== undefined)
      return (
        item?.kind === "video" &&
        r.time !== undefined &&
        !spanError({ start: r.time, end: r.end })
      );
    switch (r.target) {
      case "battle":
        return battles.has(r.targetId);
      case "coop":
        return coops.has(r.targetId);
      case "media":
        return !!item && item.kind !== "code";
    }
  });
}

export function reviewTimeAvailable(p: Profile, review: AiReview) {
  if (review.time == null) return true;
  const item = p.media.find((m) => m.id === review.targetId);
  return (
    item?.kind === "video" &&
    !spanError({ start: review.time, end: review.end }, item.duration)
  );
}

export function reviewsFor(p: Profile, target: ReviewTarget, targetId: string) {
  return (p.aiReviews ?? []).filter(
    (r) => r.target === target && r.targetId === targetId,
  );
}

export function removeReviews(
  p: Profile,
  target: ReviewTarget,
  targetId: string,
) {
  if (p.aiReviews)
    p.aiReviews = p.aiReviews.filter(
      (r) => r.target !== target || r.targetId !== targetId,
    );
}

export function addReview(p: Profile, review: AiReview) {
  const all = (p.aiReviews ??= []);
  const prior = all.find((r) => r.id === review.id);
  if (prior) {
    if (
      prior.source !== review.source ||
      prior.model !== review.model ||
      prior.target !== review.target ||
      prior.targetId !== review.targetId ||
      prior.title !== review.title ||
      prior.text !== review.text ||
      prior.time !== review.time ||
      prior.end !== review.end
    )
      throw new Error(msg("该 key 已用于其他建议，请核对输入。"));
    return false;
  }
  all.unshift(review);
  return true;
}

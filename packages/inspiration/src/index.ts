/** Inspiración: qué hace funcionar los vídeos de unas cuentas de referencia (solo datos públicos) para crear los nuestros. */
export type { RefPost } from "./types.js";
export { postFromKeywords, postsFromGalleryDl } from "./normalize.js";
export { firstSentence, hookTypes, reaction, traits } from "./features.js";
export {
  VIRAL_FACTOR,
  liftingTraits,
  median,
  scorePosts,
  viralReport,
  type AccountSummary,
  type ScoredPost,
  type TraitLift,
  type ViralReport
} from "./analyze.js";
export { copiedPhrase } from "./copy.js";
export { checkRefUrl, collectRefs, type CollectOptions } from "./collect.js";
export { fallbackRecipe, reportSummary } from "./summary.js";

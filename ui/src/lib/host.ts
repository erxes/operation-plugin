/**
 * Standalone Operation (its own website, "Sign in with erxes") rather than
 * the remote inside erxes. Set at build time, so each build keeps only its
 * own transport.
 */
export const STANDALONE = import.meta.env.OPERATION_STANDALONE;

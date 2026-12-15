// Text Operation sends to Discord: cut to Discord's limits, and members' words escaped so they
// can't turn into Discord markdown.

export const cut = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

export const escapeMarkdown = (text: string) => text.replaceAll(/[\\*_`~|>[\]]/g, '\\$&');

/**
 * Text that can't ping: a message that may mention `@here` or `@everyone` lets Discord read every
 * `@` in it, so members' words get a zero-width space after theirs.
 */
export const disarm = (text: string) => text.replaceAll('@', '@​');

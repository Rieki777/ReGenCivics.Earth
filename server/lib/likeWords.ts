/** Somebody's words as a LIKE pattern: a %, _ or \ they typed is only itself. */
export const likeWords = (words: string) => `%${words.replace(/[\\%_]/g, "\\$&")}%`;

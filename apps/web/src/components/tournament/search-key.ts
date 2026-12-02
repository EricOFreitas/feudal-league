/** Minúsculas e sem acento: "João" acha "joao". Usada no `data-search` das linhas e no texto digitado na busca. */
export const searchKey = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

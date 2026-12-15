/** Forme de comparaison d'un texte : sans accents, en minuscules (français). Pour rechercher et dédoublonner, jamais pour afficher. */
export const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('fr')
/** Deux mots-clés identiques à la casse, aux accents et aux espaces de bord près. */
export const sameKeyword = (a: string, b: string) => fold(a.trim()) === fold(b.trim())

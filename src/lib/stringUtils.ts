/**
 * Normalizes strings by removing diacritics and converting special language characters (like Vietnamese đ)
 * for robust, locale-insensitive search indexing and filtering.
 */
export function normalizeSearch(str: string | null | undefined): string {
    if (!str) return "";
    return String(str)
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "") 
        .replace(/đ/g, "d")              
        .trim();
}

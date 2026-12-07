import DOMPurify from "isomorphic-dompurify";

export function sanitizeHtml(dirtyHtml: string | null | undefined): string {
    if (!dirtyHtml) return "";
    return DOMPurify.sanitize(dirtyHtml, {
        ALLOWED_TAGS: [
            'b', 'i', 'em', 'strong', 'a', 'p', 'br', 'ul', 'ol', 'li', 
            'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'code', 'pre', 'span', 'div'
        ],
        ALLOWED_ATTR: ['href', 'title', 'target', 'class', 'style']
    });
}

import DOMPurify from 'dompurify';

export const htmlSanitize = (content: string) => {
    const basicCleanupContent = content
      .replace(/&nbsp;/g, ' ')           // Replace non-breaking spaces with regular spaces
      .replace(/&#39;/g, "'")            // Replace encoded apostrophes
      .replace(/&quot;/g, '"')           // Replace encoded quotes
      .replace(/&amp;/g, '&')            // Replace encoded ampersands
      .trim();

    return DOMPurify.sanitize(basicCleanupContent, {
        ALLOWED_TAGS: [
            'b', 'i', 'em', 'strong',
            'p', 'br',
            'pre', 'code',
            'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
            'ul', 'ol', 'li',
            'blockquote'
        ],
        ALLOWED_ATTR: [
            'class'
        ]
    });
};
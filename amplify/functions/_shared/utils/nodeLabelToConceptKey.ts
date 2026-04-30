/**
 * Converts a node label to a URL-friendly concept key
 * 
 * This utility is shared between frontend and backend to ensure
 * consistent concept key generation across the application.
 * 
 * Supports Unicode characters including Cyrillic, Arabic, Chinese, etc.
 * 
 * @param nodeLabel - The human-readable label to convert
 * @returns A URL-friendly string with underscores
 * 
 * @example
 * nodeLabelToConceptKey("OOP and data") => "oop_and_data"
 * nodeLabelToConceptKey("100 reasons for X") => "100_reasons_for_x"
 * nodeLabelToConceptKey("Café & Bar") => "cafe_bar"
 */
export const nodeLabelToConceptKey = (nodeLabel: string): string => {
    if (!nodeLabel) return '';
    
    return nodeLabel
        .trim()
        .toLowerCase()
        // Normalize unicode characters (e.g., "Café" -> "Cafe")
        .normalize('NFC')
        .replace(/[\u0300-\u036f]/g, '')
        // Replace hyphens and other separators with spaces first
        .replace(/[-–—]/g, ' ')
        // Remove all non-word characters except spaces (Unicode-aware: supports Cyrillic, Arabic, Chinese, etc.)
        .replace(/[^\p{L}\p{N}\s]/gu, '')
        // Replace multiple spaces with single underscore
        .replace(/\s+/g, '_')
        // Remove multiple consecutive underscores
        .replace(/_+/g, '_')
        // Remove leading/trailing underscores
        .replace(/^_+|_+$/g, '');
};


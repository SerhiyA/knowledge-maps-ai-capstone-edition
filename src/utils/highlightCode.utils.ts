import hljs from 'highlight.js';
import 'highlight.js/styles/atom-one-dark.css';

/**
 * Processes HTML content and highlights code blocks within <pre><code> tags
 * @param htmlContent - The HTML content string that may contain code blocks
 * @returns Processed HTML string with highlighted code
 */
export const highlightCodeInHTML = (htmlContent: string): string => {
  // Create a temporary DOM element to parse the HTML
  const tempDiv = document.createElement('div');
  tempDiv.innerHTML = htmlContent;

  // Find all <pre><code> blocks
  const codeBlocks = tempDiv.querySelectorAll('pre');
  
  codeBlocks.forEach((codeBlock) => {
    // Get the text content
    const code = codeBlock.textContent || '';
    
    // Try to detect the language from the class attribute
    const className = codeBlock.className || '';
    const languageMatch = className.match(/language-(\w+)/);
    const language = languageMatch ? languageMatch[1] : 'python';
    
    // Highlight the code
    const highlightedCode = hljs.highlight(code, { language }).value;
    
    // Replace the content with highlighted HTML
    codeBlock.innerHTML = highlightedCode;
    
    // Add the hljs class for styling
    codeBlock.classList.add('hljs');
  });

  // Also handle standalone <code> blocks that might be inline code
  const inlineCodeBlocks = tempDiv.querySelectorAll('code:not(pre code)');
  inlineCodeBlocks.forEach((codeBlock) => {
    // Only highlight if it looks like code (has multiple lines or specific patterns)
    const code = codeBlock.textContent || '';
    if (code.length > 20 || code.includes('\n') || code.includes('{') || code.includes('(')) {
      const highlightedCode = hljs.highlightAuto(code).value;
      codeBlock.innerHTML = highlightedCode;
      codeBlock.classList.add('hljs', 'inline-code');
    }
  });

  return tempDiv.innerHTML;
};

/**
 * Alternative approach using react-highlight for React components
 * This processes the HTML and returns JSX elements
 */
export const processHTMLWithHighlighting = (htmlContent: string) => {
  // This function can be used if you want to return JSX instead of HTML string
  // For now, we'll use the HTML string approach with highlightCodeInHTML
  return highlightCodeInHTML(htmlContent);
};

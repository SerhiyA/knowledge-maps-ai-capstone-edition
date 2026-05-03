import katex from 'katex';
import 'katex/dist/katex.min.css';
import { Logger } from './client-logger';

const log = new Logger('renderMath');

/**
 * Processes HTML content and renders LaTeX math expressions
 * Supports both inline \( ... \) and display \[ ... \] math
 * @param htmlContent - The HTML content string that may contain LaTeX math
 * @returns Processed HTML string with rendered math
 */
export const renderMathInHTML = (htmlContent: string): string => {
  // Create a temporary DOM element to parse the HTML
  const tempDiv = document.createElement('div');
  tempDiv.innerHTML = htmlContent;

  // Process inline math expressions \( ... \)
  const inlineMathRegex = /\\\(([\s\S]*?)\\\)/g;
  let processedContent = htmlContent.replace(inlineMathRegex, (match, mathContent) => {
    try {
      const rendered = katex.renderToString(mathContent.trim(), {
        displayMode: false,
        throwOnError: false,
        errorColor: '#cc0000',
        strict: false,
        trust: false,
      });
      return rendered;
    } catch (error) {
      log.warn('KaTeX inline math error:', error);
      return `<span class="math-error" title="Math rendering error: ${error}">${match}</span>`;
    }
  });

  // Process display math expressions \[ ... \]
  const displayMathRegex = /\\\[([\s\S]*?)\\\]/g;
  processedContent = processedContent.replace(displayMathRegex, (match, mathContent) => {
    try {
      const rendered = katex.renderToString(mathContent.trim(), {
        displayMode: true,
        throwOnError: false,
        errorColor: '#cc0000',
        strict: false,
        trust: false,
      });
      return `<div class="math-display">${rendered}</div>`;
    } catch (error) {
      log.warn('KaTeX display math error:', error);
      return `<div class="math-error" title="Math rendering error: ${error}">${match}</div>`;
    }
  });

  return processedContent;
};

/**
 * Alternative function that processes both code highlighting and math rendering
 * @param htmlContent - The HTML content string
 * @returns Processed HTML string with both code highlighting and math rendering
 */
export const processContentWithMathAndCode = async (htmlContent: string): Promise<string> => {
  // First render math, then highlight code
  const mathProcessed = renderMathInHTML(htmlContent);
  
  // Import highlightCodeInHTML dynamically to avoid circular dependencies
  const { highlightCodeInHTML } = await import('./highlightCode.utils');
  return highlightCodeInHTML(mathProcessed);
};

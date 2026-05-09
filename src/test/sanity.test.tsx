import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';

describe('test infra', () => {
  it('renders a React element under jsdom (proves JSX transform works)', () => {
    const { container } = render(<div>hello</div>);
    expect(container.textContent).toBe('hello');
  });
});

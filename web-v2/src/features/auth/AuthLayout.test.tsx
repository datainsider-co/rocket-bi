import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeProvider } from '@/app/theme/ThemeContext';
import { AuthLayout } from './AuthLayout';

describe('AuthLayout', () => {
  it('keeps the brand blue for what it holds', () => {
    render(
      <ThemeProvider>
        <AuthLayout>
          <button>Login</button>
        </AuthLayout>
      </ThemeProvider>
    );

    expect(screen.getByRole('main')).toContainElement(screen.getByRole('button', { name: 'Login' }));
    expect(screen.getByRole('main').closest('.auth-layout')).toHaveStyle({ '--color-brand': '#0066ff' });
  });
});

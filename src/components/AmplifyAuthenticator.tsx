import { Authenticator, ThemeProvider, type Theme, translations } from '@aws-amplify/ui-react';
import { I18n } from 'aws-amplify/utils';

interface AmplifyAuthenticatorProps {
  children?: React.ReactNode;
  initialState?: 'signIn' | 'signUp';
}

I18n.putVocabularies(translations);
I18n.setLanguage('en');

const theme: Theme = {
  name: 'shadcn-auth',
  tokens: {
    colors: {
      background: { primary: { value: 'var(--background)' } },
      font: {
        primary: { value: 'var(--foreground)' },
        secondary: { value: 'var(--muted-foreground)' },
      },
      border: { primary: { value: 'var(--border)' } },
    },
    radii: {
      small: { value: 'calc(var(--radius) * 0.6)' },
      medium: { value: 'var(--radius)' },
      large: { value: 'calc(var(--radius) * 1.4)' },
    },
    fonts: {
      default: {
        variable: { value: 'var(--font-inter), sans-serif' },
        static: { value: 'var(--font-inter), sans-serif' },
      },
    },
    components: {
      authenticator: {
        router: {
          borderWidth: { value: '0' },
          boxShadow: { value: 'none' },
          backgroundColor: { value: 'transparent' },
        },
        form: {
          padding: { value: '0' },
        },
      },
      button: {
        borderRadius: { value: 'var(--radius)' },
        primary: {
          backgroundColor: { value: 'var(--primary)' },
          color: { value: 'var(--primary-foreground)' },
          _hover: { backgroundColor: { value: 'color-mix(in oklch, var(--primary) 90%, transparent)' } },
          _focus: { backgroundColor: { value: 'var(--primary)' } },
          _active: { backgroundColor: { value: 'var(--primary)' } },
        },
        link: {
          color: { value: 'var(--foreground)' },
          _hover: { color: { value: 'var(--muted-foreground)' } },
        },
      },
      fieldcontrol: {
        borderColor: { value: 'var(--border)' },
        borderWidth: { value: '1px' },
        borderRadius: { value: 'var(--radius)' },
        color: { value: 'var(--foreground)' },
        _focus: {
          borderColor: { value: 'var(--ring)' },
          boxShadow: { value: '0 0 0 3px color-mix(in oklch, var(--ring) 25%, transparent)' },
        },
      },
      tabs: {
        item: {
          color: { value: 'var(--muted-foreground)' },
          borderColor: { value: 'transparent' },
          _hover: { color: { value: 'var(--foreground)' } },
          _active: {
            color: { value: 'var(--foreground)' },
            borderColor: { value: 'var(--foreground)' },
          },
        },
      },
    },
  },
};

const formFields = {
  signIn: {
    username: { placeholder: 'Email', isRequired: true, labelHidden: true },
    password: { placeholder: 'Password', isRequired: true, labelHidden: true },
  },
  signUp: {
    given_name: { placeholder: 'First name', isRequired: true, labelHidden: true, order: 1 },
    family_name: { placeholder: 'Last name', isRequired: true, labelHidden: true, order: 2 },
    email: { placeholder: 'Email', isRequired: true, labelHidden: true, order: 3 },
    password: { placeholder: 'Password', isRequired: true, labelHidden: true, order: 4 },
    confirm_password: { placeholder: 'Confirm password', isRequired: true, labelHidden: true, order: 5 },
  },
};

export function AmplifyAuthenticator({ children, initialState }: AmplifyAuthenticatorProps) {
  return (
    <ThemeProvider theme={theme}>
      <Authenticator formFields={formFields} initialState={initialState}>
        {children ? () => <>{children}</> : undefined}
      </Authenticator>
    </ThemeProvider>
  );
}

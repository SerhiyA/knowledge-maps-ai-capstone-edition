import { Link, Navigate } from 'react-router-dom';
import { BookOpen } from 'lucide-react';
import { useAuthenticator } from '@aws-amplify/ui-react';
import { AmplifyAuthenticator } from '../components/AmplifyAuthenticator';

export default function AuthPage({ initialState }: { initialState: 'signIn' | 'signUp' }) {
  const { authStatus } = useAuthenticator((context) => [context.authStatus]);
  const isSignUp = initialState === 'signUp';

  if (authStatus === 'authenticated') {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 px-4 py-12">
      <div className="w-full max-w-md">
        <Link to="/" className="mb-8 flex items-center justify-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground">
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <BookOpen className="h-4 w-4" />
          </span>
          Agentic Course Studio
        </Link>

        <div className="rounded-lg border border-border bg-background p-8 shadow-sm">
          <div className="mb-6 text-center">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              {isSignUp ? 'Create your account' : 'Welcome back'}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {isSignUp
                ? 'Start building grounded concept maps from your sources.'
                : 'Sign in to continue to your courses.'}
            </p>
          </div>

          <AmplifyAuthenticator initialState={initialState} />
        </div>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          {isSignUp ? (
            <>Already have an account? <Link to="/signin" className="font-medium text-foreground hover:underline">Sign in</Link></>
          ) : (
            <>Don't have an account? <Link to="/signup" className="font-medium text-foreground hover:underline">Sign up</Link></>
          )}
        </p>
      </div>
    </div>
  );
}

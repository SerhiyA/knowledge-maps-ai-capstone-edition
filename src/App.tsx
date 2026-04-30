import '@aws-amplify/ui-react/styles.css';
import { Amplify } from 'aws-amplify';
import { Authenticator, useAuthenticator } from '@aws-amplify/ui-react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import outputs from '../amplify_outputs.json';
import AppShell from './layouts/AppShell';
import AuthPage from './pages/AuthPage';
import CoursePage from './pages/CoursePage';
import DashboardPage from './pages/DashboardPage';
import AgenticCoursePage from './pages/AgenticCourse';

Amplify.configure(outputs);

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { authStatus } = useAuthenticator((context) => [context.authStatus]);
  if (authStatus === 'configuring') return null;
  if (authStatus !== 'authenticated') return <Navigate to="/signin" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <Authenticator.Provider>
      <BrowserRouter>
        <Routes>
          <Route path="/signin" element={<AuthPage initialState="signIn" />} />
          <Route path="/signup" element={<AuthPage initialState="signUp" />} />

          <Route
            element={(
              <ProtectedRoute>
                <AppShell />
              </ProtectedRoute>
            )}
          >
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/courses/:courseId" element={<CoursePage />} />
            <Route path="/create-agentic-course" element={<AgenticCoursePage />} />
            <Route path="/agentic-course" element={<AgenticCoursePage />} />
            <Route path="/agentic-course/:conceptKey" element={<AgenticCoursePage />} />
            <Route path="/agentic-course/course/:courseId" element={<AgenticCoursePage />} />
            <Route path="/agentic-course/course/:courseId/:conceptKey" element={<AgenticCoursePage />} />
          </Route>

          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </Authenticator.Provider>
  );
}

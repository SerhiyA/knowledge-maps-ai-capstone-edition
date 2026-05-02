import { BookOpen, LayoutDashboard, LogOut, Sparkles } from 'lucide-react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { authService } from '@/services/auth';
import { cn } from '@/lib/utils';

function navClass({ isActive }: { isActive: boolean }) {
  return cn(
    'inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors',
    isActive ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
  );
}

export default function AppShell() {
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await authService.signOut();
    navigate('/signin');
  };

  return (
    <div className="min-h-screen w-full min-w-0 overflow-x-hidden bg-background text-foreground">
      <header className="sticky top-0 z-30 w-full border-b border-border bg-background/95 backdrop-blur">
        <div className="flex h-[75px] w-full min-w-0 items-center justify-between px-6">
          <NavLink to="/dashboard" className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-semibold leading-none">Agentic Course Studio</p>
              <p className="mt-1 text-xs text-muted-foreground">Capstone project</p>
            </div>
          </NavLink>

          <nav className="flex items-center gap-2">
            <NavLink to="/dashboard" className={navClass}>
              <LayoutDashboard className="h-4 w-4" />
              Dashboard
            </NavLink>
            <NavLink to="/create-agentic-course" className={navClass}>
              <Sparkles className="h-4 w-4" />
              Create
            </NavLink>
            <Button variant="ghost" size="icon" onClick={handleSignOut} aria-label="Sign out">
              <LogOut className="h-4 w-4" />
            </Button>
          </nav>
        </div>
      </header>
      <main className="min-h-[calc(100vh-75px)] w-full min-w-0">
        <Outlet />
      </main>
    </div>
  );
}

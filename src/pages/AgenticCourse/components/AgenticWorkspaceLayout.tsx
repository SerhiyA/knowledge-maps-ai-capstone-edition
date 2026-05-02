import type { ReactNode } from 'react';
import { Map, MessageSquare } from 'lucide-react';
import {
  ResizablePanelGroup,
  ResizablePanel,
  ResizableHandle,
} from '@/components/ui/resizable';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';

interface AgenticWorkspaceLayoutProps {
  map: ReactNode;
  chat: ReactNode;
  mobileTab: string;
  onMobileTabChange: (tab: string) => void;
}

export function AgenticWorkspaceLayout({ map, chat, mobileTab, onMobileTabChange }: AgenticWorkspaceLayoutProps) {
  return (
    <>
      <MobileWorkspaceTabs map={map} chat={chat} value={mobileTab} onChange={onMobileTabChange} />
      <DesktopWorkspacePanels map={map} chat={chat} />
    </>
  );
}

function MobileWorkspaceTabs({
  map,
  chat,
  value,
  onChange,
}: {
  map: ReactNode;
  chat: ReactNode;
  value: string;
  onChange: (tab: string) => void;
}) {
  return (
    <Tabs value={value} onValueChange={onChange} className="flex h-full w-full min-w-0 flex-col lg:hidden">
      <TabsList>
        <TabsTrigger value="map">
          <Map className="h-4 w-4" />
          Map
        </TabsTrigger>
        <TabsTrigger value="chat">
          <MessageSquare className="h-4 w-4" />
          Chat
        </TabsTrigger>
      </TabsList>
      <TabsContent value="map" className="min-w-0">{map}</TabsContent>
      <TabsContent value="chat" className="min-w-0">{chat}</TabsContent>
    </Tabs>
  );
}

function DesktopWorkspacePanels({ map, chat }: { map: ReactNode; chat: ReactNode }) {
  return (
    <div className="hidden h-full w-full min-w-0 lg:block">
      <ResizablePanelGroup orientation="horizontal" className="min-w-0">
        <ResizablePanel defaultSize="75%" minSize="40%" className="min-w-0">{map}</ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel defaultSize="25%" minSize="20%" maxSize="50%" className="min-w-0">{chat}</ResizablePanel>
      </ResizablePanelGroup>
    </div>
  );
}

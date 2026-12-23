import { BoxIcon, ImagesIcon, MessageSquareIcon } from "lucide-react"

import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { AgentPanel } from "@/features/agent/agent-panel"
import { AgentRuntime } from "@/features/agent/runtime"
import { ReferencesPanel } from "@/features/references/references-panel"
import { UploadProvider } from "@/features/references/upload"
import { WorkArea } from "@/features/work/work-area"
import { useMediaQuery } from "@/hooks/use-media-query"
import { useWorkspace, type Panel } from "@/lib/backend"

const TABS = [
  { id: "references", label: "References", icon: ImagesIcon, Panel: ReferencesPanel },
  { id: "work", label: "Work", icon: BoxIcon, Panel: WorkArea },
  { id: "agent", label: "Agent", icon: MessageSquareIcon, Panel: AgentPanel },
]

export function WorkspaceView() {
  const wide = useMediaQuery("(min-width: 1100px)")
  return (
    <UploadProvider>
      <AgentRuntime>{wide ? <Columns /> : <TabbedColumns />}</AgentRuntime>
    </UploadProvider>
  )
}

function Columns() {
  return (
    <ResizablePanelGroup className="min-h-0 flex-1">
      <ResizablePanel defaultSize="20" minSize={240} maxSize="32">
        <aside aria-label="References" className="h-full">
          <ReferencesPanel />
        </aside>
      </ResizablePanel>
      <ResizableHandle />
      <ResizablePanel defaultSize="51" minSize={480}>
        <main aria-label="Work" className="h-full">
          <WorkArea />
        </main>
      </ResizablePanel>
      <ResizableHandle />
      <ResizablePanel defaultSize="29" minSize={320} maxSize="45">
        <aside aria-label="Agent" className="h-full">
          <AgentPanel />
        </aside>
      </ResizablePanel>
    </ResizablePanelGroup>
  )
}

function TabbedColumns() {
  const { panel, setPanel } = useWorkspace()
  return (
    <Tabs
      value={panel}
      onValueChange={(next) => setPanel(next as Panel)}
      className="min-h-0 flex-1 gap-0"
    >
      {TABS.map(({ id, Panel }) => (
        <TabsContent key={id} value={id} className="min-h-0">
          <Panel />
        </TabsContent>
      ))}
      <TabsList
        variant="line"
        className="order-last w-full shrink-0 border-t bg-card p-0 pb-[env(safe-area-inset-bottom)] group-data-horizontal/tabs:h-14"
      >
        {TABS.map(({ id, label, icon: Icon }) => (
          <TabsTrigger key={id} value={id} className="h-full flex-col gap-0.5 text-xs after:hidden">
            <Icon className="size-5" />
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}

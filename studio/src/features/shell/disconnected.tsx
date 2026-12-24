import { useQuery } from "@tanstack/react-query"
import { PlugZapIcon } from "lucide-react"

import { CopyButton } from "@/components/copy-button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Spinner } from "@/components/ui/spinner"
import { AddressForm } from "@/features/shell/address-form"
import { isOriginRefused } from "@/lib/api"
import { useBackend } from "@/lib/backend"

export function Command({ text }: { text: string }) {
  return (
    <div className="flex w-full items-center gap-2 rounded-lg border bg-card py-1.5 ps-3 pe-1.5">
      <code className="min-w-0 flex-1 text-start text-sm break-all">{text}</code>
      <CopyButton text={text} label="Copy" variant="ghost" size="sm" />
    </div>
  )
}

export function Disconnected() {
  const { api, address } = useBackend()
  const refused = useQuery({
    queryKey: [api.base, "refused"],
    queryFn: () => isOriginRefused(api.base),
    refetchInterval: 5000,
  })
  return (
    <main className="flex flex-1 overflow-y-auto">
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <PlugZapIcon />
          </EmptyMedia>
          <EmptyTitle className="text-lg">
            {refused.data ? "The backend doesn't trust this page yet" : "Start the backend"}
          </EmptyTitle>
          <EmptyDescription>
            {refused.data
              ? "It is running, but it only answers pages it knows. Add this line to the .env file next to docker-compose.yml, then restart it."
              : "The Studio renders on your own machine. Run this in the project folder:"}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="max-w-md gap-4">
          <Command
            text={refused.data ? `STUDIO_ORIGINS=${location.origin}` : "docker compose up"}
          />
          <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <Spinner /> Waiting for {address}
          </p>
          <div className="w-full border-t pt-4 text-start">
            <AddressForm />
          </div>
        </EmptyContent>
      </Empty>
    </main>
  )
}

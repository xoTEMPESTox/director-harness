import { memo, useMemo } from "react"
import {
  unstable_useMentionAdapter,
  useAssistantDataUI,
  type TextMessagePartComponent,
  type ToolCallMessagePartComponent,
} from "@assistant-ui/react"
import { LexicalComposerInput, type DirectiveChipProps } from "@assistant-ui/react-lexical"
import { BoxIcon, KeyRoundIcon } from "lucide-react"

import { ComposerTriggerPopover } from "@/components/assistant-ui/elements/composer-trigger-popover.aui"
import { createDirectiveText } from "@/components/assistant-ui/elements/directive-text.aui"
import { Thread, type ThreadComponents } from "@/components/assistant-ui/elements/thread.aui"
import {
  ToolFallbackContent,
  ToolFallbackRoot,
  ToolFallbackTrigger,
} from "@/components/assistant-ui/elements/tool-fallback.aui"
import {
  ToolGroupContent,
  ToolGroupRoot,
  ToolGroupTrigger,
} from "@/components/assistant-ui/elements/tool-group.aui"
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ClipCard, HandoffCard, RenderCard } from "@/features/agent/cards"
import { useChatHistoryStatus } from "@/features/agent/runtime"
import { useOpenSettings } from "@/features/settings/settings-dialog"
import { useAssets, useBackend, useHealth, useProjectState } from "@/lib/backend"
import { describeTool } from "@/lib/chat"
import { ASSET_KINDS, type Icon } from "@/lib/kinds"
import { createMentionFormatter, mentionCategories, SHOT_MENTION } from "@/lib/mentions"

const MENTION_ICONS: Record<string, Icon> = {
  ...Object.fromEntries(ASSET_KINDS.map((k) => [k.mention, k.icon])),
  [SHOT_MENTION]: BoxIcon,
}

function useMentions() {
  const { data: assets } = useAssets()
  const { data: state } = useProjectState()
  return useMemo(() => {
    const categories = mentionCategories(assets, state?.shots ?? [])
    return { categories, formatter: createMentionFormatter(categories) }
  }, [assets, state?.shots])
}

/** Same look as the chips in sent messages. */
function MentionChip({ directiveType, label }: DirectiveChipProps) {
  const Icon = MENTION_ICONS[directiveType] ?? BoxIcon
  return (
    <Badge variant="secondary" className="px-1.5 text-[13px] leading-none">
      <Icon />
      {label}
    </Badge>
  )
}

function ComposerInput() {
  const { formatter } = useMentions()
  return (
    <LexicalComposerInput
      placeholder="Ask for a change, or type @ to point at something"
      formatter={formatter}
      directiveChip={MentionChip}
      className="aui-composer-input relative max-h-48 min-h-14 w-full overflow-y-auto px-2 py-1 text-base leading-6 md:text-sm [&_.aui-lexical-placeholder]:pointer-events-none [&_.aui-lexical-placeholder]:absolute [&_.aui-lexical-placeholder]:inset-x-2 [&_.aui-lexical-placeholder]:top-1 [&_.aui-lexical-placeholder]:text-muted-foreground [&_[contenteditable]]:min-h-12 [&_[contenteditable]]:outline-none"
    />
  )
}

function ComposerPopover() {
  const { categories, formatter } = useMentions()
  const mention = unstable_useMentionAdapter({
    categories,
    formatter,
    iconMap: MENTION_ICONS,
    fallbackIcon: BoxIcon,
  })
  return (
    <ComposerTriggerPopover
      char="@"
      {...mention}
      emptyCategoriesLabel="Nothing to mention yet. Add references on the left."
      className="max-h-72 w-72 overflow-y-auto shadow-lg"
    />
  )
}

const UserText: TextMessagePartComponent = memo(function UserText(props) {
  const { formatter } = useMentions()
  const Text = useMemo(
    () => createDirectiveText(formatter, { iconMap: MENTION_ICONS }),
    [formatter]
  )
  // eslint-disable-next-line react-hooks/static-components -- the library's factory; memoised above
  return <Text {...props} />
})

/** One line per tool: what it did. Opens to the full summary when that is cut off. */
const ToolRow: ToolCallMessagePartComponent = ({ toolName, args, status, isError }) => {
  const summary = String(args.summary ?? "")
  const { action, detail } = describeTool(toolName, summary)
  return (
    <ToolFallbackRoot>
      <ToolFallbackTrigger
        toolName={toolName}
        status={status}
        isError={isError}
        className="w-full py-1 text-xs [&_svg]:size-3.5 [&>[data-slot=tool-fallback-trigger-chevron]]:ms-auto [&>[data-slot=tool-fallback-trigger-label]]:truncate [&>[data-slot=tool-fallback-trigger-label]]:leading-normal"
      >
        <span className="font-medium text-foreground">{action}</span> {detail}
      </ToolFallbackTrigger>
      <ToolFallbackContent>
        <p className="font-mono text-xs wrap-anywhere text-muted-foreground">
          {summary || "No details."}
        </p>
      </ToolFallbackContent>
    </ToolFallbackRoot>
  )
}

const ToolGroup: NonNullable<ThreadComponents["ToolGroup"]> = ({ group, children }) => {
  const count = group.indices.length
  if (count < 5) return <div className="my-1.5 flex flex-col">{children}</div>
  return (
    <ToolGroupRoot variant="ghost" className="my-1.5">
      <ToolGroupTrigger
        count={count}
        label={`${count} steps`}
        active={group.status.type === "running"}
      />
      <ToolGroupContent>{children}</ToolGroupContent>
    </ToolGroupRoot>
  )
}

function Welcome() {
  return (
    <div className="mb-6 flex flex-col gap-1.5 px-2">
      <p className="text-xl font-medium tracking-tight text-balance">What should change?</p>
      <p className="text-sm text-pretty text-muted-foreground">
        The agent writes the blockout in code, renders it and shows you the result here.
      </p>
    </div>
  )
}

const COMPONENTS: ThreadComponents = {
  ComposerInput,
  ComposerPopover,
  UserText,
  ToolFallback: ToolRow,
  ToolGroup,
  Welcome,
}

export function AgentPanel() {
  useAssistantDataUI({ name: "render", render: RenderCard })
  useAssistantDataUI({ name: "clip", render: ClipCard })
  useAssistantDataUI({ name: "handoff", render: HandoffCard })
  const openSettings = useOpenSettings()
  const { example } = useBackend()
  const health = useHealth()
  const sdkMissing = health.data?.agent_reason === "sdk_missing"
  const history = useChatHistoryStatus()

  return (
    <div className="flex h-full flex-col bg-card [&_.aui-root]:bg-card [&_.aui-thread-viewport-footer]:bg-card">
      {example && (
        <p className="shrink-0 border-b px-4 py-2 text-xs text-muted-foreground">
          Scripted sample chat. Connect a backend to talk to the agent.
        </p>
      )}
      {health.data && !health.data.agent && (
        <Alert className="m-3 mb-0 w-auto">
          <KeyRoundIcon />
          <AlertTitle>Turn on the agent</AlertTitle>
          <AlertDescription>
            {sdkMissing ? (
              <p>
                The backend is missing its package. Run <code>pip install -r requirements.txt</code>{" "}
                and restart it, or use Docker, which includes it.
              </p>
            ) : (
              "It needs your Anthropic API key. Rendering, handoffs and clips work without it."
            )}
          </AlertDescription>
          {!sdkMissing && (
            <AlertAction>
              <Button size="sm" onClick={openSettings}>
                Add key
              </Button>
            </AlertAction>
          )}
        </Alert>
      )}
      {history.error && (
        <Alert className="m-3 mb-0 w-auto">
          <AlertTitle>Earlier messages didn't load</AlertTitle>
          <AlertAction>
            <Button size="sm" variant="outline" onClick={history.retry}>
              Try again
            </Button>
          </AlertAction>
        </Alert>
      )}
      <div className="min-h-0 flex-1">
        <Thread components={COMPONENTS} autoFocus={false} />
      </div>
    </div>
  )
}

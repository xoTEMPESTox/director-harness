import { CheckIcon, CopyIcon } from "lucide-react"
import type { ComponentProps } from "react"

import { Button } from "@/components/ui/button"
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard"

export function CopyButton({
  text,
  label,
  ...props
}: { text: string; label: string } & Omit<ComponentProps<typeof Button>, "onClick" | "children">) {
  const { isCopied, copyToClipboard } = useCopyToClipboard()
  return (
    <Button type="button" onClick={() => copyToClipboard(text)} {...props}>
      {isCopied ? <CheckIcon /> : <CopyIcon />}
      <span aria-live="polite">{isCopied ? "Copied" : label}</span>
    </Button>
  )
}

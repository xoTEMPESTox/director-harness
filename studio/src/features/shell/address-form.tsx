import { useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { normaliseAddress, useBackend } from "@/lib/backend"

export function AddressForm({ onDone }: { onDone?: () => void }) {
  const { address, setAddress } = useBackend()
  const [text, setText] = useState(address)
  const [invalid, setInvalid] = useState(false)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const next = text.trim() === "" ? null : normaliseAddress(text)
    if (text.trim() !== "" && next === null) return setInvalid(true)
    setAddress(next)
    onDone?.()
  }
  return (
    <form onSubmit={submit}>
      <Field data-invalid={invalid || undefined}>
        <FieldLabel htmlFor="backend-address">Backend address</FieldLabel>
        <div className="flex gap-2">
          <Input
            id="backend-address"
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setInvalid(false)
            }}
            aria-invalid={invalid}
            aria-describedby="backend-address-help"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
          />
          <Button type="submit" variant="outline">
            Connect
          </Button>
        </div>
        {invalid ? (
          <FieldError id="backend-address-help">That isn't a web address.</FieldError>
        ) : (
          <FieldDescription id="backend-address-help">
            Remembered in this browser. Leave empty for the default.
          </FieldDescription>
        )}
      </Field>
    </form>
  )
}

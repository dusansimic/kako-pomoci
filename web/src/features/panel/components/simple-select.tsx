import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { cn } from "@/lib/utils"

export type Option = { value: string; label: string }

type Props = {
  value: string
  onValueChange: (value: string) => void
  options: Option[]
  placeholder?: string
  id?: string
  className?: string
  disabled?: boolean
  size?: "sm" | "default"
  "aria-label"?: string
  "aria-invalid"?: boolean
  "data-testid"?: string
}

/** SimpleSelect is a shadcn Select for a list of { value, label } options. Value "" means nothing selected. */
export function SimpleSelect({
  value,
  onValueChange,
  options,
  placeholder,
  id,
  className,
  disabled,
  size,
  "aria-label": ariaLabel,
  "aria-invalid": invalid,
  "data-testid": testId,
}: Props) {
  return (
    <Select
      value={value === "" ? null : value}
      onValueChange={(v) => onValueChange(v ?? "")}
      items={options}
      disabled={disabled}
    >
      <SelectTrigger
        id={id}
        size={size}
        className={cn("w-full", className)}
        aria-label={ariaLabel}
        aria-invalid={invalid}
        data-testid={testId}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {options.map((option) => (
          <SelectItem
            key={option.value}
            value={option.value}
            data-testid={testId ? `${testId}-${option.value}` : undefined}
          >
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

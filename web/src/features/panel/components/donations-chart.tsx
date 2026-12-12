import { parseISO } from "date-fns"
import { format } from "date-fns"
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"

import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import type { DailyCount } from "@/gen/kakopomoci/v1/emergency_pb"

type Props = {
  data: DailyCount[]
  label: string
}

/** DonationsChart is a bar chart of donation entries per day. Loaded lazily (Recharts is large). */
export default function DonationsChart({ data, label }: Props) {
  const config = {
    count: { label, color: "var(--primary)" },
  } satisfies ChartConfig
  const rows = data.map((d) => ({
    date: format(parseISO(d.date), "dd.MM."),
    count: d.count,
  }))
  return (
    <ChartContainer
      config={config}
      className="aspect-auto h-64 w-full"
      data-testid="donations-chart"
    >
      <BarChart data={rows} accessibilityLayer>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="date" tickLine={false} axisLine={false} />
        <YAxis
          allowDecimals={false}
          width={32}
          tickLine={false}
          axisLine={false}
        />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Bar dataKey="count" fill="var(--color-count)" radius={4} />
      </BarChart>
    </ChartContainer>
  )
}

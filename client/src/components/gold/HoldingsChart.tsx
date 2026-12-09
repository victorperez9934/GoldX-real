import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { HoldingPoint } from "@/lib/holdings";

export function HoldingsChart({ points }: { points: HoldingPoint[] }) {
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="rgba(255,255,255,0.08)" vertical={false} />
          <XAxis dataKey="label" tick={{ fill: "#cbbd9a", fontSize: 12 }} axisLine={false} tickLine={false} />
          <YAxis
            tick={{ fill: "#cbbd9a", fontSize: 12 }}
            axisLine={false}
            tickLine={false}
            width={48}
            allowDecimals
          />
          <Tooltip
            formatter={(value) => [`${Number(value).toLocaleString("en-US")} g`, "Holdings"]}
            contentStyle={{ borderRadius: 12, borderColor: "#3a3224", background: "#241f18", color: "#f6f1e6" }}
          />
          <Area type="monotone" dataKey="grams" stroke="#e2b340" fill="#e2b34033" strokeWidth={2} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

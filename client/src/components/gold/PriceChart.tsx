import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type PricePoint = {
  label: string;
  price: number;
};

export function PriceChart({ points, height = 288 }: { points: PricePoint[]; height?: number }) {
  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="gold-price-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#e2b340" stopOpacity={0.45} />
              <stop offset="100%" stopColor="#e2b340" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="rgba(255,255,255,0.08)" vertical={false} />
          <XAxis dataKey="label" tick={{ fill: "#cbbd9a", fontSize: 12 }} axisLine={false} tickLine={false} />
          <YAxis
            tick={{ fill: "#cbbd9a", fontSize: 12 }}
            axisLine={false}
            tickLine={false}
            width={56}
            domain={["auto", "auto"]}
          />
          <Tooltip
            formatter={(value) => {
              const numeric = Number(value);
              const text = Number.isFinite(numeric)
                ? numeric.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })
                : String(value);
              return [`${text} USD/g`, "Ledger quote"];
            }}
            contentStyle={{ borderRadius: 12, borderColor: "#3a3224", background: "#241f18", color: "#f6f1e6" }}
          />
          <Area type="monotone" dataKey="price" stroke="#e2b340" fill="url(#gold-price-fill)" strokeWidth={2} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

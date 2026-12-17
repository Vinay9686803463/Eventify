import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

export default function AnalyticsBars({ data, field, label }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} title={label}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis dataKey="name" stroke="var(--text-muted)" tick={{ fontSize: 11 }} />
        <YAxis stroke="var(--text-muted)" allowDecimals={false} />
        <Tooltip contentStyle={{ background: 'var(--surface)' }} />
        <Legend />
        <Bar dataKey={field} fill="var(--primary)" name={label} radius={[6, 6, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  )
}

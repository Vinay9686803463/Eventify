import { lazy, Suspense } from 'react'

const Chart = lazy(() => import('./AnalyticsBars'))

export default function DashboardChart(props) {
  return (
    <div style={{ width: '100%', height: 300 }}>
      <Suspense fallback={<div className="db-skeleton" role="status" aria-label="Loading chart" />}>
        <Chart {...props} />
      </Suspense>
    </div>
  )
}

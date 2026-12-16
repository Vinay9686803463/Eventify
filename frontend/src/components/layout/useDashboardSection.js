import { useSearchParams } from 'react-router-dom'

export default function useDashboardSection(items) {
  const [params, setParams] = useSearchParams()
  const requested = params.get('section')
  const section = items.some(item => item.key === requested) ? requested : 'overview'
  function select(key) {
    setParams(key === 'overview' ? {} : { section: key })
  }
  return [section, select]
}

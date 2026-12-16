import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { favoritesApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { normalizeList } from '../../utils/eventUtils'

export default function useFavorites() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [saved, setSaved] = useState(null)
  const [pending, setPending] = useState({})
  const [favoriteError, setFavoriteError] = useState('')
  const account = user?.id
  const favorites = saved?.account === account ? saved?.items || {} : {}

  useEffect(() => {
    if (!account) return
    let mounted = true
    favoritesApi.list().then(({ data }) => {
      if (!mounted) return
      const items = Object.fromEntries(normalizeList(data).map(f => [f.event_id, true]))
      setSaved({ account, items })
      setFavoriteError('')
    }).catch(() => {
      if (mounted) setFavoriteError('Could not load saved events. Reload to try again.')
    })
    return () => { mounted = false }
  }, [account])

  const favoriteBusy = id => !!account && (account !== saved?.account || pending[id])
  async function toggleFavorite({ id }) {
    if (id == null || favoriteBusy(id)) return
    if (!account) {
      navigate('/login', { state: { from: { pathname: `/event/${id}` } } })
      return
    }
    setPending(prev => ({ ...prev, [id]: true }))
    setFavoriteError('')
    try {
      if (favorites[id]) await favoritesApi.remove(id)
      else await favoritesApi.add(id)
      setSaved(prev => prev.account !== account ? prev : {
        account, items: { ...prev.items, [id]: !favorites[id] },
      })
    } catch {
      setFavoriteError('Could not update saved events. Please try again.')
    } finally {
      setPending(prev => ({ ...prev, [id]: false }))
    }
  }
  return { favorites, favoriteBusy, favoriteError, toggleFavorite }
}

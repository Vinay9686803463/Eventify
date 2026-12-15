export default function CategoryCard({ icon: Icon, name, count, onClick }) {
  return (
    <button type="button" className="category-card" onClick={onClick}>
      <div className="category-icon">
        <Icon size={24} />
      </div>
      <div className="category-name">{name}</div>
      {typeof count === 'number' && (
        <div className="category-count">{count} {count === 1 ? 'event' : 'events'}</div>
      )}
    </button>
  )
}

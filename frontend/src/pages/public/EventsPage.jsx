import EventsList from '../../components/Events/EventsList'
import Container from '../../components/ui/Container'

const EventsPage = () => {
  return (
    <section className="min-h-[calc(100vh-64px)] py-12">
      <Container>
        <div className="mb-10">
          <p className="text-[var(--ac)] font-medium mb-2">Discover</p>
          <h1 className="text-4xl font-bold mb-3">Explore Events</h1>
          <p className="text-[var(--fc-muted)] max-w-2xl">
            Browse upcoming events. When the events API is connected, listings will appear here automatically.
          </p>
        </div>
        <EventsList />
      </Container>
    </section>
  )
}

export default EventsPage

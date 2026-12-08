import EventsList from '../../components/Events/EventsList';
import { Container } from '../../styles';

const EventsPage = () => {
  return (
    <section className="min-h-screen bg-background">
      <Container>
        <h1 className="text-4xl font-bold mb-10">Explore Events</h1>
        <EventsList showSidebar={false} />
      </Container>
    </section>
  );
};

export default EventsPage;

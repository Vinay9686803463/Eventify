import { Link, useNavigate } from 'react-router-dom'
import { Search, Calendar, Ticket, ArrowRight, MapPin, Sparkles, Shield, Users } from 'lucide-react'
import { useState } from 'react'

const categories = [
  { name: 'Technology', icon: Sparkles },
  { name: 'Music', icon: Ticket },
  { name: 'Business', icon: Users },
  { name: 'Arts', icon: Calendar },
  { name: 'Sports', icon: Shield },
  { name: 'Community', icon: MapPin },
]

export default function HomePage() {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')

  const onSearch = (e) => {
    e.preventDefault()
    const q = query.trim()
    navigate(q ? `/explore?q=${encodeURIComponent(q)}` : '/explore')
  }

  return (
    <main>
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-[var(--border)]">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(163,103,229,0.18),_transparent_55%),radial-gradient(ellipse_at_bottom_right,_rgba(99,179,237,0.12),_transparent_50%)]" />
        <div className="container mx-auto px-4 py-20 md:py-28 relative">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-2 text-sm text-[var(--ac)] font-medium mb-5 px-3 py-1 rounded-full bg-[var(--ac-soft)] border border-[var(--ac)]/20">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--ac)]" />
              The platform for memorable events
            </p>
            <h1 className="text-4xl sm:text-5xl md:text-6xl font-bold tracking-tight leading-[1.1] mb-6">
              Discover events.
              <span className="block text-[var(--fc-muted)]">Manage experiences.</span>
            </h1>
            <p className="text-lg text-[var(--fc-muted)] max-w-2xl mb-10 leading-relaxed">
              Eventify brings attendees and organizers together. Find your next experience, register in seconds, and manage events with confidence.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 mb-12">
              <Link to="/explore" className="btn btn-primary">
                Explore events <ArrowRight className="w-4 h-4" />
              </Link>
              <Link to="/register" className="btn btn-secondary">
                Create an account
              </Link>
            </div>

            <form onSubmit={onSearch} className="max-w-2xl">
              <div className="flex flex-col sm:flex-row gap-3 p-2 bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl shadow-lg shadow-black/20">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[var(--fc-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search for events, categories, or locations..."
                    className="w-full bg-transparent border-0 rounded-lg px-3 py-3 pl-10 focus:outline-none text-[var(--fc)] placeholder:text-[var(--fc-muted)]"
                    aria-label="Search events"
                  />
                </div>
                <button type="submit" className="btn btn-primary justify-center sm:justify-start">
                  Search
                </button>
              </div>
            </form>
          </div>
        </div>
      </section>

      {/* Stats / trust strip */}
      <section className="border-b border-[var(--border)] bg-[var(--bg-card)]/30">
        <div className="container mx-auto px-4 py-8">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6 text-center md:text-left">
            {[
              { label: 'Built for organizers', value: 'Simple tools' },
              { label: 'For attendees', value: 'Fast booking' },
              { label: 'Secure access', value: 'JWT auth' },
              { label: 'Powered by', value: 'FastAPI + React' },
            ].map((item) => (
              <div key={item.label}>
                <div className="text-sm font-semibold text-[var(--fc)]">{item.value}</div>
                <div className="text-xs text-[var(--fc-muted)] mt-1">{item.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Categories */}
      <section className="py-16 md:py-20">
        <div className="container mx-auto px-4">
          <div className="flex items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-[var(--ac)] font-medium mb-2">Browse</p>
              <h2 className="text-3xl font-bold">Explore by category</h2>
              <p className="text-[var(--fc-muted)] mt-2">Find the kind of experience you’re looking for.</p>
            </div>
            <Link to="/explore" className="hidden sm:inline-flex items-center gap-2 text-sm text-[var(--fc-muted)] hover:text-[var(--fc)]">
              View all <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {categories.map((cat) => (
              <button
                key={cat.name}
                onClick={() => navigate(`/explore?category=${encodeURIComponent(cat.name.toLowerCase())}`)}
                className="group bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl p-5 text-left hover:border-[var(--ac)]/40 hover:bg-[#1f1f22] transition-all"
              >
                <div className="w-10 h-10 rounded-xl bg-[var(--ac-soft)] flex items-center justify-center mb-4 group-hover:scale-105 transition-transform">
                  <cat.icon className="w-5 h-5 text-[var(--ac)]" />
                </div>
                <div className="font-medium text-sm">{cat.name}</div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Upcoming events (empty state, no fake DB data) */}
      <section className="py-16 md:py-20 bg-[var(--bg-card)]/30 border-y border-[var(--border)]">
        <div className="container mx-auto px-4">
          <div className="flex items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-[var(--ac)] font-medium mb-2">Upcoming</p>
              <h2 className="text-3xl font-bold">Events on Eventify</h2>
              <p className="text-[var(--fc-muted)] mt-2">New events will appear here as organizers publish them.</p>
            </div>
            <Link to="/explore" className="btn btn-secondary">Browse events</Link>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl overflow-hidden">
                <div className="h-44 bg-gradient-to-br from-[#23232a] to-[#18181b] flex items-center justify-center">
                  <Calendar className="w-10 h-10 text-[var(--fc-muted)]/40" />
                </div>
                <div className="p-5">
                  <div className="h-4 w-20 bg-white/5 rounded mb-3" />
                  <div className="h-5 w-3/4 bg-white/10 rounded mb-2" />
                  <div className="h-4 w-full bg-white/5 rounded mb-4" />
                  <div className="flex items-center justify-between text-sm text-[var(--fc-muted)]">
                    <span>Date TBA</span>
                    <span className="text-[var(--ac)]">Details soon</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <p className="text-sm text-[var(--fc-muted)] mt-6 text-center">
            No published events to display yet. Check back soon or explore the platform.
          </p>
        </div>
      </section>

      {/* How it works */}
      <section className="py-16 md:py-20">
        <div className="container mx-auto px-4">
          <div className="max-w-2xl mb-12">
            <p className="text-[var(--ac)] font-medium mb-2">How it works</p>
            <h2 className="text-3xl font-bold mb-3">From discovery to check-in</h2>
            <p className="text-[var(--fc-muted)]">A simple flow for attendees and organizers.</p>
          </div>
          <div className="grid md:grid-cols-3 gap-8">
            {[
              { step: '01', title: 'Discover', desc: 'Browse events by category, date, or keyword and find what fits your plans.', icon: Search },
              { step: '02', title: 'Register', desc: 'Create an account and reserve your spot with a clear, simple registration flow.', icon: Ticket },
              { step: '03', title: 'Attend', desc: 'Keep your tickets and event details in one place, ready for the big day.', icon: Calendar },
            ].map((item) => (
              <div key={item.step} className="relative">
                <div className="text-xs font-mono text-[var(--fc-muted)] mb-4">{item.step}</div>
                <div className="w-12 h-12 rounded-xl bg-[var(--ac-soft)] flex items-center justify-center mb-5">
                  <item.icon className="w-5 h-5 text-[var(--ac)]" />
                </div>
                <h3 className="text-xl font-semibold mb-2">{item.title}</h3>
                <p className="text-[var(--fc-muted)] leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Organizer CTA */}
      <section className="py-16 md:py-20">
        <div className="container mx-auto px-4">
          <div className="relative overflow-hidden rounded-3xl border border-[var(--border)] bg-gradient-to-br from-[rgba(163,103,229,0.15)] via-[var(--bg-card)] to-[rgba(99,179,237,0.08)] p-8 md:p-12">
            <div className="max-w-2xl">
              <p className="text-[var(--ac)] font-medium mb-2">For organizers</p>
              <h2 className="text-3xl md:text-4xl font-bold mb-4">Host events people remember</h2>
              <p className="text-[var(--fc-muted)] mb-8 text-lg leading-relaxed">
                Create events, manage registrations, and keep track of attendees from one dashboard. Built to grow with your community.
              </p>
              <div className="flex flex-col sm:flex-row gap-4">
                <Link to="/register" className="btn btn-primary">Get started</Link>
                <Link to="/explore" className="btn btn-secondary">See how it looks</Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-[var(--border)] py-12">
        <div className="container mx-auto px-4">
          <div className="grid md:grid-cols-4 gap-10">
            <div className="md:col-span-2">
              <div className="flex items-center gap-2 mb-4">
                <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-[var(--ac)] to-[var(--accent-blue)] flex items-center justify-center text-white font-bold">E</div>
                <span className="text-xl font-semibold">Eventify</span>
              </div>
              <p className="text-[var(--fc-muted)] max-w-sm leading-relaxed">
                A modern platform for discovering, managing, and booking events.
              </p>
            </div>
            <div>
              <h4 className="font-medium mb-4">Product</h4>
              <ul className="space-y-3 text-sm text-[var(--fc-muted)]">
                <li><Link to="/explore" className="hover:text-[var(--fc)]">Explore events</Link></li>
                <li><Link to="/login" className="hover:text-[var(--fc)]">Log in</Link></li>
                <li><Link to="/register" className="hover:text-[var(--fc)]">Sign up</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="font-medium mb-4">Account</h4>
              <ul className="space-y-3 text-sm text-[var(--fc-muted)]">
                <li><Link to="/attendee" className="hover:text-[var(--fc)]">My dashboard</Link></li>
                <li><Link to="/attendee/profile" className="hover:text-[var(--fc)]">Profile</Link></li>
              </ul>
            </div>
          </div>
          <div className="mt-10 pt-6 border-t border-[var(--border)] flex flex-col sm:flex-row justify-between gap-4 text-sm text-[var(--fc-muted)]">
            <p>© {new Date().getFullYear()} Eventify. All rights reserved.</p>
            <p>Built with React & FastAPI.</p>
          </div>
        </div>
      </footer>
    </main>
  )
}

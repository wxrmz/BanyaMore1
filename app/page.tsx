import Navbar from '@/components/landing/Navbar';
import Hero from '@/components/landing/Hero';
import About from '@/components/landing/About';
import Baths from '@/components/landing/Baths';
import BookingCalendar from '@/components/landing/BookingCalendar';
import Gallery from '@/components/landing/Gallery';
import Contacts from '@/components/landing/Contacts';
import Footer from '@/components/landing/Footer';
import ScrollToTopOnLoad from '@/components/landing/ScrollToTopOnLoad';
import ScrollToTopButton from '@/components/landing/ScrollToTopButton';
import Preloader from '@/components/landing/Preloader';

export default function Home() {
  return (
    <main className="site-page min-h-screen">
      <Preloader />
      <ScrollToTopOnLoad />
      <Navbar />
      <Hero />
      <About />
      <Baths />
      <BookingCalendar />
      <Gallery />
      <Contacts />
      <Footer />
      <ScrollToTopButton />
    </main>
  );
}

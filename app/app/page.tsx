import Link from 'next/link';
import ClientNotifySettings from '@/components/ClientNotifySettings';
import ClientPostCard from '@/components/ClientPostCard';
import Baths from '@/components/Baths';
import BookingCalendar from '@/components/BookingCalendar';
import Preloader from '@/components/Preloader';
import { listVisiblePosts, type ClientPost } from '@/lib/clientContent';

export const dynamic = 'force-dynamic';

const SECTIONS: Array<{ type: ClientPost['type']; id: string; eyebrow: string; title: string }> = [
  { type: 'event', id: 'events', eyebrow: 'Афиша', title: 'Мероприятия' },
  { type: 'offer', id: 'offers', eyebrow: 'Для гостей', title: 'Специальные предложения' },
  { type: 'news', id: 'news', eyebrow: 'Что нового', title: 'Новости' },
];

export default async function ClientAppPage() {
  const posts = await listVisiblePosts();
  const sections = SECTIONS.map((section) => ({ ...section, posts: posts.filter((post) => post.type === section.type) })).filter((section) => section.posts.length);

  return (
    // Inline background: the site's light theme restyles <main>, the app stays in brand dark.
    <main className="min-h-screen text-[#f4eee4]" style={{ background: '#080706', colorScheme: 'dark' }}>
      <Preloader />
      <header className="sticky top-0 z-40 border-b border-[#d6a15f]/10 bg-[#080706]/85 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-5 pb-3 pt-[max(12px,env(safe-area-inset-top))]">
          <Link href="/" className="flex min-h-[44px] items-center gap-3" aria-label="Баня Море — на сайт">
            <img src="/icon-192.png" alt="" width={40} height={40} className="h-10 w-10 rounded-xl" />
            <span className="font-serif text-xl font-semibold tracking-wide">Баня Море</span>
          </Link>
          <a href="#notify" className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#d6a15f]/40 px-4 text-sm font-bold text-[#f4eee4] transition hover:border-[#d6a15f]">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-[#d6a15f] stroke-2"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
            Уведомления
          </a>
        </div>
      </header>

      <div className="mx-auto w-full max-w-3xl px-5">

        <nav aria-label="Разделы" className="-mx-5 mt-3 flex gap-5 overflow-x-auto px-5 text-sm font-bold text-[#b9aea0] [scrollbar-width:none]">
          <a href="#baths" className="shrink-0 py-2 hover:text-[#f4eee4]">Бани</a>
          <a href="#schedule" className="shrink-0 py-2 hover:text-[#f4eee4]">Свободное время</a>
          {sections.map((section) => <a key={section.id} href={`#${section.id}`} className="shrink-0 py-2 hover:text-[#f4eee4]">{section.title}</a>)}
        </nav>

        <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-12">
          <section id="about" className="scroll-mt-20" aria-labelledby="hello-title">
            <p className="text-[12px] font-extrabold uppercase tracking-[0.2em] text-[#d6a15f]">Владивосток · у моря · 24/7</p>
            <h1 id="hello-title" className="mt-3 font-serif text-[clamp(2.2rem,8vw,3.4rem)] font-semibold leading-[1.02]">
              Пар на дровах и&nbsp;морской воздух
            </h1>
            <p className="mt-4 max-w-xl text-lg leading-8 text-[#d8cfc2]">
              Русские бани на дровах на берегу Японского моря: горячий пар, приватный отдых и кафе с доставкой блюд прямо в баню. Здесь — свободное время, мероприятия и предложения комплекса.
            </p>
            <Link href="/" className="mt-5 inline-flex min-h-[48px] items-center rounded-xl border border-[#d6a15f]/55 px-5 text-sm font-extrabold text-[#f4eee4] transition hover:bg-[#d6a15f]/10">
              Подробнее на сайте
            </Link>
          </section>

        </div>
      </div>

      {/* Те же блоки, что и в мобильной версии сайта. */}
      <div className="mt-12">
        <Baths />
        <BookingCalendar />
      </div>

      <div className="mx-auto w-full max-w-3xl px-5 pb-16">
        <div className="mt-12 grid grid-cols-[minmax(0,1fr)] gap-12">

          {sections.map((section) => (
            <section key={section.id} id={section.id} className="scroll-mt-20" aria-labelledby={`${section.id}-title`}>
              <p className="text-[12px] font-extrabold uppercase tracking-[0.2em] text-[#d6a15f]">{section.eyebrow}</p>
              <h2 id={`${section.id}-title`} className="mt-2 font-serif text-3xl font-semibold sm:text-4xl">{section.title}</h2>
              <div className="mt-5 grid gap-4">
                {section.posts.map((post) => <ClientPostCard key={post.id} post={post} />)}
              </div>
            </section>
          ))}

          <ClientNotifySettings />

        </div>
      </div>
    </main>
  );
}

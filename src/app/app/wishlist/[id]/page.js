// Серверная обёртка: title/превью ссылки-приглашения с названием мероприятия
// (иначе мессенджеры показывают общий «Каталог услуг для тоя» из /app layout).
import { Cormorant_Garamond } from 'next/font/google';
import PublicWishlist from './PublicWishlist';

// Шрифт открытки (с казахскими буквами — cyrillic-ext).
const serif = Cormorant_Garamond({ subsets: ['latin', 'cyrillic', 'cyrillic-ext'], weight: ['500', '600'], display: 'swap' });

const API = 'https://api.toilab.kz';

export async function generateMetadata({ params, searchParams }) {
  const { id } = await params;
  const { src } = await searchParams;
  let name = '';
  if (/^\d+$/.test(String(id))) {
    try {
      const url = src === 'ec' ? `${API}/api/event-category/${id}` : `${API}/api/weddings/public/${id}`;
      const j = await (await fetch(url, { next: { revalidate: 300 } })).json();
      name = String((j?.data ?? j)?.name || '').slice(0, 120);
    } catch { /* без названия — общий заголовок */ }
  }
  const title = name ? `Приглашение: ${name}` : 'Приглашение и список подарков';
  const description = 'Подтвердите участие и выберите подарок — Toilab.';
  return {
    title: { absolute: `${title} — Toilab` },
    description,
    robots: { index: false }, // личные приглашения не индексируем
    openGraph: { title, description, images: ['/images/logo.png'] },
  };
}

export default function Page() {
  return <PublicWishlist serif={serif.style.fontFamily} />;
}

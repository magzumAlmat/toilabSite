'use client';

// Публичное приглашение мероприятия — для гостей (без аккаунта), вид «той-открытка».
// Свадьбы: GET /api/weddings/public/{id} (только name/date) + /api/wishlist/public/wedding/{id};
//   ресторан бэкенд гостю не отдаёт → его id приходит в ссылке (?r=), её строит «Поделиться».
// Остальные типы (event-category, ?src=ec): GET /api/event-category/{id} (с EventServices) +
//   /api/wishlist/public/eventcategory/{id}. Резерв в обоих случаях — reservebyunknown.
import { useEffect, useState, useCallback } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { useApp } from '../../_lib/AppContext';
import { EVENT_TYPES } from '../../_lib/events';
import {
  getPublicWedding, getPublicWeddingWishlist, reserveWishByUnknown, contributeWish,
  getEventCategory, getPublicEventCategoryWishlist, attendEvent, fetchOne,
} from '../../_lib/apiClient';

const unwrap = (res) => res?.data ?? res ?? null;
const asArray = (res) => (Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : []);

const C = { paper: '#F5F0E9', ink: '#3A3029', soft: '#7A6A58', gold: '#B08D57', goldInk: '#6B5434', line: '#E4D9C8', dark: '#4A3F35' };
// kk-KZ есть не во всех браузерах (Chrome без локали → «Thu», «M14») — свои названия.
const KZ_MONTHS = ['қаңтар', 'ақпан', 'наурыз', 'сәуір', 'мамыр', 'маусым', 'шілде', 'тамыз', 'қыркүйек', 'қазан', 'қараша', 'желтоқсан'];
const KZ_DAYS = ['жексенбі', 'дүйсенбі', 'сейсенбі', 'сәрсенбі', 'бейсенбі', 'жұма', 'сенбі'];
const clean = (v) => String(v || '').replace(/[\u200B-\u200D\uFEFF]/g, ' ').replace(/\s+/g, ' ').trim();
const CITY_2GIS = { 'Алматы': 'almaty', 'Астана': 'astana', 'Шымкент': 'shymkent' };

// 'YYYY-MM-DD' → локальная дата (без UTC-сдвига).
const parseYMD = (s) => {
  const [y, m, d] = String(s || '').slice(0, 10).split('-').map(Number);
  return y && m && d ? new Date(y, m - 1, d) : null;
};

// Файл .ics «на весь день» — гость добавляет событие в свой календарь.
function downloadIcs({ title, ymd, location }) {
  const d = ymd.replace(/-/g, '');
  const next = parseYMD(ymd); next.setDate(next.getDate() + 1);
  const d2 = next.toLocaleDateString('sv-SE').replace(/-/g, '');
  const esc = (v) => String(v || '').replace(/([,;\\])/g, '\\$1').replace(/\n/g, ' ');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Toilab//RU', 'BEGIN:VEVENT',
    `UID:${d}-${Math.random().toString(36).slice(2)}@toilab.kz`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${d2}`, `SUMMARY:${esc(title)}`, location ? `LOCATION:${esc(location)}` : '',
    'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  a.download = 'toilab.ics';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function Ornament({ width = 132 }) {
  return (
    <svg width={width} height="18" viewBox="0 0 132 18" aria-hidden="true" style={{ display: 'block', margin: '0 auto' }}>
      <path d="M0 9h44M88 9h44" stroke={C.gold} strokeWidth="1" />
      <path d="M66 1c-6 0-9 4-9 8s3 8 9 8 9-4 9-8-3-8-9-8zm0 4c-3 0-4 2-4 4s1 4 4 4 4-2 4-4-1-4-4-4zM48 9c3-5 6-5 8 0-2 5-5 5-8 0zM84 9c-3-5-6-5-8 0 2 5 5 5 8 0z"
        fill="none" stroke={C.gold} strokeWidth="1" />
    </svg>
  );
}

export default function PublicWishlist({ serif = 'serif' }) {
  const { t, lang, setLang } = useApp();
  const { id } = useParams();
  const sp = useSearchParams();
  const [ev, setEv] = useState(null);
  const [venue, setVenue] = useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  // ?src=ec — мероприятие лежит в event-category (id у источников независимые).
  const isCat = sp.get('src') === 'ec';
  const rParam = sp.get('r');

  const loadList = useCallback(async () => {
    setItems(asArray(await (isCat ? getPublicEventCategoryWishlist(id) : getPublicWeddingWishlist(id))));
  }, [id, isCat]);

  useEffect(() => {
    (async () => {
      try {
        let info = null;
        try { info = unwrap(await (isCat ? getEventCategory(id) : getPublicWedding(id))); setEv(info); } catch { /* инфо необязательна */ }
        // Ресторан: у категорий — из EventServices, у свадеб — из ссылки (?r=).
        const rest = isCat ? (info?.EventServices || []).find((s) => s.serviceType === 'Restaurant')?.serviceId : rParam;
        if (/^\d+$/.test(String(rest || ''))) {
          fetchOne(`/api/restaurantbyid/${rest}`).then((r) => setVenue(Array.isArray(r) ? r[0] : unwrap(r))).catch(() => {});
        }
        await loadList();
      } catch (err) {
        setError(err.message || t('Не удалось загрузить список', 'Тізімді жүктеу мүмкін болмады'));
      } finally {
        setLoading(false);
      }
    })();
  }, [id, isCat, rParam, loadList, t]);

  // RSVP «Я приду»: заявка гостя хранится в localStorage, чтобы её можно было изменить, а не дублировать.
  const evType = isCat ? 'eventcategory' : 'wedding';
  const rsvpKey = `toilab_rsvp_${evType}_${id}`;
  const [rsvp, setRsvp] = useState(null);
  const [rsvpForm, setRsvpForm] = useState(null); // { name, count } пока форма открыта
  const [rsvpBusy, setRsvpBusy] = useState(false);
  useEffect(() => {
    try { setRsvp(JSON.parse(localStorage.getItem(rsvpKey) || 'null')); } catch { /* нет заявки */ }
  }, [rsvpKey]);

  const submitRsvp = async (e) => {
    e.preventDefault();
    const name = rsvpForm.name.trim();
    if (!name) return;
    setRsvpBusy(true);
    try {
      const res = await attendEvent(evType, id, { name, guests_count: rsvpForm.count, guest_id: rsvp?.id });
      const saved = res?.data || { id: rsvp?.id, name, guests_count: rsvpForm.count };
      localStorage.setItem(rsvpKey, JSON.stringify(saved));
      setRsvp(saved);
      setRsvpForm(null);
    } catch (err) {
      alert(err.message || t('Не удалось сохранить', 'Сақтау мүмкін болмады'));
    } finally {
      setRsvpBusy(false);
    }
  };

  // together=true — «Скинуться» (несколько гостей на один подарок), иначе единоличная бронь.
  const reserve = async (wid, together) => {
    const name = prompt(t('Ваше имя (кто дарит):', 'Сіздің атыңыз:'));
    if (!name || !name.trim()) return;
    setBusyId(wid);
    try {
      await (together ? contributeWish : reserveWishByUnknown)(wid, name.trim());
      await loadList();
    } catch (err) {
      alert(err.message || t('Не удалось забронировать', 'Брондау мүмкін болмады'));
    } finally {
      setBusyId(null);
    }
  };

  const page = { minHeight: '100vh', background: C.paper, color: C.ink, fontFamily: 'var(--font-ui)' };
  if (loading) return <div style={page}><p style={{ color: C.soft, padding: '64px 0', textAlign: 'center' }}>{t('Загрузка…', 'Жүктелуде…')}</p></div>;

  // Тип мероприятия: свадьба либо event_kind категории (key или apiType).
  const kind = isCat ? EVENT_TYPES.find((x) => x.key === ev?.event_kind || x.apiType === ev?.event_kind) : EVENT_TYPES.find((x) => x.key === 'wedding');
  const kindLabel = kind ? (lang === 'kz' ? kind.kz : kind.ru) : t('Приглашение', 'Шақыру');
  const ymd = String(ev?.date || '').slice(0, 10);
  const dt = parseYMD(ymd);
  const kz = lang === 'kz';
  const weekday = dt && (kz ? KZ_DAYS[dt.getDay()] : dt.toLocaleDateString('ru-RU', { weekday: 'long' }));
  const month = dt && (kz ? KZ_MONTHS[dt.getMonth()] : dt.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }).replace(/\d+\s*/, ''));
  const today = parseYMD(new Date().toLocaleDateString('sv-SE'));
  const days = dt ? Math.round((dt - today) / 86400000) : null;
  const left = days == null ? '' : days > 0 ? t(`через ${days} дн.`, `${days} күннен кейін`) : days === 0 ? t('сегодня', 'бүгін') : t('уже прошло', 'өтіп кетті');
  const place = venue ? [venue.name, clean(venue.address)].filter(Boolean).join(', ') : '';
  const gisUrl = venue ? `https://2gis.kz/${CITY_2GIS[venue.city] ? CITY_2GIS[venue.city] + '/' : ''}search/${encodeURIComponent([venue.name, clean(venue.address)].filter(Boolean).join(' '))}` : '';

  const label = { fontSize: 11, letterSpacing: 1.6, color: C.gold, textTransform: 'uppercase', fontWeight: 500 };
  const outline = { flex: 1, textAlign: 'center', padding: '10px 8px', borderRadius: 999, border: `1px solid ${C.gold}`, color: C.goldInk, fontSize: 13, fontWeight: 500, background: 'transparent', textDecoration: 'none', cursor: 'pointer' };
  const section = { padding: '22px 22px 0' };
  const langBtn = (l, txt) => (
    <button onClick={() => setLang(l)} aria-pressed={lang === l}
      style={{ border: 'none', background: lang === l ? C.dark : 'transparent', color: lang === l ? C.paper : C.soft, borderRadius: 999, padding: '4px 10px', fontSize: 12, fontWeight: 500, cursor: 'pointer' }}>{txt}</button>
  );

  return (
    <div style={page}>
      <div style={{ maxWidth: 520, margin: '0 auto', minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 18px' }}>
          <a href="/app" style={{ fontFamily: serif, fontSize: 24, fontWeight: 600, color: C.ink, textDecoration: 'none' }}>Toilab</a>
          <div style={{ display: 'flex', gap: 2, border: `1px solid ${C.line}`, borderRadius: 999, padding: 2 }}>{langBtn('kz', 'ҚАЗ')}{langBtn('ru', 'РУС')}</div>
        </header>

        {/* Открытка: двойная золотая рамка, тип, название, дата */}
        <div style={{ margin: '6px 16px 0', border: `1px solid ${C.gold}`, borderRadius: 8, padding: 6 }}>
          <div style={{ border: `1px solid ${C.gold}`, borderRadius: 4, padding: '28px 18px 24px', textAlign: 'center' }}>
            <Ornament />
            <div style={{ ...label, marginTop: 12 }}>{kindLabel}</div>
            <h1 style={{ fontFamily: serif, fontSize: 'clamp(32px, 9vw, 44px)', fontWeight: 600, lineHeight: 1.1, margin: '12px 0 8px', overflowWrap: 'anywhere' }}>
              {ev?.name || t('Приглашение', 'Шақыру')}
            </h1>
            <div style={{ fontSize: 14, color: C.soft }}>{t('Приглашаем вас разделить с нами радость', 'Қуанышымызды бірге бөлісуге шақырамыз')}</div>
            {dt && (
              <>
                <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 14, margin: '22px 0 6px' }}>
                  <span style={{ fontSize: 13, color: C.soft, minWidth: 70, textAlign: 'right' }}>{weekday}</span>
                  <span style={{ fontFamily: serif, fontSize: 52, fontWeight: 600, lineHeight: 1, borderLeft: `1px solid ${C.gold}`, borderRight: `1px solid ${C.gold}`, padding: '0 16px' }}>{dt.getDate()}</span>
                  <span style={{ fontSize: 13, color: C.soft, minWidth: 70, textAlign: 'left' }}>{month}<br />{dt.getFullYear()}</span>
                </div>
                <div style={{ fontSize: 13, color: C.gold }}>{left}</div>
              </>
            )}
          </div>
        </div>

        {/* Где */}
        {(venue || dt) && (
          <section style={section}>
            {venue && (
              <>
                <div style={label}>{t('Где', 'Қайда')}</div>
                <div style={{ fontFamily: serif, fontSize: 26, fontWeight: 600, margin: '4px 0 2px' }}>{venue.name}</div>
                <div style={{ fontSize: 14, color: C.soft }}>
                  {[clean(venue.address), venue.district && `${venue.district} ${t('р-н', 'ауданы')}`, venue.city].filter(Boolean).join(' · ')}
                </div>
                {venue.phone && <a href={`tel:${String(venue.phone).replace(/[^\d+]/g, '')}`} style={{ display: 'inline-block', marginTop: 4, fontSize: 14, color: C.goldInk }}>{venue.phone}</a>}
              </>
            )}
            <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
              {venue && <a href={gisUrl} target="_blank" rel="noopener noreferrer" style={outline}>{t('Маршрут в 2ГИС', '2ГИС бағыты')}</a>}
              {dt && <button onClick={() => downloadIcs({ title: ev?.name || kindLabel, ymd, location: place })} style={outline}>{t('В календарь', 'Күнтізбеге')}</button>}
            </div>
          </section>
        )}

        {/* Подарки */}
        <section style={{ ...section, flex: 1 }}>
          <div style={{ ...label, marginBottom: 4 }}>{t('Подарки', 'Сыйлықтар')}</div>
          <div style={{ fontSize: 13, color: C.soft, marginBottom: 6 }}>{t('Забронируйте подарок, чтобы не было повторов.', 'Қайталанбас үшін сыйлықты броньдаңыз.')}</div>
          {error && <div role="alert" style={{ color: '#8A2A2A', background: '#FCEBEB', padding: 12, borderRadius: 10, margin: '8px 0' }}>{error}</div>}
          {!error && items.length === 0 && <p style={{ color: C.soft, padding: '12px 0' }}>{t('Список подарков пуст.', 'Сыйлықтар тізімі бос.')}</p>}
          {items.map((w, i) => {
            const gname = w.item_name || w.Good?.item_name || w.good?.item_name || w.name || t('Подарок', 'Сыйлық');
            const reserved = w.is_reserved || w.status === 'reserved' || w.reserved_by_unknown || w.reserved_by_user_id;
            const who = w.Reserver?.username || w.reserved_by_unknown;
            const contributors = Array.isArray(w.contributors) ? w.contributors : [];
            const busy = busyId === w.id;
            const txtBtn = { border: 'none', background: 'none', padding: '6px 0', color: C.goldInk, fontSize: 14, fontWeight: 500, cursor: 'pointer', opacity: busy ? 0.5 : 1, textDecoration: 'underline', textUnderlineOffset: 3 };
            return (
              <div key={w.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 0', borderTop: i ? `1px solid ${C.line}` : 'none' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 500, overflowWrap: 'anywhere' }}>{gname}</div>
                  {reserved && <div style={{ fontSize: 12, color: C.soft, marginTop: 2 }}>{t('Забронировано', 'Брондалған')}{who ? ` · ${who}` : ''}</div>}
                  {!reserved && contributors.length > 0 && (
                    <div style={{ fontSize: 12, color: C.soft, marginTop: 2 }}>{t('Скидываются', 'Бірігіп сыйлайды')} ({contributors.length}): {contributors.join(', ')}</div>
                  )}
                </div>
                {reserved ? (
                  <span style={{ fontSize: 14, color: C.gold }} aria-label={t('Забронировано', 'Брондалған')}>✓</span>
                ) : (
                  <div style={{ display: 'flex', gap: 14, flexShrink: 0 }}>
                    <button onClick={() => reserve(w.id, true)} disabled={busy} style={txtBtn}>{t('Скинуться', 'Бірігу')}</button>
                    {/* как на бэкенде: если уже скидываются — единоличная бронь недоступна */}
                    {contributors.length === 0 && (
                      <button onClick={() => reserve(w.id, false)} disabled={busy} style={txtBtn}>{busy ? '…' : t('Забронировать', 'Броньдау')}</button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          <div style={{ padding: '24px 0 8px' }}><Ornament width={96} /></div>
        </section>

        {/* RSVP — закреплён внизу экрана */}
        <div style={{ position: 'sticky', bottom: 0, background: C.paper, borderTop: `1px solid ${C.line}`, padding: '12px 16px calc(12px + env(safe-area-inset-bottom))' }}>
          {rsvpForm ? (
            <form onSubmit={submitRsvp} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontFamily: serif, fontSize: 22, fontWeight: 600 }}>{t('Вы придёте?', 'Келесіз бе?')}</div>
              <input value={rsvpForm.name} onChange={(e) => setRsvpForm({ ...rsvpForm, name: e.target.value })} autoFocus
                placeholder={t('Ваше имя', 'Сіздің атыңыз')} maxLength={120} required aria-label={t('Ваше имя', 'Сіздің атыңыз')}
                style={{ padding: '11px 14px', borderRadius: 10, border: `1px solid ${C.line}`, fontSize: 16, background: '#fff' }} />
              <label style={{ fontSize: 13, color: C.soft }}>
                {t('Сколько всего человек придёт (включая вас)', 'Барлығы неше адам келеді (өзіңізбен қоса)')}
                <input type="number" min={1} max={50} value={rsvpForm.count}
                  onChange={(e) => setRsvpForm({ ...rsvpForm, count: e.target.value })}
                  style={{ display: 'block', marginTop: 6, width: '100%', padding: '11px 14px', borderRadius: 10, border: `1px solid ${C.line}`, fontSize: 16, background: '#fff' }} />
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" onClick={() => setRsvpForm(null)} style={{ ...outline, padding: 12 }}>{t('Отмена', 'Болдырмау')}</button>
                <button type="submit" disabled={rsvpBusy}
                  style={{ flex: 1, padding: 12, borderRadius: 999, border: 'none', background: C.dark, color: C.paper, fontWeight: 500, fontSize: 15, opacity: rsvpBusy ? 0.6 : 1, cursor: 'pointer' }}>
                  {rsvpBusy ? '…' : t('Сохранить', 'Сақтау')}
                </button>
              </div>
            </form>
          ) : rsvp ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ flex: 1, fontSize: 14 }}>
                <span style={{ color: '#2E6B45', fontWeight: 500 }}>✓ {t('Вы в списке гостей', 'Сіз қонақтар тізіміндесіз')}</span>
                <div style={{ fontSize: 12, color: C.soft }}>{rsvp.name} · {rsvp.guests_count} {t('чел.', 'адам')}</div>
              </div>
              <button onClick={() => setRsvpForm({ name: rsvp.name, count: rsvp.guests_count })} style={{ ...outline, flex: 'none', padding: '8px 14px' }}>
                {t('Изменить', 'Өзгерту')}
              </button>
            </div>
          ) : (
            <button onClick={() => setRsvpForm({ name: '', count: 1 })}
              style={{ width: '100%', padding: 14, borderRadius: 999, border: 'none', background: C.dark, color: C.paper, fontWeight: 500, fontSize: 16, cursor: 'pointer' }}>
              {t('Я приду', 'Мен келемін')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

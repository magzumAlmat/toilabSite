'use client';

// Публичный список подарков мероприятия — для гостей (без аккаунта).
// Свадьбы: GET /api/weddings/public/{id} + /api/wishlist/public/wedding/{id}.
// Остальные типы (event-category, ?src=ec): GET /api/event-category/{id} +
// /api/wishlist/public/eventcategory/{id}. Резерв в обоих случаях — reservebyunknown.
import { useEffect, useState, useCallback } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { useApp } from '../../_lib/AppContext';
import {
  getPublicWedding, getPublicWeddingWishlist, reserveWishByUnknown, contributeWish,
  getEventCategory, getPublicEventCategoryWishlist, attendEvent,
} from '../../_lib/apiClient';

const unwrap = (res) => res?.data ?? res ?? null;
const asArray = (res) => (Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : []);

export default function PublicWishlist() {
  const { t } = useApp();
  const { id } = useParams();
  const [ev, setEv] = useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  // ?src=ec — мероприятие лежит в event-category (id у источников независимые).
  const isCat = useSearchParams().get('src') === 'ec';

  const loadList = useCallback(async () => {
    setItems(asArray(await (isCat ? getPublicEventCategoryWishlist(id) : getPublicWeddingWishlist(id))));
  }, [id, isCat]);

  useEffect(() => {
    (async () => {
      try {
        try { setEv(unwrap(await (isCat ? getEventCategory(id) : getPublicWedding(id)))); } catch { /* инфо необязательна */ }
        await loadList();
      } catch (err) {
        setError(err.message || t('Не удалось загрузить список', 'Тізімді жүктеу мүмкін болмады'));
      } finally {
        setLoading(false);
      }
    })();
  }, [id, isCat, loadList, t]);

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

  if (loading) return <p style={{ color: '#8C7B6D', padding: '24px 0', textAlign: 'center' }}>{t('Загрузка…', 'Жүктелуде…')}</p>;

  return (
    <div style={{ maxWidth: 560, margin: '8px auto' }}>
      <h1 style={{ fontSize: 26, fontWeight: 800, marginBottom: 4 }}>
        {t('Список подарков', 'Сыйлықтар тізімі')}{ev?.name ? ` · ${ev.name}` : ''}
      </h1>
      {ev?.date && <div style={{ color: '#8C7B6D', fontSize: 14, marginBottom: 16 }}>{ev.date}</div>}
      <p style={{ color: '#6B5A4D', fontSize: 14, marginBottom: 18 }}>
        {t('Выберите подарок и забронируйте его, чтобы не было повторов.', 'Қайталанбас үшін сыйлықты таңдап, броньдаңыз.')}
      </p>

      <div style={{ background: '#fff', border: '1px solid rgba(212,196,176,0.6)', borderRadius: 12, padding: 14, marginBottom: 18 }}>
        {rsvpForm ? (
          <form onSubmit={submitRsvp} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontWeight: 700, color: '#4A3F35' }}>{t('Вы придёте?', 'Келесіз бе?')}</div>
            <input value={rsvpForm.name} onChange={(e) => setRsvpForm({ ...rsvpForm, name: e.target.value })}
              placeholder={t('Ваше имя', 'Сіздің атыңыз')} maxLength={120} required
              style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid #D4C4B0', fontSize: 16 }} />
            <label style={{ fontSize: 13, color: '#6B5A4D' }}>
              {t('Сколько всего человек придёт (включая вас)', 'Барлығы неше адам келеді (өзіңізбен қоса)')}
              <input type="number" min={1} max={50} value={rsvpForm.count}
                onChange={(e) => setRsvpForm({ ...rsvpForm, count: e.target.value })}
                style={{ display: 'block', marginTop: 6, width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid #D4C4B0', fontSize: 16 }} />
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" onClick={() => setRsvpForm(null)}
                style={{ flex: 1, padding: '10px', borderRadius: 999, border: '1px solid #D4C4B0', background: '#F5F0E9', color: '#4A3F35', fontWeight: 600 }}>
                {t('Отмена', 'Болдырмау')}
              </button>
              <button type="submit" disabled={rsvpBusy}
                style={{ flex: 1, padding: '10px', borderRadius: 999, border: 'none', background: '#4A3F35', color: '#F5F0E9', fontWeight: 600, opacity: rsvpBusy ? 0.6 : 1 }}>
                {rsvpBusy ? '…' : t('Сохранить', 'Сақтау')}
              </button>
            </div>
          </form>
        ) : rsvp ? (
          <div style={{ textAlign: 'center', color: '#2E7D4F', fontWeight: 600 }}>
            ✓ {t('Спасибо', 'Рақмет')}, {rsvp.name}! {t('Ваше участие подтверждено', 'Қатысуыңыз расталды')} ({rsvp.guests_count} {t('чел.', 'адам')})
            <div>
              <button onClick={() => setRsvpForm({ name: rsvp.name, count: rsvp.guests_count })}
                style={{ marginTop: 6, background: 'none', border: 'none', color: '#B08D57', textDecoration: 'underline', cursor: 'pointer', fontSize: 14 }}>
                {t('Изменить мою заявку', 'Өтінімді өзгерту')}
              </button>
            </div>
          </div>
        ) : (
          <button onClick={() => setRsvpForm({ name: '', count: 1 })}
            style={{ width: '100%', padding: '12px', borderRadius: 999, border: 'none', background: '#B08D57', color: '#fff', fontWeight: 700, fontSize: 15, cursor: 'pointer' }}>
            ✋ {t('Я приду — подтвердить участие', 'Мен келемін — қатысуды растау')}
          </button>
        )}
      </div>

      {error && <div style={{ color: '#A33', background: '#FCEBEB', padding: 12, borderRadius: 10, marginBottom: 14 }}>{error}</div>}

      {!error && items.length === 0 && (
        <p style={{ color: '#8C7B6D', textAlign: 'center', padding: '24px 0' }}>{t('Список подарков пуст.', 'Сыйлықтар тізімі бос.')}</p>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {items.map((w) => {
          const gname = w.item_name || w.Good?.item_name || w.good?.item_name || w.name || t('Подарок', 'Сыйлық');
          const reserved = w.is_reserved || w.status === 'reserved' || w.reserved_by_unknown || w.reserved_by_user_id;
          const who = w.Reserver?.username || w.reserved_by_unknown;
          const contributors = Array.isArray(w.contributors) ? w.contributors : [];
          const btn = { padding: '8px 14px', borderRadius: 999, fontWeight: 600, fontSize: 13, cursor: 'pointer', opacity: busyId === w.id ? 0.6 : 1 };
          return (
            <div key={w.id} style={{ background: '#fff', border: '1px solid rgba(212,196,176,0.6)', borderRadius: 12, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 15, color: '#4A3F35', fontWeight: 600 }}>{gname}</div>
                {reserved && <div style={{ fontSize: 12, color: '#B08D57' }}>{t('Забронировано', 'Брондалған')}{who ? ` · ${who}` : ''}</div>}
                {!reserved && contributors.length > 0 && (
                  <div style={{ fontSize: 12, color: '#B08D57' }}>{t('Скидываются', 'Бірігіп сыйлайды')} ({contributors.length}): {contributors.join(', ')}</div>
                )}
              </div>
              {reserved ? (
                <span style={{ fontSize: 13, color: '#B08D57', fontWeight: 600 }}>✓</span>
              ) : (
                <div style={{ display: 'flex', gap: 6 }}>
                  <button onClick={() => reserve(w.id, true)} disabled={busyId === w.id}
                    style={{ ...btn, background: '#F5F0E9', color: '#4A3F35', border: '1px solid #D4C4B0' }}>
                    {t('Скинуться', 'Бірігу')}
                  </button>
                  {/* как на бэкенде: если уже скидываются — единоличная бронь недоступна */}
                  {contributors.length === 0 && (
                    <button onClick={() => reserve(w.id, false)} disabled={busyId === w.id}
                      style={{ ...btn, background: '#4A3F35', color: '#F5F0E9', border: 'none' }}>
                      {busyId === w.id ? '…' : t('Забронировать', 'Броньдау')}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

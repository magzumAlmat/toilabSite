// Свой title и canonical (иначе наследовался canonical '/' корня, а он редиректит на /app).
export const metadata = { title: 'Политика конфиденциальности', alternates: { canonical: '/privacy' } };
export default function Layout({ children }) { return children; }

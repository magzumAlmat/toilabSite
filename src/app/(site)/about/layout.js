// Свой title и canonical (иначе наследовался canonical '/' корня, а он редиректит на /app).
export const metadata = { title: 'О сервисе', alternates: { canonical: '/about' } };
export default function Layout({ children }) { return children; }
